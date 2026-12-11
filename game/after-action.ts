import {distance} from './state.ts';
import type {Side} from './catalog.ts';
import type {Event,Replay,Ship} from './state.ts';
import type {CrewReport} from './damage-report.ts';

export interface OfficerAdvice extends CrewReport {turn?:number;second?:number;shipId?:string}
interface Finding extends OfficerAdvice {turn:number;priority:number}

// Each officer cites one recorded turn. Favor costly, actionable incidents over routine observations.
export function officerReview(turns:Replay[],side:Side,roster:Ship[]):OfficerAdvice[] {
  const findings=new Map<CrewReport['station'],Finding>();
  for(const replay of turns){
    const start=replay.frames[0],end=replay.frames.at(-1);
    if(!start||!end)continue;
    let shipId:string|undefined;
    function report(station:Finding['station'],priority:number,text:string,event?:Pick<Event,'t'>){
      if(priority>(findings.get(station)?.priority??-1))findings.set(station,{station,priority,turn:replay.turn,second:event?.t??0,shipId,text});
    }
    if(replay.captain?.radio&&side===0){
      const sender=replay.captain.radio.from;
      const sentFire=replay.events.some(e=>e.from===sender&&(e.kind==='launch'||e.kind==='hit'));
      report('comms',sentFire?2:1,sentFire?'The hail from '+sender+' coincided with outgoing fire. Check its firing events before responding to the next taunt.':
        sender+' hailed us on the open channel. Compare the transmission with the contact track before changing course.');
    }else report('comms',0,'No rival hail was recorded. Use the contact tracks in the flight recorder to identify who fired first.');
    for(const before of start.ships.filter(h=>h.side===side&&h.status==='active')){
      shipId=before.id;
      const after=end.ships.find(h=>h.id===before.id);
      if(!after)continue;
      const name=roster.find(h=>h.id===before.id)?.fit.name??before.id;
      const incoming=replay.events.filter(e=>e.to===before.id&&e.kind==='hit');
      const shots=replay.events.filter(e=>e.from===before.id);
      const loss=Math.max(0,Math.round(before.hp-after.hp));
      const sectorHits=new Map<number,number>();
      for(const hit of incoming)if(hit.arc!==undefined)sectorHits.set(hit.arc,(sectorHits.get(hit.arc)??0)+1);
      const exposed=[...sectorHits].sort((a,b)=>b[1]-a[1])[0];
      if(exposed)report('power',20+loss,name+' took '+exposed[1]+(exposed[1]===1?' hit':' hits')+' on sector '+(exposed[0]+1)+'. Reinforce that facing before the next exchange, or rotate a charged shield toward the attacker.',incoming.find(e=>e.arc===exposed[0]));
      else report('power',loss?10:1,name+(loss?' lost '+loss+' hull points. Protect a charged facing before closing again.':' held its hull integrity. Keep a shield reserve when shifting power to weapons.'));
      const outOfArc=shots.filter(e=>e.kind==='miss'&&e.text.includes('outside mount sector')).length;
      const outOfRange=shots.filter(e=>e.kind==='miss'&&e.text.includes('maximum range')).length;
      if(outOfArc)report('navigator',60+outOfArc,name+' had '+outOfArc+(outOfArc===1?' shot':' shots')+' outside its mount sector. Preview the bow at the firing second and turn the bank toward the contact.',shots.find(e=>e.kind==='miss'&&e.text.includes('outside mount sector')));
      else if(outOfRange)report('navigator',50+outOfRange,name+' fired beyond range. Check closest approach and set a burn that brings the contact inside the weapon envelope.',shots.find(e=>e.kind==='miss'&&e.text.includes('maximum range')));
      else {
        const other=start.ships.filter(h=>h.side!==side&&h.status==='active').sort((a,b)=>distance(a,before)-distance(b,before))[0];
        const last=other&&end.ships.find(h=>h.id===other.id);
        if(last)report('navigator',2,name+' ended '+(distance(after,last)/1000).toFixed(1)+' km from '+(roster.find(h=>h.id===last.id)?.fit.name??last.id)+'. Use the contact forecast to time the next firing pass.',end);
      }
      const charging=shots.filter(e=>e.kind==='miss'&&e.text.includes('charging')).length;
      const intercepted=replay.events.find(e=>e.kind==='intercept'&&e.to===before.id);
      if(charging)report('weapons',50+charging,name+' had '+charging+(charging===1?' bank still charging':' banks still charging')+' at the firing order. Prioritize one bank and check its charge before committing.',shots.find(e=>e.kind==='miss'&&e.text.includes('charging')));
      else if(intercepted)report('weapons',40,name+' had a launch intercepted. Try a direct-fire bank while the enemy defensive belt is active.',intercepted);
      else {
        const hit=shots.find(e=>e.kind==='hit');
        report('weapons',hit?5:1,hit?name+' landed a hit at '+hit.t+' s. Check the same range and firing arc before repeating that order.':name+' recorded no weapon hits. Preview a charged bank’s arc and choose a firing time inside range.',hit);
      }
    }
  }
  const stations:CrewReport['station'][]=['power','navigator','weapons','comms'];
  return stations.map(station=>{
    const f=findings.get(station);
    return {station,turn:f?.turn,second:f?.second,shipId:f?.shipId,text:f?'Turn '+f.turn+' · '+f.text:'No usable station telemetry was recorded.'};
  });
}
