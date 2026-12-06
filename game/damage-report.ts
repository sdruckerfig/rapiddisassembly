import type {Side} from './catalog.ts';
import type {ReadbackStation} from './bridge.ts';
import type {Replay,Ship} from './state.ts';

export interface CrewReport {
  station:Exclude<ReadbackStation,'bridge'>;
  text:string;
}

export function crewDamageReports(replay:Replay,side:Side,roster:Ship[]):CrewReport[]{
  const engineering:string[]=[],navigation:string[]=[],weapons:string[]=[];
  const final=replay.frames.at(-1)?.ships??[];
  for(const before of replay.frames[0]?.ships??[]){
    if(before.side!==side||before.status!=='active')continue;
    const after=final.find(ship=>ship.id===before.id);
    if(!after)continue;
    const ship=roster.find(h=>h.id===before.id),name=ship?.fit.name||before.id;
    if(after.side!==side||after.status==='wreck'){
      engineering.push(after.status==='wreck'?name+' was lost.':'We lost control of '+name+'.');
      navigation.push(name+' helm telemetry was lost.');
      weapons.push(name+' fire control is no longer available.');
      continue;
    }
    if(after.hp<before.hp){
      const remaining=ship?.maxHp?Math.ceil(after.hp/ship.maxHp*100)+' percent integrity':Math.ceil(after.hp)+' hull points';
      engineering.push(name+' took hull damage and has '+remaining+' remaining.');
    }
    const events=replay.events.filter(e=>e.to===before.id&&e.kind==='system');
    const start=before.systems,end=after.systems;
    if(start&&end){
      if(end.reactor<start.reactor)engineering.push(name+' reactor output fell to '+Math.round(end.reactor*100)+' percent.');
      if(end.drive<start.drive)navigation.push(name+' maneuver drive is down to '+Math.round(end.drive*100)+' percent.');
      if(end.warp<start.warp)navigation.push(name+' has '+end.warp+' working warp '+(end.warp===1?'drive':'drives')+' remaining.');
    }else{
      for(const entry of new Set(events.map(e=>e.text))){
        if(/maneuver drive|warp drive/i.test(entry))navigation.push(name+'. '+entry.replace(' · ','. ')+'.');
        if(/reactor/i.test(entry)&&/reduced/i.test(entry))engineering.push(name+'. '+entry+'.');
      }
    }
    const sectors=start&&end?end.limits.flatMap((n,i)=>n<start.limits[i]?[i+1]:[]):
      [...new Set(events.filter(e=>e.arc!==undefined&&/battery damage/i.test(e.text)).map(e=>e.arc!+1))];
    if(sectors.length)weapons.push(name+' lost shield battery capacity in '+(sectors.length===1?'sector ':'sectors ')+sectors.join(', ')+'.');
    else if(replay.events.some(e=>e.kind==='hit'&&e.to===before.id))weapons.push(name+' took incoming fire. No shield battery damage reported.');
    if(after.status==='away')navigation.push(name+' completed withdrawal.');
  }
  return [
    {station:'power',text:engineering.join(' ')||'No new hull or reactor damage reported.'},
    {station:'navigator',text:navigation.join(' ')||'No new maneuver or warp drive damage reported.'},
    {station:'weapons',text:weapons.join(' ')||'No new damage to tactical systems reported.'},
    ...(replay.captain?.radio&&side===0?[{station:'comms' as const,text:'Rival transmission logged from '+replay.captain.radio.from+'. The recording is on the open channel.'}]:[])
  ];
}
