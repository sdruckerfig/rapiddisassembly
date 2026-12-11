import {validCoordinate} from './course.ts';
import type {Coordinates} from './course.ts';
import {clamp,clone,enemy,mission,standard,specs,survivalValue,validBlueprint} from './catalog.ts';
import type {Blueprint,Mission,Side,Weapon} from './catalog.ts';
import type {Motion,Field,Burn} from './flight.ts';
import type {CaptainTurn} from './captain.ts';
export type Skill='cadet'|'captain'|'admiral';
export type Special='none'|'heavy'|'seekers'|'fighters'|'board'|'tractor'|'withdraw';
export type Trigger='time'|'range'|'last'|'hold';
export type FireOrder={target:string;trigger:Trigger;second:number;range:number};
export interface Order extends Burn {waypoint?:Coordinates;battery?:BatteryOrder;next?:Burn; banks?:Record<string,FireOrder>;target:string;trigger:Trigger;second:number;range:number;drive:number;guns:number;shield:number;focus:number;special:Special;mount:number}
export type BatteryOrder={from:number;units:number;to:'reactor'|'focus'};
export type Orders=Record<string,Order>;
export interface Ship extends Motion {heavy?:number;batteryLimit?:number[];id:string;side:Side;original:Side;fit:Blueprint;hp:number;maxHp:number;shield:number[];driveHealth:number;reactorHealth:number;charges:number[];status:'active'|'wreck'|'away';cargo:number;troops:number;marines:number;boarders:number;ammo:number;fighters:number;station:boolean;scoreValue:number;warp:number;}
export const contactKinds=['seekers','fighters','plasma','missile','buster'] as const;
export interface Contact {id:string;side:Side;source:string;target:string;x:number;y:number;vx:number;vy:number;life:number;kind:typeof contactKinds[number];lockRemaining?:number;heavy?:boolean;damage:number}
export interface State {version:1;id:Mission;seed:number;rng:number;turn:number;ships:Ship[];contacts:Contact[];serial:number;field?:Field;result:null|{winner:Side|null;reason:string;score:[number,number]}}
export interface Config {exercise?:'coast'|'shield';id:Mission;seed:number;count:number;wing?:number;fleets:[Blueprint[],Blueprint[]];skill:Skill}
export interface Pose {systems?:{charges:number[];shields:number[];limits:number[];drive:number;reactor:number;warp:number};id:string;x:number;y:number;a:number;hp:number;fuel:number;vx:number;vy:number;side:Side;status:Ship['status'];burn:boolean}
export interface Frame {t:number;ships:Pose[];contacts:Pick<Contact,'x'|'y'|'kind'|'id'>[]}
export interface Event {contactId?:string;shieldOpened?:boolean;hullDamage?:number;t:number;kind:'hit'|'miss'|'launch'|'intercept'|'capture'|'withdraw'|'system'|'destroy'|'board';from:string;to:string;text:string;arc?:number;mount?:number;weapon?:Weapon;impactFrom?:{x:number;y:number}}
export interface Replay {rules?:number;turn:number;checksum:string;frames:Frame[];events:Event[];captain?:CaptainTurn}
export const currentReplayRules=3;
export const nextRandom=(s:State)=>((s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0)/4294967296);
export const active=(s:State,side?:Side)=>s.ships.filter(x=>x.status==='active'&&(side===undefined||x.side===side));
export const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
export const direction=(a:{x:number;y:number},b:{x:number;y:number})=>Math.atan2(b.y-a.y,b.x-a.x);
export function makeShip(fit:Blueprint,side:Side,index:number):Ship{
  const p=specs(fit),sign=side===0?1:-1;
  return {id:(side?'R':'K')+(index+1),side,original:side,fit:clone(fit),x:-sign*(2400+index*880),y:(index%2?1:-1)*index*650+sign*180,
    vx:sign*21,vy:sign*8,a:side?Math.PI:0,omega:0,fuel:p.fuel,hp:p.hp,maxHp:p.hp,shield:fit.shields.map(n=>n*3),driveHealth:1,reactorHealth:1,
    charges:fit.mounts.map(()=>0),status:'active',cargo:fit.units.cargo,troops:fit.units.troop,marines:fit.units.marine,boarders:0,ammo:fit.units.rack*4-2*(fit.heavySeekers??0),...(fit.heavySeekers?{heavy:fit.heavySeekers}:{}),fighters:fit.units.bay*3,
    station:false,scoreValue:survivalValue[fit.size][fit.tech-1],warp:fit.units.warp};
}
export const defaults=(id:Mission='duel'):Config=>({id,seed:731160,count:2,fleets:[[],[]],skill:'captain'});
const names=[['Kestrel','Lark','Heron','Sable'],['Vesper','Morrow','Umbra','Vigil']];
export function createGame(c:Config):State{
  const s:State={version:1,id:c.id,seed:c.seed,rng:c.seed>>>0,turn:1,ships:[],contacts:[],serial:0,result:null};
  const rosters:Record<Mission,[number[],number[]]>={duel:[[3],[3]],commerce:[[3],[4]],raid:[[4],[4,2,2,2]],invasion:[[4,3,3,3],[4,2,2,2]],dogfight:[[],[]],surprise:[Array.from({length:Math.min(4,Math.max(1,c.wing??c.fleets[0].length))},(_,i)=>c.fleets[0][i]?.size??4),Array(clamp(c.count,1,4)).fill(4)]};
  for(const side of [0,1] as const){
    const sizes=c.id==='dogfight'?Array.from({length:clamp(c.count,1,4)},(_,i)=>c.fleets[side][i]?.size??(i===0?3:2)):rosters[c.id][side];
    for(const [i,size] of sizes.entries()){
      const isRobot=c.id==='surprise'&&side===1;
      const pick=c.fleets[side][i],locked=(c.id==='commerce'&&side===1)||(c.id==='raid'&&side===1&&i===0)||isRobot;
      const b=pick&&!locked&&validBlueprint(pick)&&pick.size===size?clone(pick):standard(size,isRobot?6:5,names[side][i]);
      if(isRobot)b.mounts[1]={type:nextRandom(s)<.5?'plasma':'photon',mask:255};
      if(c.id==='commerce'&&side===1){b.name='Wayfarer';b.units.cargo=7;b.units.drive=3;b.units.bay=0;b.units.rack=0;b.mounts=b.mounts.slice(0,2);}
      if(c.id==='invasion'&&side===0&&!pick){b.units.troop=1;if(i===0)b.name='Peregrine';}
      if(c.id==='raid'&&side===1&&i===0){b.mounts=[];b.units.rack=0;b.units.bay=0;b.units.drive=0;b.units.warp=0;b.units.armor+=12;}
      if(c.id==='raid'&&side===1&&i>0)b.units.warp=0;
      const ship=makeShip(b,side,i);
      if(c.id==='raid'){
        s.field={mu:3.98600435507e14};ship.x+=7e6;ship.vy+=Math.sqrt(s.field.mu/7e6);
        if(side===1&&i===0){ship.fit.name='Meridian Station';ship.station=true;ship.vx=0;ship.hp*=1.5;ship.maxHp=ship.hp;}
      }
      if(c.exercise==='shield'&&c.id==='duel'&&side===0){
        ship.batteryLimit=[...ship.shield];
        for(const forward of [0,7]){
          ship.batteryLimit[forward]=Math.min(3,ship.shield[forward]);
          ship.shield[forward]=ship.batteryLimit[forward];
        }
      }
      s.ships.push(ship);
    }
  }
  return s;
}
export const power=(s:Ship)=>Math.max(0,Math.floor(s.fit.units.reactor*8*s.reactorHealth));
export const shieldLimit=(ship:Ship,i:number)=>ship.batteryLimit?.[i]??ship.fit.shields[i]*3;
export const fundedPower=(ship:Ship,order:Pick<Order,'battery'>)=>power(ship)+(order.battery?.to==='reactor'?Math.floor(order.battery.units/4):0);
export function defaultOrder(s:State,ship:Ship):Order{
  const targets=active(s,enemy(ship.side)).sort((a,b)=>distance(ship,a)-distance(ship,b));
  const target=targets[0],p=power(ship);
  return {target:target?.id??'',heading:target?direction(ship,target):ship.a,start:0,duration:0,throttle:1,trigger:'time',second:9,range:6000,
    drive:Math.min(6,Math.floor(p/4)),guns:Math.ceil(p*.54),shield:Math.max(0,p-Math.min(6,Math.floor(p/4))-Math.ceil(p*.54)),focus:0,special:'none',mount:-1};
}
export function defaultOrders(s:State,side:Side):Orders{return Object.fromEntries(active(s,side).map(ship=>[ship.id,defaultOrder(s,ship)]));}
export function validOrders(s:State,side:Side,value:unknown):value is Orders{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const orders=value as Orders,ships=active(s,side);
  if(Object.keys(orders).length!==ships.length)return false;
  return ships.every(ship=>{
    const o=orders[ship.id],bounded=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
    const knownTarget=(id:string)=>active(s,enemy(side)).some(t=>t.id===id);
    const validFire=(f:FireOrder)=>f&&knownTarget(f.target)&&['time','range','last','hold'].includes(f.trigger)&&Number.isInteger(f.second)&&bounded(f.second,1,16)&&bounded(f.range,1,50000);
    if(o?.waypoint!==undefined&&(!o.waypoint||!validCoordinate(o.waypoint.x)||!validCoordinate(o.waypoint.y)))return false;
    const b=o?.battery;
    if(b&&(!Number.isInteger(b.from)||!bounded(b.from,0,7)||!Number.isInteger(b.units)||!bounded(b.units,0,Math.floor(ship.shield[b.from]))
      ||!['focus','reactor'].includes(b.to)||b.to==='focus'&&b.from===o.focus))return false;
    if(o?.special==='heavy'&&!(ship.heavy&&ship.heavy>0))return false;
    const next=o?.next;
    if(next&&(!bounded(next.heading,-Math.PI,Math.PI)||!bounded(next.start,o.start+o.duration,16)||!bounded(next.duration,0,16-next.start)||!bounded(next.throttle,0,1)||![next.start,next.duration].every(v=>Number.isInteger(v*4))))return false;
    if(o?.banks&&(!Object.entries(o.banks).every(([i,f])=>/^\d+$/.test(i)&&Number(i)<ship.fit.mounts.length&&validFire(f))))return false;
    return o&&knownTarget(o.target)&&bounded(o.heading,-Math.PI,Math.PI)&&bounded(o.start,0,16)&&bounded(o.duration,0,16-o.start)
      &&[o.start,o.duration].every(v=>Number.isInteger(v*4))&&bounded(o.throttle,0,1)&&Number.isInteger(o.second)&&bounded(o.second,1,16)
      &&bounded(o.range,1,50000)&&[o.drive,o.guns,o.shield,o.focus,o.mount].every(Number.isInteger)&&Math.min(o.drive,o.guns,o.shield)>=0
      &&o.drive+o.guns+o.shield<=fundedPower(ship,o)&&bounded(o.focus,0,7)&&bounded(o.mount,-1,ship.fit.mounts.length-1)
      &&['none','heavy','seekers','fighters','board','tractor','withdraw'].includes(o.special)&&['time','range','last','hold'].includes(o.trigger);
  });
}
export function scorecard(s:State){
  const rows=s.ships.map(h=>{
    const condition=h.hp/h.maxHp;
    const transport=s.id==='commerce'&&h.original===1;
    const factor=transport?.25+h.cargo/16:s.id==='raid'&&h.original===1&&!h.station?.25:1;
    return {id:h.id,name:h.fit.name,side:h.side,
      detail:h.status==='wreck'?'Lost':transport?h.cargo+' of 7 holds intact':h.side!==h.original?'Captured':h.status==='away'?'Withdrew':Math.ceil(condition*100)+'% hull',
      value:h.status==='wreck'?0:h.scoreValue*condition*factor};
  });
  if(s.id==='invasion'){
    const troops=active(s,0).reduce((n,h)=>n+h.troops,0);
    rows.push({id:'territory',name:'Territory',side:troops>=3?0:1,detail:troops+' of 3 battalions on field',
      value:1.25*(s.ships.find(h=>h.original===0&&h.fit.size===4)?.scoreValue??210)});
  }
  return rows;
}
export function scores(s:State,rules=currentReplayRules):[number,number]{
  const points:[number,number]=[0,0];
  for(const row of scorecard(s))points[row.side]+=row.value;
  return rules<3?[Math.round(points[0]),Math.round(points[1])]:points;
}
const emptyField='One fleet has left the field.',expiredClock='The mission clock has expired.';
function scoredResult(s:State,reason:string,rules=currentReplayRules):NonNullable<State['result']>{
  const score=scores(s,rules);
  return {score,winner:score[0]===score[1]?null:score[0]>score[1]?0:1,reason};
}
export function adjudicate(s:State,turn:number,rules=currentReplayRules){
  const limit=mission(s.id).limit,empty=[0,1].some(i=>!active(s,i as Side).length);
  if(!empty&&!(limit&&turn>=limit))return;
  s.result=scoredResult(s,empty?emptyField:expiredClock,rules);
}
export function reportedResult(s:State):State['result']{
  const result=s.result;
  // Re-score old flight records for the report while preserving their original checksums.
  if(result&&(result.reason===emptyField||result.reason===expiredClock))return scoredResult(s,result.reason);
  return result;
}

export function warpRequired(s:State,h:Ship){
  if(h.station||s.id==='raid'&&h.side===1||s.id==='invasion'&&h.side===1&&h.fit.size===2)return Infinity;
  if(s.id==='duel')return h.side===1?2:1;
  if(['commerce','raid','invasion'].includes(s.id)&&h.side===0)return 2;
  return 1;
}
