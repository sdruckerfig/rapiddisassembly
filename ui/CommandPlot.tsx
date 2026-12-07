import {useMemo} from 'preact/hooks';
import {coastTrack,driveFor,encounterForecast,sector} from '../game/combat.ts';
import {distance,direction} from '../game/state.ts';
import {weapons} from '../game/catalog.ts';
import type {Order,Ship,State} from '../game/state.ts';

interface Props {state:State;ship:Ship;target:Ship;order:Order;mountIndex:number;second:number;setSecond:(n:number)=>void}
export function CommandPlot({state,ship,target,order,mountIndex,second,setSecond}:Props){
  const forecast=useMemo(()=>encounterForecast(state,ship,target,order),[state,ship,order,target]);
  const coast=useMemo(()=>coastTrack(state,ship,1),[state,ship]);
  const index=Math.round(second*4),pose=forecast.own[index],contact=forecast.contact[index];
  const range=distance(pose,contact),facing=sector(pose.a,direction(pose,contact));
  const mount=ship.fit.mounts[mountIndex];
  const mountMask=mount?.type==='plasma'?255:mount?.mask??0;
  const marks=[{time:0,label:'Turn start'}];
  const powered=ship.fuel>0&&driveFor(ship,order).thrust>0;
  if(powered&&order.throttle>0&&order.duration>0){
    marks.push({time:order.start,label:'Ignition'},{time:order.start+order.duration,label:'Cutoff'});
  }
  if(order.next){
    marks.push({time:order.next.start,label:'Second maneuver'});
    if(powered&&order.next.throttle>0&&order.next.duration>0){
      marks.push({time:order.next.start+order.next.duration,label:'Second cutoff'});
    }
  }
  for(const [i] of ship.fit.mounts.entries()){
    if(order.mount>=0&&order.mount!==i)continue;
    const fire=order.banks?.[i]??order;
    if(fire.trigger==='time')marks.push({time:fire.second,label:'Fire '+String.fromCharCode(65+i)});
  }
  const grouped=new Map<number,string[]>();
  for(const m of marks)grouped.set(m.time,[...(grouped.get(m.time)??[]),m.label]);
  const drift=distance(pose,coast[index]);
  return <div class="command-plot">
    <label class="plot-ruler"><span>Inspect orders</span><input aria-label="Preview second" type="range" min="0" max="16" step=".25" value={second} onInput={e=>setSecond(+e.currentTarget.value)}/><output>+{second} s</output></label>
    <div class="time-marks">{Array.from(grouped).sort(([a],[b])=>a-b).map(([t,labels])=><button onClick={()=>setSecond(t)} aria-pressed={Math.abs(t-second)<.01}><span class="mono">{t} s</span> · {labels.join(' / ')}</button>)}</div>
    <details class="plot-detail"><summary>Contact forecast · <span class="mono">{(range/1000).toFixed(2)} km</span></summary>
      <p>{target.fit.name} ({target.id}) observed at turn {state.turn}, 0 s. The amber dashed track assumes coasting in the local gravity field.</p>
      <dl><dt>Closest approach</dt><dd class="mono">{(forecast.closest/1000).toFixed(2)} km at {forecast.at} s</dd>
      <dt>Relative speed</dt><dd class="mono">{Math.hypot(pose.vx-contact.vx,pose.vy-contact.vy).toFixed(1)} m/s</dd>
      <dt>Offset from unpowered coast</dt><dd class="mono">{drift.toFixed(1)} m</dd>
      <dt>Predicted heading</dt><dd class="mono">{Math.round(pose.a*180/Math.PI)}°</dd>
      <dt>Reactor allocation</dt><dd>{order.drive} maneuver · {order.guns} weapons · {order.shield} shields</dd>
      {mount&&<><dt>Mount {String.fromCharCode(65+mountIndex)}</dt><dd>{weapons[mount.type].label} · {(weapons[mount.type].range/1000).toFixed(1)} km max</dd><dt>Contact in sector {facing+1}</dt><dd>{!(mountMask&(1<<facing))?'Outside arc':range>weapons[mount.type].range?'Beyond range':'Inside firing envelope'}</dd></>}</dl>
    </details>
  </div>;
}
