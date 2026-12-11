import {sector} from './combat.ts';
import {wrap} from './flight.ts';
import {direction,shieldLimit} from './state.ts';
import type {Event,Ship} from './state.ts';

export function defensiveFacing(ship:Ship,target:Ship) {
  if(ship.station||ship.fuel<=0||ship.driveHealth<=0)return null;
  const bearing=direction(ship,target);
  const exposed=sector(ship.a,bearing);
  const candidates=ship.shield.map((charge,index)=>{
    const heading=wrap(bearing+(index+.5)*Math.PI/4);
    return {index,charge,heading,rotation:Math.abs(wrap(heading-ship.a))};
  }).filter(f=>f.charge>ship.shield[exposed]+.5 && shieldLimit(ship,f.index)>0);
  return candidates.sort((a,b)=>b.charge-a.charge||a.rotation-b.rotation)[0]??null;
}

export function replayHighlights(events:Event[],shipId:string) {
  // Keep one readable moment per timestamp. Prefer what happened to the player's ship.
  const moments=new Map<number,{index:number;priority:number}>();
  const weight={destroy:10,capture:9,withdraw:8,hit:6,intercept:7,launch:4,board:5,system:2,miss:1};
  events.forEach((event,index)=>{
    const priority=weight[event.kind]+(event.to===shipId||event.from===shipId?1:0)
      +(event.kind==='hit'&&event.to===shipId&&!event.text.includes('absorbed 0 ')?1.5:0)
      +(event.kind==='system'&&event.text.startsWith('Cargo hold lost')?7:0);
    if(priority>(moments.get(event.t)?.priority??0))moments.set(event.t,{index,priority});
  });
  return [...moments.values()].map(m=>m.index);
}

export function describeMoment(event:Event,ships:Ship[]) {
  const name=(id:string)=>ships.find(h=>h.id===id)?.fit.name??id;
  if(event.kind==='destroy')return name(event.to)+' broke apart.';
  if(event.kind==='system'){
    const holds=event.text.match(/^Cargo hold lost · (\d+) intact$/)?.[1];
    if(holds!==undefined){
      const capacity=ships.find(h=>h.id===event.to)?.fit.units.cargo;
      if(holds==='0')return name(event.to)+' lost its last cargo hold.';
      const first=capacity===Number(holds)+1;
      return name(event.to)+(first?' lost its first cargo hold. ':' lost a cargo hold. ')+holds+(capacity?' of '+capacity:'')+' remain.';
    }
  }
  if(event.kind==='intercept')return name(event.from)+' intercepted '+name(event.to)+'’s '+event.text.split('intercepted ').pop()+'.';
  if(event.kind==='hit'){
    const hit=event.text.match(/^(.+) · sector (\d+) absorbed (\d+) · hull −(\d+)$/);
    if(hit)return name(event.to)+'’s sector '+hit[2]+' absorbed '+hit[3]+' damage from '+name(event.from)+'’s '+hit[1].toLowerCase()+'. '+(hit[4]==='0'?'Hull held.':'Hull lost '+hit[4]+'.');
  }
  return name(event.from)+' → '+name(event.to)+' · '+event.text;
}
