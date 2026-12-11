import {useMemo} from 'preact/hooks';
import {coastTrack,firingEnvelope,sector} from '../game/combat.ts';
import {allocationReadback,bankLetter,bankReadiness,burnSummary} from '../game/turn-plan.ts';
import type {encounterForecast} from '../game/combat.ts';
import {distance,direction} from '../game/state.ts';
import {weapons} from '../game/catalog.ts';
import type {Order,Ship,State} from '../game/state.ts';

interface Props {
  forecast:ReturnType<typeof encounterForecast>;state:State;ship:Ship;target:Ship;order:Order;mountIndex:number;second:number;locked:boolean;
  setSecond:(n:number)=>void;moveShot:(n:number)=>void;chooseBank:(index:number)=>void;
}
export function CoursePreview({forecast,ship,orbital,second}:{
  forecast:Props['forecast'];ship:Ship;orbital:boolean;second:number;
}){
  // Keep both tracks in the same moving frame as the orbital tactical plot.
  const local=(p:Props['forecast']['own'][number])=>({
    x:p.x-ship.x-(orbital?ship.vx*p.t:0),y:ship.y-p.y+(orbital?ship.vy*p.t:0)
  });
  const own=forecast.own.map(local),contact=forecast.contact.map(local);
  const points=[...own,...contact],xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const scale=Math.min(78/Math.max(1,right-left),32/Math.max(1,bottom-top));
  const position=(p:{x:number;y:number})=>[47+(p.x-(left+right)/2)*scale,23+(p.y-(top+bottom)/2)*scale].join(',');
  const tick=Math.round(second*4);
  return <svg class="course-preview" viewBox="0 0 94 46" aria-hidden="true" focusable="false">
    <polyline class="course-own" points={own.map(position).join(' ')}/>
    <polyline class="course-contact" points={contact.map(position).join(' ')}/>
    <polyline class="course-sight" points={position(own[tick])+' '+position(contact[tick])}/>
    <path class="course-ship" transform={'translate('+position(own[tick])+') rotate('+(-forecast.own[tick].a*180/Math.PI)+')'} d="M5 0L-3 3l1-3-1-3Z"/>
    <path class="course-target" transform={'translate('+position(contact[tick])+')'} d="M0 -3.5 3.5 0 0 3.5 -3.5 0Z"/>
  </svg>;
}
export function CommandPlot({forecast,state,ship,target,order,mountIndex,second,locked,setSecond,moveShot,chooseBank}:Props){
  const coast=useMemo(()=>coastTrack(state,ship,1),[state,ship]);
  const index=Math.round(second*4),pose=forecast.own[index],contact=forecast.contact[index];
  const range=distance(pose,contact),facing=sector(pose.a,direction(pose,contact));
  const mount=ship.fit.mounts[mountIndex],override=order.banks?.[mountIndex],fire=override??order;
  const scheduled=order.mount===-1||order.mount===mountIndex;
  const envelope=mount?firingEnvelope(mount,facing,range):undefined;
  const banks=bankReadiness(ship,order);
  const scope=override||order.mount>=0?'Bank '+bankLetter(mountIndex):'Shared salvo';
  const marks=new Map<number,string[]>();
  const add=(t:number,label:string)=>marks.set(t,[...(marks.get(t)??[]),label]);
  const burn=burnSummary(ship,order);
  if(!burn.startsWith('Coasting'))for(const b of [order,order.next]){
    if(b&&b.duration&&b.throttle){add(b.start,'Ignition');add(b.start+b.duration,'Cutoff');}
  }
  for(const [i] of ship.fit.mounts.entries()){
    if(order.mount>=0&&order.mount!==i)continue;
    const f=order.banks?.[i]??order;
    if(f.trigger==='time')add(f.second,bankLetter(i));
  }
  return <section class="command-plot" aria-label="Turn plan">
    <div class="plan-head"><strong>{ship.fit.name} → {target.fit.name}</strong><span>{burn}</span>
      {mount&&<label>Bank <select aria-label="Inspect firing bank" value={mountIndex} onChange={e=>chooseBank(+e.currentTarget.value)}>
        {ship.fit.mounts.map((m,i)=><option value={i}>{bankLetter(i)} · {weapons[m.type].label}</option>)}</select></label>}</div>
    {mount&&scheduled&&fire.trigger==='time'?<label class="plan-ruler"><span>{scope} <b>+{fire.second} s</b></span>
      <input aria-label={scope+' firing second'} disabled={locked} type="range" min="1" max="16" step="1" value={fire.second} onInput={e=>moveShot(+e.currentTarget.value)}/><small>16 s</small></label>:
      <div class="plan-condition">{!mount?'Unarmed vessel':!scheduled?'Bank '+bankLetter(mountIndex)+' is outside the selected firing bank':fire.trigger==='hold'?'Holding fire':fire.trigger==='last'?'Fire at last opportunity inside the envelope':'Fire on entering '+(fire.range/1000).toFixed(1)+' km'}</div>}
    <p class="plan-forecast"><b>+{second} s</b> · {(range/1000).toFixed(2)} km if {target.fit.name} coasts{mount&&<> · Sector {facing+1} · <strong>{envelope}</strong></>}</p>
    <details class="plot-detail"><summary>Inspect timeline and charge</summary>
      <p>{allocationReadback(banks,order.guns)}</p>
      <label class="plot-ruler"><span>Preview second</span><input aria-label="Preview second" type="range" min="0" max="16" step=".25" value={second} onInput={e=>setSecond(+e.currentTarget.value)}/><output>+{second} s</output></label>
      <div class="time-marks">{Array.from(marks).sort(([a],[b])=>a-b).map(([t,labels])=><button onClick={()=>setSecond(t)} aria-pressed={t===second}>{t} s · {labels.join(' / ')}</button>)}</div>
      <dl><dt>Closest approach</dt><dd>{(forecast.closest/1000).toFixed(2)} km at {forecast.at} s</dd>
      <dt>Relative speed</dt><dd>{Math.hypot(pose.vx-contact.vx,pose.vy-contact.vy).toFixed(1)} m/s</dd>
      <dt>Offset from coast</dt><dd>{distance(pose,coast[index]).toFixed(1)} m</dd><dt>Predicted heading</dt><dd>{Math.round(pose.a*180/Math.PI)}°</dd>
      <dt>Power allocation</dt><dd>{order.drive} maneuver · {order.guns} weapons · {order.shield} shields</dd>
      {mount&&<><dt>Bank {bankLetter(mountIndex)}</dt><dd>{banks[mountIndex].chargePercent}% now · {banks[mountIndex].projectedPercent}% after allocation · {(weapons[mount.type].range/1000).toFixed(1)} km max</dd></>}</dl>
    </details>
  </section>;
}
