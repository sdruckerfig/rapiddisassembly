import {validPhotoHull} from './photo-hull.ts';
import type {PhotoHull} from './photo-hull.ts';
export const hulls = ['Corvette','Frigate','Destroyer','Cruiser','Dreadnought','Carrier'] as const;
export const survivalValue=[[4,5,6,7,8,9],[12,14,17,21,25,29],[25,31,38,49,60,71],[58,72,86,105,125,150],[105,130,155,180,210,250],[180,210,245,285,330,380]];
export const weapons = {
  phaser:{label:'Phaser',description:'Fires a quick-charging beam.',range:10500,power:7,charge:1,damage:17,volume:0.6875},
  photon:{label:'Photon bank',description:'Hits instantly at long range.',range:15000,power:10,charge:1,damage:22,volume:3},
  disruptor:{label:'Disruptor',description:'Charges for a heavy direct hit.',range:11500,power:9,charge:2,damage:45,volume:3.5},
  plasma:{label:'Plasma launcher',description:'Homes in from any facing.',range:14000,power:9,charge:3,damage:68,volume:5},
  railgun:{label:'Railgun',description:'Fires a long-range slug.',range:16000,power:8,charge:1,damage:25,volume:3.5},
  missile:{label:'Missile launcher',description:'Fires a fast homing missile.',range:18000,power:6,charge:1,damage:32,volume:3},
  buster:{label:'Buster launcher',description:'Locks on for a heavy strike.',range:12000,power:12,charge:3,damage:90,volume:8}
} as const;
export type Weapon = keyof typeof weapons;
export function bankChargePercent(type:Weapon,units:number){
  const weapon=weapons[type];
  return Math.min(100,Math.round(100*units/(weapon.power*weapon.charge)));
}
export type Side=0|1;
export const modules = {
  crew:{label:'Crew quarters',cost:1,description:'Extra crew improve gunnery aim.'},
  reactor:{label:'Power engines',cost:2,description:'Power drives, guns and shields.'},
  drive:{label:'Maneuver drives',cost:2,description:'Add thrust for maneuvering.'},
  tank:{label:'Propellant tanks',cost:2,description:'Store fuel for longer burns.'},
  armor:{label:'Armor plating',cost:1,description:'Reduces damage to the hull.'},
  warp:{label:'Warp drives',cost:3,description:'Enable withdrawal from battle.'},
  rack:{label:'Seeker racks',cost:3,description:'Carry light or heavy seekers.'},
  bay:{label:'Drone fighter bays',cost:30,description:'Hold three drone groups per bay.'},
  belt:{label:'Defensive belts',cost:3,description:'Can intercept missiles and drones.'},
  sensor:{label:'Sensor arrays',cost:1,description:'Improve direct-fire tracking.'},
  jam:{label:'Jammers',cost:2,description:'Disrupt aim with defense power.'},
  tractor:{label:'Tractors',cost:2,description:'Tow an ally during withdrawal.'},
  transporter:{label:'Transporters',cost:2,description:'Beam marines onto enemy ships.'},
  marine:{label:'Marine berths',cost:1,description:'Carry marines for boarding.'},
  cargo:{label:'Cargo holds',cost:3,description:'Intact cargo earns mission points.'},
  troop:{label:'Battalions',cost:4,description:'Secure territory in Invasion.'}
} as const;
export type Module=keyof typeof modules;
export type Mount={type:Weapon,mask:number};
export type Blueprint={photoHull?:PhotoHull;heavySeekers?:number;name:string,size:number,tech:number,units:Record<Module,number>,shields:number[],mounts:Mount[]};
export const keys=Object.keys(modules) as Module[];
export const clone=<T>(x:T):T=>structuredClone(x);
export const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
export const enemy=(side:Side):Side=>side===0?1:0;
export function volume(b:Blueprint){
  const capacity=(9+b.tech)*2**b.size;
  const quarters=Math.ceil(capacity/12);
  const systems=keys.reduce((sum,k)=>sum+b.units[k]*modules[k].cost,0);
  const shield=b.shields.reduce((a,v)=>a+v/8,0);
  const mounts=b.mounts.reduce((sum,m)=>sum+weapons[m.type].volume+(m.type==='plasma'?0:(m.mask.toString(2).replace(/0/g,'').length-2)*3/16),0);
  return {capacity,used:quarters+systems+shield+mounts,free:capacity-quarters-systems-shield-mounts};
}
export function specs(b:Blueprint){
  const v=volume(b);
  const dry=22000*(1+b.size)**1.6+v.used*1650;
  const fuel=1000*b.units.tank*(1+b.size);
  const thrust=b.units.drive*(170000+15000*b.tech);
  const isp=340+b.tech*55;
  return {dry,fuel,thrust,isp,dv:isp*9.80665*Math.log1p(fuel/dry),accel:thrust/(dry+fuel),power:8*b.units.reactor,hp:26*(b.size+1)+b.units.armor*5};
}
export function validBlueprint(value:unknown):value is Blueprint{
  if(!value||typeof value!=='object')return false;
  const b=value as Blueprint,integer=(n:unknown,lo:number,hi:number)=>typeof n==='number'&&Number.isInteger(n)&&n>=lo&&n<=hi;
  return typeof b.name==='string'&&b.name.trim().length>0&&b.name.length<=32&&integer(b.size,0,hulls.length-1)&&integer(b.tech,1,6)
    &&(b.photoHull===undefined||validPhotoHull(b.photoHull))
    &&!!b.units&&keys.every(k=>integer(b.units[k],0,120))&&Array.isArray(b.shields)&&b.shields.length===8&&b.shields.every(x=>integer(x,0,64))
    &&Array.isArray(b.mounts)&&b.mounts.length<=12&&b.mounts.every(m=>m&&Object.hasOwn(weapons,m.type)&&integer(m.mask,1,255))
    &&(b.heavySeekers===undefined||integer(b.heavySeekers,0,b.units.rack*2))&&b.units.reactor>=1&&volume(b).free>=0;
}
export function standard(size=3,tech=5,name='Kestrel'):Blueprint{
  const units=Object.fromEntries(keys.map(k=>[k,0])) as Record<Module,number>;
  Object.assign(units,{reactor:1,drive:1,tank:1,warp:size>0?1:0});
  if(size>=1)Object.assign(units,{reactor:2,drive:2,tank:2,armor:1,crew:1});
  if(size>=2)Object.assign(units,{reactor:3,drive:3,tank:3,armor:2,sensor:1,rack:1,belt:1,marine:2});
  if(size>=3)Object.assign(units,{reactor:4,drive:5,tank:5,armor:5,crew:3,sensor:2,jam:1,tractor:1,transporter:1,marine:4,warp:2});
  if(size===4)Object.assign(units,{reactor:6,drive:7,tank:7,armor:8,bay:1,marine:6});
  const mounts:Mount[]=[];
  if(hulls[size]==='Carrier'){
    Object.assign(units,{reactor:6,drive:5,tank:7,armor:4,bay:4,crew:7,belt:3,sensor:3,rack:0});
    mounts.push({type:'phaser',mask:255},{type:'phaser',mask:255});
  }else{
    mounts.push({type:'phaser',mask:129});
    if(size>=1)mounts.push({type:'photon',mask:195});
    if(size>=2)mounts.push({type:'phaser',mask:255});
    if(size>=3)mounts.push({type:'disruptor',mask:231});
  }
  const b:Blueprint={name,size,tech,units,shields:Array(8).fill(size+1),mounts};
  // Lower-tech small frames trade armor and the second mount for space.
  while(volume(b).free<0&&b.mounts.length>1)b.mounts.pop();
  while(volume(b).free<0&&b.units.armor>0)b.units.armor--;
  while(volume(b).free<0&&b.units.tank>1)b.units.tank--;
  return b;
}
export const scenarios=[
 {id:'duel',name:'Deepspace Encounter',sector:'Tycho Reach',tag:'Duel',objective:'Defeat the rival cruiser or withdraw with the stronger surviving ship.',roster:'1 vs 1',limit:0},
 {id:'commerce',name:'Commerce Raider',sector:'The Sable Route',tag:'Interdiction',objective:'Raid seven cargo holds before turn ten. The transport scores for each hold it brings home.',roster:'1 vs 1',limit:10},
 {id:'raid',name:'Planetary Raid',sector:'Meridian Low Orbit',tag:'Orbital assault',objective:'Break the orbital station in ten turns. Three interceptors defend the station.',roster:'1 vs 4',limit:10},
 {id:'dogfight',name:'Dogfight',sector:'The Glass Belt',tag:'Fleet action',objective:'Field up to four ships per side. Hunt the rival fleet or secure the advantage and withdraw.',roster:'1–4 vs 1–4',limit:0},
 {id:'invasion',name:'Invasion',sector:'Caldera Crossing',tag:'Troop convoy',objective:'Finish the engagement with three battalions still on the field to secure the territory bonus.',roster:'4 vs 4',limit:0},
 {id:'surprise',name:'Surprise Attack',sector:'Nightfall Expanse',tag:'Solo challenge',objective:'Survive an ambush by one to four autonomous dreadnoughts with unfamiliar loadouts.',roster:'1–4 vs 1–4',limit:0}
] as const;
export type Mission=typeof scenarios[number]['id'];
export function mission(id:Mission){return scenarios.find(m=>m.id===id)!;}
