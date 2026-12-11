import {stateHash} from './record.ts';
import {clamp,clone,enemy,specs,weapons} from './catalog.ts';
import type {Mount,Side} from './catalog.ts';
import {advance,coast,STEP,TURN,wrap} from './flight.ts';
import {active,adjudicate,currentReplayRules,defaultOrders,direction,distance,nextRandom,power,shieldLimit,validOrders,warpRequired} from './state.ts';
import type {Contact,Event,Frame,Order,Orders,Replay,Ship,Skill,State} from './state.ts';

export function driveFor(s:Ship,o:Order){
  const p=specs(s.fit),amount=s.station?0:Math.min(1,o.drive/Math.max(1,s.fit.units.drive*2))*s.driveHealth;
  const length=65+42*s.fit.size;
  return {lever:length/2,inertia:(p.dry+s.fuel)*length**2/12,dry:p.dry,thrust:p.thrust*amount,isp:p.isp,slew:s.station?0:(.14/(1+s.fit.size*.18))*Math.min(1,o.drive/3)*s.driveHealth};
}
export const maneuverAt=(o:Order,t:number)=>o.next&&t>=o.next.start?o.next:o;
export function predict(s:State,ship:Ship,o:Order,stride=4){
  const body={...ship},drive=driveFor(ship,o),poses=[{x:body.x,y:body.y,a:body.a,vx:body.vx,vy:body.vy,t:0}];
  for(let i=0;i<64;i++){advance(body,drive,maneuverAt(o,i*STEP),i*STEP,STEP,s.field);if((i+1)%stride===0)poses.push({x:body.x,y:body.y,a:body.a,vx:body.vx,vy:body.vy,t:(i+1)*STEP});}
  return poses;
}
export function coastTrack(s:State,ship:Ship,stride=4){
  const body={...ship},track=[{x:body.x,y:body.y,a:body.a,vx:body.vx,vy:body.vy,t:0}];
  for(let tick=1;tick<=TURN/STEP;tick++){
    coast(body,STEP,s.field);
    if(tick%stride===0)track.push({x:body.x,y:body.y,a:body.a,vx:body.vx,vy:body.vy,t:tick*STEP});
  }
  return track;
}
export function encounterForecast(s:State,ship:Ship,target:Ship,o:Order){
  const own=predict(s,ship,o,1),contact=coastTrack(s,target,1);
  let closest=Infinity,at=0;
  for(let i=0;i<own.length;i++){
    const separation=distance(own[i],contact[i]);
    if(separation<closest){closest=separation;at=own[i].t;}
  }
  return {own,contact,closest,at};
}
export const sector=(a:number,bearing:number)=>Math.floor(((a-bearing)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)/(Math.PI/4));
/** Charge available after applying this turn's weapons allocation, before any shots. */
export function armedCharges(ship:Ship,order:Order):number[]{
  let energy=order.guns;
  return ship.fit.mounts.map((mount,i)=>{
    const current=ship.charges[i];
    if(order.mount!==-1&&i!==order.mount)return current;
    const weapon=weapons[mount.type];
    const added=Math.min(energy,weapon.power,weapon.power*weapon.charge-current);
    energy-=added;
    return current+added;
  });
}
export function firingEnvelope(mount:Mount,facing:number,meters:number){
  if(meters>weapons[mount.type].range)return 'Beyond range';
  if(mount.type!=='plasma'&&!(mount.mask&(1<<facing)))return 'Outside arc';
  return 'Can bear';
}
function solution(h:Ship,target:Ship,i:number){
  return firingEnvelope(h.fit.mounts[i],sector(h.a,direction(h,target)),distance(h,target))==='Can bear';
}
export function computer(s:State,side:Side,skill:Skill):Orders{
  const orders=defaultOrders(s,side);
  for(const h of active(s,side)){
    const o=orders[h.id],opponents=active(s,enemy(side));
    const priority=(t:Ship)=>distance(h,t)/(t.station||s.id==='commerce'&&t.original===1?2:1)/(skill==='admiral'?1+(1-t.hp/t.maxHp):1);
    const target=opponents.sort((a,b)=>priority(a)-priority(b))[0];if(!target)continue;
    o.target=target.id;
    const lead=skill==='cadet'?0:skill==='captain'?6:11;
    o.heading=Math.atan2(target.y-h.y+(target.vy-h.vy)*lead,target.x-h.x+(target.vx-h.vx)*lead);
    o.duration=distance(h,target)>5200?12:4;o.throttle=skill==='cadet'?.5:.85;
    o.second=skill==='cadet'?6:11;
    o.focus=sector(h.a,direction(h,target));
    if(h.heavy&&distance(h,target)<4500)o.special='heavy';
    else if(s.turn%3===1&&h.ammo)o.special='seekers';
    else if(h.fighters)o.special='fighters';
    else if(target.hp<target.maxHp*.58&&distance(h,target)<2200&&h.marines>0)o.special='board';
    if(s.turn>=11&&h.fit.units.warp&&(h.hp<h.maxHp*.2||distance(h,target)>20000||s.turn>=32))o.special='withdraw';
    if(skill==='admiral'&&s.turn%3===0&&h.fit.mounts.length>2)o.mount=2;
  }
  return orders;
}
interface Hit {contactId?:string;from:string;to:string;amount:number;arc:number;label:string;mount?:number;impactFrom?:Event['impactFrom']}
export function resolve(initial:State,left:Orders,right:Orders,rules=currentReplayRules):{state:State;replay:Replay}{
  if(initial.result||!validOrders(initial,0,left)||!validOrders(initial,1,right))throw Error('Turn orders are invalid or already resolved.');
  const s=clone(initial),orders={...left,...right},events:Event[]=[],frames:Frame[]=[];
  const plans=new Map(active(s).map(h=>[h.id,driveFor(h,orders[h.id])]));
  const fired=new Set<string>(),initialSolutions=new Set<string>();
  function event(t:number,kind:Event['kind'],from:string,to:string,text:string,arc?:number,mount?:number,impactFrom?:Event['impactFrom'],detail?:Pick<Event,'contactId'|'shieldOpened'|'hullDamage'>){
    const type=mount===undefined?undefined:s.ships.find(h=>h.id===from)?.fit.mounts[mount]?.type;
    events.push({t,kind,from,to,text,arc,mount,...detail,...(type==='railgun'?{weapon:type}:{}),...(impactFrom?{impactFrom}:{})});
  }
  function burning(h:Ship,t:number){const order=orders[h.id];if(!order||!order.drive||h.station||h.status!=='active'||h.fuel<=0)return false;const b=maneuverAt(order,t);return b.throttle>0&&t>=b.start&&t<b.start+b.duration;}
  function frame(t:number){frames.push({t,ships:s.ships.map(h=>({id:h.id,x:h.x,y:h.y,a:h.a,hp:h.hp,fuel:h.fuel,vx:h.vx,vy:h.vy,side:h.side,status:h.status,
    burn:burning(h,t),systems:{charges:[...h.charges],shields:[...h.shield],limits:h.fit.shields.map((_,i)=>shieldLimit(h,i)),drive:h.driveHealth,reactor:h.reactorHealth,warp:h.warp}})),
    contacts:s.contacts.map(({id,x,y,kind})=>({id,x,y,kind}))});}
  function apply(hit:Hit,t:number){
    const h=s.ships.find(v=>v.id===hit.to)!;if(h.status==='away')return;
    const absorbed=Math.min(h.shield[hit.arc],hit.amount);
    h.shield[hit.arc]-=absorbed;
    const damage=Math.max(0,hit.amount-absorbed-h.fit.units.armor*.35);
    h.hp=Math.max(0,h.hp-damage);
    event(t,'hit',hit.from,h.id,hit.label+' · sector '+(hit.arc+1)+' absorbed '+Math.round(absorbed)+' · hull −'+Math.round(damage),hit.arc,hit.mount,hit.impactFrom,{shieldOpened:absorbed>0&&h.shield[hit.arc]===0,hullDamage:Math.round(damage),...(hit.contactId?{contactId:hit.contactId}:{})});
    if(rules>=2&&damage>=6&&shieldLimit(h,hit.arc)>0){
      h.batteryLimit??=h.fit.shields.map(n=>n*3);
      h.batteryLimit[hit.arc]=Math.max(0,h.batteryLimit[hit.arc]-Math.ceil(damage/8));
      h.shield[hit.arc]=Math.min(h.shield[hit.arc],h.batteryLimit[hit.arc]);
      event(t,'system',hit.from,h.id,'Sector '+(hit.arc+1)+' battery damage · capacity '+h.batteryLimit[hit.arc],hit.arc);
    }
    if(damage>2){
      const r=nextRandom(s);
      if(h.cargo&&r<.48){h.cargo--;event(t,'system',hit.from,h.id,'Cargo hold lost · '+h.cargo+' intact');}
      else if(h.troops&&r<.4){h.troops--;event(t,'system',hit.from,h.id,'Battalion lost · '+h.troops+' remain');}
      else if(r<.56){h.driveHealth=Math.max(.1,h.driveHealth-.15);event(t,'system',hit.from,h.id,'Maneuver drive damaged');}
      else if(r>.85&&h.warp){h.warp--;event(t,'system',hit.from,h.id,'Warp drive disabled · '+h.warp+' working');}
      else if(r<.76){h.reactorHealth=Math.max(.2,h.reactorHealth-.12);event(t,'system',hit.from,h.id,'Reactor output reduced');}
    }
    if(h.hp===0&&h.status==='active'){h.status='wreck';event(t,'destroy',hit.from,h.id,h.fit.name+' lost',hit.arc);}
  }
  const launchCalls={plasma:'Plasma released',fighters:'Fighter group launched',seekers:'Seeker away',
    missile:'Missile away',buster:'Buster away · acquiring navigation lock'};
  const contactSpeeds={fighters:440,plasma:530,seekers:690,missile:920,buster:180};
  function launch(h:Ship,target:Ship,kind:Contact['kind'],damage:number,t:number,heavy=false,mount?:number){
    const contactId='c'+(++s.serial);
    s.contacts.push({id:contactId,side:h.side,source:h.id,target:target.id,x:h.x,y:h.y,vx:h.vx,vy:h.vy,life:kind==='fighters'?64:40,kind,damage,...(kind==='buster'?{lockRemaining:4}:{}),...(heavy?{heavy:true}:{})});
    event(t,'launch',h.id,target.id,heavy?'Heavy seeker away':launchCalls[kind],undefined,mount,undefined,{contactId});
  }
  for(const h of active(s)){
    const o=orders[h.id],target=s.ships.find(v=>v.id===o.target)!;
    const facing=o.focus;
    let transfer=0;
    if(o.battery){
      const b=o.battery;h.shield[b.from]-=b.units;
      if(b.to==='focus')transfer=Math.floor(b.units/2);
      if(b.units)event(0,'system',h.id,h.id,b.units+' batteries drained from sector '+(b.from+1)+' · '+(b.to==='focus'?transfer+' charge to sector '+(facing+1):Math.floor(b.units/4)+' reactor power'));
    }
    h.shield[facing]=Math.min(shieldLimit(h,facing),h.shield[facing]+o.shield+transfer);
    h.charges=armedCharges(h,o);
    h.fit.mounts.forEach((_,i)=>{
      const bankTarget=s.ships.find(v=>v.id===(o.banks?.[i]?.target??o.target))!;
      if(solution(h,bankTarget,i))initialSolutions.add(h.id+'/'+i);

    });
    if(o.special==='seekers'&&h.ammo&&o.guns>=4){h.ammo--;launch(h,target,'seekers',21,0);}
    if(o.special==='heavy'&&h.heavy&&o.guns>=4){h.heavy--;launch(h,target,'seekers',39,0,true);}
    if(o.special==='fighters'&&h.fighters&&o.guns>=4){h.fighters--;launch(h,target,'fighters',32,0);}
  }
  frame(0);
  for(let step=1;step<=64;step++){
    const t=step*STEP,hits:Hit[]=[];
    for(const h of s.ships){
      if(h.status==='active')advance(h,plans.get(h.id)!,maneuverAt(orders[h.id],t-STEP),t-STEP,STEP,s.field);
      else if(h.status==='wreck'&&rules>=2)coast(h,STEP,s.field);
    }
    for(const h of active(s)){
      const o=orders[h.id];
      for(const [i,m] of h.fit.mounts.entries()){
        const fire=o.banks?.[i]??o,target=s.ships.find(v=>v.id===fire.target)!;
        if(target.status!=='active'||target.side===h.side)continue;
        const key=h.id+'/'+i,w=weapons[m.type],eligible=solution(h,target,i);
        if(fired.has(key)||fire.trigger==='hold'||(o.mount>=0&&o.mount!==i))continue;
        let trigger=fire.trigger==='time'?t===fire.second:fire.trigger==='range'?distance(h,target)<=fire.range&&eligible:false;
        if(fire.trigger==='last'&&initialSolutions.has(key)&&eligible){
          const nh={...h},nt={...target};
          advance(nh,plans.get(h.id)!,maneuverAt(o,t),t,STEP,s.field);advance(nt,plans.get(target.id)!,maneuverAt(orders[target.id],t),t,STEP,s.field);
          trigger=t===TURN||!solution(nh,nt,i);
        }
        if(!trigger)continue;
        fired.add(key);
        if(h.charges[i]<w.power*w.charge){event(t,'miss',h.id,target.id,w.label+' · charging',undefined,i);continue;}
        if(!eligible){event(t,'miss',h.id,target.id,w.label+(distance(h,target)>w.range?' · beyond maximum range':' · outside mount sector'),undefined,i);continue;}
        h.charges[i]=0;
        if(m.type==='plasma'||m.type==='missile'||m.type==='buster'){
          launch(h,target,m.type,w.damage,t,false,m.type==='plasma'?undefined:i);continue;
        }
        const chance=clamp(.88+h.fit.units.sensor*.035+h.fit.units.crew*.008-(orders[target.id].shield>0?target.fit.units.jam*.055:0)-distance(h,target)/w.range*.13,.35,.99);
        if(nextRandom(s)>chance){event(t,'miss',h.id,target.id,w.label+' · tracking lost',undefined,i);continue;}
        hits.push({from:h.id,to:target.id,amount:w.damage*(.88+nextRandom(s)*.24),arc:sector(target.a,direction(target,h)),label:w.label,mount:i});
      }
    }
    s.contacts=s.contacts.filter(c=>{
      const target=s.ships.find(h=>h.id===c.target)!;
      if(target.status!=='active'||target.side===c.side||c.life<=0)return false;
      const d=distance(c,target);
      // A buster spends four seconds acquiring its lock, then traverses the remaining gap in one game tick.
      const locking=c.kind==='buster'&&(c.lockRemaining??0)>0;
      let speed=c.heavy?360:contactSpeeds[c.kind];
      if(c.kind==='buster'){
        speed=locking?Math.min(speed,d/STEP):d/STEP;
        c.lockRemaining=Math.max(0,(c.lockRemaining??0)-STEP);
      }
      const a=direction(c,target);c.vx=target.vx+Math.cos(a)*speed;c.vy=target.vy+Math.sin(a)*speed;
      if(!locking&&d<speed*STEP+90){
        if(target.fit.units.belt&&orders[target.id].shield>=4&&nextRandom(s)<Math.min(.85,.35*target.fit.units.belt)){
          event(t,'intercept',target.id,c.source,'Defensive belt intercepted '+c.kind);
        }else hits.push({contactId:c.id,from:c.source,to:c.target,arc:sector(target.a,direction(target,c)),amount:c.damage,label:c.kind==='buster'?'Buster · relativistic impact':c.kind==='missile'?'Missile impact':c.heavy?'Heavy seeker':c.kind,...(c.kind==='missile'||c.kind==='buster'?{impactFrom:{x:c.x,y:c.y}}:{})});
        return false;
      }
      c.x+=c.vx*STEP;c.y+=c.vy*STEP;c.life-=STEP;return true;
    });
    hits.forEach(hit=>apply(hit,t));
    if(step===64){
      for(const h of active(s)){
        const o=orders[h.id],target=s.ships.find(x=>x.id===o.target)!;
        if(o.special==='board'&&target.status==='active'&&target.side!==h.side){
          if(h.fit.units.transporter&&h.marines>0&&o.guns>=4&&distance(h,target)<2400&&target.shield[sector(target.a,direction(target,h))]<5){
            const count=Math.min(h.marines,2*h.fit.units.transporter);h.marines-=count;target.boarders+=count;event(t,'board',h.id,target.id,count+' marines transported');
          }else event(t,'miss',h.id,target.id,'Transport blocked · check range, power and shield facing');
        }
      }
      for(const h of active(s)){
        if(h.boarders){const k=Math.min(h.marines,h.boarders);h.marines-=k;h.boarders-=k;
          if(h.boarders>0&&h.marines===0){h.side=enemy(h.side);h.marines=h.boarders;h.boarders=0;event(t,'capture',h.id,h.id,h.fit.name+' captured');}}
      }
      for(const h of active(s)){
        const o=orders[h.id];if(o.special!=='withdraw')continue;
        const tow=active(s,h.side).find(ally=>ally!==h&&orders[ally.id].special==='tractor'&&ally.fit.units.tractor>0&&orders[ally.id].drive>=1&&distance(h,ally)<2500&&ally.driveHealth>.4);
        if(s.turn>=11&&!h.station&&(h.warp+(tow?.warp??0)>=warpRequired(s,h))&&(h.driveHealth>.4||tow)){h.status='away';event(t,'withdraw',h.id,h.id,tow?'Withdrawal assisted by tractor':'Warp withdrawal complete');}
        else event(t,'miss',h.id,h.id,'Withdrawal unavailable · requires turn 11, warp and a working drive or tow');
      }
    }
    frame(t);
  }
  adjudicate(s,s.turn,rules);s.turn++;
  return {state:s,replay:{rules,turn:initial.turn,checksum:stateHash(s),frames,events}};
}
export function frameAt(r:Replay,t:number):Frame{
  const a=r.frames[Math.min(r.frames.length-1,Math.floor(t/STEP))]??r.frames[0];
  const b=r.frames[Math.min(r.frames.length-1,Math.floor(t/STEP)+1)],mix=clamp((t-a.t)/STEP,0,1);
  const contacts=a.contacts.map(p=>{
    const next=b.contacts.find(other=>other.id===p.id);
    return next?{...p,x:p.x+(next.x-p.x)*mix,y:p.y+(next.y-p.y)*mix}:p;
  });
  return {...a,t,contacts,ships:a.ships.map((p,i)=>({...p,x:p.x+(b.ships[i].x-p.x)*mix,y:p.y+(b.ships[i].y-p.y)*mix,a:p.a+wrap(b.ships[i].a-p.a)*mix}))};
}
