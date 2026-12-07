import {clone,weapons} from './catalog.ts';
import {armedCharges,coastTrack,computer,predict,sector} from './combat.ts';
import {wrap} from './flight.ts';
import {stateHash} from './record.ts';
import {active,direction,distance,power,validOrders,warpRequired} from './state.ts';
import type {Orders,Replay,Ship,Skill,State} from './state.ts';

export const efforts=['quick','balanced','thorough'] as const;
export type Effort=typeof efforts[number];
export interface CaptainSettings {enabled:boolean;effort:Effort;radio:boolean}
export const classicSettings:CaptainSettings={enabled:false,effort:'balanced',radio:true};
export function validSettings(value:unknown):value is CaptainSettings {
  const v=value as CaptainSettings|null;
  return !!v&&typeof v.enabled==='boolean'&&efforts.includes(v.effort)&&typeof v.radio==='boolean';
}

const doctrines={
  standard:'Fly the standard intercept and charge the normal banks.',
  guard:'Turn a strong shield toward contact and reserve extra defensive power.',
  press:'Close the gap and put more reactor power into charged banks.',
  coast:'Conserve propellant and charge the banks while coasting.',
  objective:'Coordinate the fleet around the mission objective.',
  cross:'Make a crossing pass with an offset heading.',
  break:'Open the range and cover the retreat with a reinforced shield.'
};
export type PlanId=keyof typeof doctrines;
export interface CaptainTurn {
  source:'chrome'|'reserve';plan:PlanId;effort:Effort;skill:Skill;
  radio?:{from:string;text:string};
}
export type LoggedHail=NonNullable<CaptainTurn['radio']>&{turn:number};
export function recordedHail(replay:Replay|null|undefined):LoggedHail|undefined {
  const radio=replay?.captain?.radio;
  if(replay&&radio)return {...radio,text:cleanTransmission(radio.text)??radio.text,turn:replay.turn};
}
export interface SealedTurn {turn:number;checksum:string;orders:[Orders,Orders];captain:CaptainTurn}
export interface Candidate {id:PlanId;orders:Orders;brief:string;weight:number}
export const budgets={
  quick:{choices:3,seconds:5},balanced:{choices:5,seconds:9},thorough:{choices:7,seconds:15}
} as const;

const objectives:Record<State['id'],string>={
  duel:'Win the cruiser duel or withdraw with the stronger surviving ship.',
  commerce:'Bring the Sable freighter and its cargo through turn ten.',
  raid:'Keep Meridian Station intact through turn ten.',
  invasion:'Deny Kestrel the territory bonus for three surviving battalions.',
  dogfight:'Preserve fleet value and outscore the rival squadron.',
  surprise:'Command the ambushing robot fleet and outscore the player.'
};
function radioLiteral(value:unknown):string|undefined {
  if(typeof value!=='string'||value.length>220||/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value))return;
  const text=value.trim().replace(/\s+/g,' ');
  return text.length>=3?text:undefined;
}
export function cleanTransmission(value:unknown):string|undefined {
  let text=radioLiteral(value);
  if(!text)return;
  if(/^"[^"]*"$|^“[^“”]*”$/u.test(text))text=text.slice(1,-1).trim();
  else if((text.endsWith('"')&&(text.match(/"/g)?.length??0)%2===1)||
    (text.endsWith('”')&&(text.match(/”/g)?.length??0)>(text.match(/“/g)?.length??0)))text=text.slice(0,-1).trimEnd();
  return text.length>=3?text:undefined;
}
export function validCaptainTurn(value:unknown,start:State):value is CaptainTurn {
  const v=value as CaptainTurn|null;
  return !!v&&['chrome','reserve'].includes(v.source)&&typeof v.plan==='string'&&Object.hasOwn(doctrines,v.plan)&&efforts.includes(v.effort)
    &&['cadet','captain','admiral'].includes(v.skill)&&(v.radio===undefined||!!v.radio&&typeof v.radio.text==='string'
      &&radioLiteral(v.radio.text)===v.radio.text&&active(start,1).some(h=>h.id===v.radio!.from));
}
export function validSealedTurn(p:SealedTurn,state:State){
  return !!p&&!state.result&&p.turn===state.turn&&p.checksum===stateHash(state)
    &&Array.isArray(p.orders)&&p.orders.length===2&&validOrders(state,0,p.orders[0])&&validOrders(state,1,p.orders[1])
    &&validCaptainTurn(p.captain,state);
}

function strongestFacing(h:Ship){
  return h.shield.indexOf(Math.max(...h.shield));
}
function canWithdraw(s:State,h:Ship){
  return s.turn>=11&&!h.station&&h.driveHealth>.4&&h.warp>=warpRequired(s,h);
}
export function fleetCandidates(s:State,skill:Skill,effort:Effort):Candidate[] {
  const base=computer(s,1,skill),fleet=active(s,1),rivals=active(s,0),cards:Candidate[]=[];
  const coast=new Map<string,ReturnType<typeof coastTrack>>();
  const seen=new Set<string>();
  for(const id of (Object.keys(doctrines) as PlanId[]).slice(0,budgets[effort].choices)){
    const orders=clone(base),details:string[]=[];
    let weight=1;
    for(const [index,h] of fleet.entries()){
      const o=orders[h.id],pool=power(h);
      let contact=rivals.find(x=>x.id===o.target);
      if(!contact)continue;
      if(o.special==='withdraw'&&!canWithdraw(s,h))o.special='none';
      if(id==='objective'){
        contact=s.id==='invasion'?rivals.slice().sort((a,b)=>b.fit.size-a.fit.size||a.hp/a.maxHp-b.hp/b.maxHp)[0]
          :rivals.slice().sort((a,b)=>distance(fleet[0],a)-distance(fleet[0],b))[0];
        o.target=contact.id;
        o.heading=direction(h,contact);
      }
      const bearing=direction(h,contact),guard=id==='guard'||id==='break'||id==='objective'&&s.id==='commerce';
      if(guard){
        o.focus=strongestFacing(h);
        o.heading=wrap(bearing+(o.focus+.5)*Math.PI/4);
        o.guns=Math.floor(pool*.32);
        o.duration=2;
        if(h.hp/h.maxHp<.55)weight+=1;
      }
      if(id==='press'||id==='objective'&&!guard){
        o.guns=Math.min(pool-o.drive,Math.ceil(pool*.67));
        o.duration=id==='press'?10:6;
        o.trigger='range';
        o.range=Math.max(1,...h.fit.mounts.map(m=>weapons[m.type].range));
      }
      if(id==='coast'){o.duration=0;o.drive=Math.min(o.drive,3);o.guns=Math.ceil(pool*.60);}
      if(id==='cross'){o.heading=wrap(bearing+(index%2?-1:1)*Math.PI/4);o.duration=8;o.second=skill==='cadet'?5:13;}
      if(id==='break'){
        o.heading=wrap(bearing+Math.PI);o.duration=12;
        if(canWithdraw(s,h)&&(s.id==='commerce'||h.hp<h.maxHp*.5))o.special='withdraw';
      }
      if(h.station){o.duration=0;o.drive=0;}
      o.guns=Math.min(o.guns,pool-o.drive);
      o.shield=pool-o.guns-o.drive;
      if(o.guns<4&&['board','fighters','seekers','heavy'].includes(o.special))o.special='none';
      let summary=h.id+'→'+o.target+', burn '+o.duration+'s, power drive/guns/shield '+[o.drive,o.guns,o.shield].join('/');
      if(effort!=='quick'){
        let drift=coast.get(contact.id);
        if(!drift){drift=coastTrack(s,contact,4);coast.set(contact.id,drift);}
        const course=predict(s,h,o,4),at=o.second;
        summary+=', projected range '+(distance(course[at],drift[at])/1000).toFixed(1)+' km';
        if(effort==='thorough'){
          const charges=armedCharges(h,o);
          let windows=0;
          for(const [t,pose] of course.entries()){
            if(!t)continue;
            const other=drift[t],arc=sector(pose.a,direction(pose,other));
            if(h.fit.mounts.some((m,i)=>(o.mount<0||i===o.mount)&&charges[i]>=weapons[m.type].power*weapons[m.type].charge
              &&distance(pose,other)<=weapons[m.type].range&&(m.type==='plasma'||!!(m.mask&(1<<arc)))))windows++;
          }
          summary+=', charged-bank windows '+windows+'/16';weight+=windows/16;
        }
      }
      details.push(summary);
    }
    const key=JSON.stringify(orders);
    if(!seen.has(key)&&validOrders(s,1,orders)){
      cards.push({id,orders,brief:doctrines[id]+' '+details.join('; '),weight});seen.add(key);
    }
  }
  return cards;
}

export function captainPrompt(s:State,skill:Skill,cards:Candidate[],radio:boolean,last?:Replay,preference?:PlanId){
  const style:Record<Skill,string>={cadet:'Favor straightforward moves and immediate opportunities.',
    captain:'Balance ship condition with the mission objective.',admiral:'Coordinate your squadron and use the projections to protect mission-critical ships.'};
  const ships=active(s).map(h=>({id:h.id,fleet:h.side===1?'Sable':'Kestrel',hullPercent:Math.ceil(100*h.hp/h.maxHp),
    ...(h.side===1?{propellantKg:Math.round(h.fuel),warp:h.warp,shield:h.shield.map(Math.round)}:{})}));
  const traffic=last?.events.filter(e=>['hit','miss','capture','destroy','withdraw'].includes(e.kind)).slice(-5)
    .map(e=>({event:e.kind,from:e.from,to:e.to}));
  return ['You command Sable in a fictional spaceship board game. Choose one listed plan ID.',
    'Goal: '+objectives[s.id], 'Turn '+s.turn+'. Captain skill: '+skill+'. '+style[skill],
    'Current ships: '+JSON.stringify(ships), 'Previous public exchange: '+JSON.stringify(traffic??[]),
    ...cards.map(c=>c.id+': '+c.brief),
    ...(preference?['If several plans serve the mission equally well, your preference this turn is '+preference+'.']:[]),
    radio?'Also write one cutting open-channel wisecrack to the rival captain in the transmission field, under 150 characters. Talk trash like a cocky space pilot. Take a specific dig at their flying, their ship or the last exchange. Colorful profanity is fair game. Stay in character. Never reveal your orders. No speaker label or stage directions.':'Maintain radio silence.'
  ].join('\n');
}

const banter=[
  'Was that a firing pass or did your helm just sneeze?',
  'Your tactical plot looks like somebody dropped the damn stylus.',
  'I’ve seen cargo pods with better timing. At least they deliver.',
  'Keep that up and I’ll send your helm a participation trophy.',
  'Whoever signed off on that maneuver owes you a refund.',
  'Nice flying. Did the warranty specifically require you to do that?',
  'You bring the big speech. I’ll bring the spare parts catalogue.',
  'My engineer just lost a bet. She swore that tub couldn’t turn.'
];
export function reserveTaunt(s:State,last:Replay|undefined,random:number){
  const lines=[...banter];
  if(last?.events.some(e=>e.kind==='miss'&&active(s,0).some(h=>h.id===e.from))){
    lines.push('That shot scared the shit out of an asteroid. We’re fine, thanks.');
  }
  if(active(s,1).some(h=>h.hp<h.maxHp*.5))lines.push('Yeah, we felt that one. Don’t get all smug about it.');
  if(active(s,0).some(h=>h.hp<h.maxHp*.5))lines.push('That rattle on your open mic? Pretty sure that used to be attached.');
  const pool=lines.filter(line=>line!==last?.captain?.radio?.text);
  return pool[Math.floor(random*pool.length)];
}
