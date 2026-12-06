import {photoProfile} from '../game/photo-hull.ts';
import type {PhotoHull} from '../game/photo-hull.ts';
import {weapons} from '../game/catalog.ts';
import profiles from './hull-profiles.json' with {type:'json'};
import type {Mount,Side} from '../game/catalog.ts';
import {shieldLimit} from '../game/state.ts';
import type {Event,Pose,Ship} from '../game/state.ts';

type HullProfile=(typeof profiles)[keyof typeof profiles];
export function hullProfile(size:number,side:Side,custom?:PhotoHull){
  if(custom)return photoProfile(custom);
  return (profiles as Partial<Record<string,HullProfile>>)[side+'-'+size];
}

export function hardpointPosition(index:number,size:number,side:Side=0,custom?:PhotoHull){
  const position=hullProfile(size,side,custom)?.mounts[index];
  if(position)return position;
  return {x:1.46-Math.floor(index/2)*.61,y:.46,z:(index%2===0?1:-1)*(.57+size*.06)};
}
export function firingSectors(mount:Mount){
  const mask=mount.type==='plasma'?255:mount.mask;
  return Array.from({length:8},(_,i)=>i).filter(i=>mask&(1<<i));
}
export function bankReport(mount:Mount,index:number,charge:number|undefined){
  const w=weapons[mount.type],sectors=firingSectors(mount),letter=String.fromCharCode(65+index);
  const ready=charge===undefined?'Charge unavailable':Math.min(100,Math.round(100*charge/(w.power*w.charge)))+'% charged';
  return {name:'Mount '+letter+' · '+w.label,letter,sectors,summary:ready+' · '+(sectors.length===8?'360° coverage':'Sectors '+sectors.map(i=>i+1).join(', '))};
}
export interface Reading {name:string;value:string;level:'nominal'|'damaged'|'critical'|'unknown';history:Event[]}
export function schematicReadings(ship:Ship,pose:Pose|undefined,replaying:boolean,visible:boolean,events:Event[]):Record<string,Reading>{
  const details=visible&&(!replaying||!!pose?.systems);
  const systems=pose?.systems;
  const log=events.filter(e=>e.to===ship.id);
  function reading(name:string,ratio:number|undefined,history:Event[],value?:string):Reading{
    return {name,value:value??(ratio===undefined?'Telemetry unavailable':Math.ceil(100*ratio)+'% integrity'),
      level:ratio===undefined?'unknown':ratio>=1?'nominal':ratio<=.4?'critical':'damaged',history:history.slice(-2).reverse()};
  }
  const reports:Record<string,Reading>={
    hull:reading('Hull',replaying?(pose&&pose.hp/ship.maxHp):ship.hp/ship.maxHp,log.filter(e=>['hit','destroy','capture','board'].includes(e.kind))),
    drive:reading('Maneuver drive',details?(systems?.drive??ship.driveHealth):undefined,log.filter(e=>e.text.startsWith('Maneuver drive damaged'))),
    reactor:reading('Reactor',details?(systems?.reactor??ship.reactorHealth):undefined,log.filter(e=>e.text.startsWith('Reactor output reduced')))
  };
  if(ship.fit.units.warp){
    const working=systems?.warp??ship.warp,total=ship.fit.units.warp;
    reports.warp=reading('Warp drive',details?working/total:undefined,log.filter(e=>e.text.startsWith('Warp drive disabled')),details?working+' of '+total+' units operational':undefined);
  }
  for(let i=0;i<8;i++){
    const installed=ship.fit.shields[i]*3,limit=systems?.limits[i]??shieldLimit(ship,i);
    const charge=systems?.shields[i]??ship.shield[i];
    reports['sector'+i]=reading('Shield sector '+(i+1),details&&installed?limit/installed:undefined,
      log.filter(e=>e.arc===i&&(e.kind==='hit'||e.kind==='system')),
      details?(installed?Math.floor(charge)+' charge · '+limit+' / '+installed+' capacity':'No shield installed'):undefined);
  }
  return reports;
}
