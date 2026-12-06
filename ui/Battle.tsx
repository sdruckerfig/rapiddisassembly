import {plotCourse} from '../game/course.ts';
import {crewDamageReports} from '../game/damage-report.ts';
import {CrewDebrief} from './CrewDebrief.tsx';
import {StationLegend} from './OfficerPortrait.tsx';
import {useEffect,useRef,useState} from 'preact/hooks';
import {clamp,enemy,mission,weapons} from '../game/catalog.ts';
import type {Side} from '../game/catalog.ts';
import {active,direction,distance,power,fundedPower,shieldLimit,scorecard} from '../game/state.ts';
import type {FireOrder,Order,Orders,Replay,Ship,State,Trigger,Special} from '../game/state.ts';
import {frameAt,sector} from '../game/combat.ts';
import {BridgeConsole} from './BridgeConsole.tsx';
import {TacticalSystems} from './TacticalSystems.tsx';
import {combatMusic,cue} from './audio.ts';
import {CommandPlot} from './CommandPlot.tsx';
import {Field,Meter,Sheet,Viewport} from './shared.tsx';
import type {RoomView,Request} from '../net/protocol.ts';
import {readSetting,sound} from './session.ts';
const deg=(a:number)=>Math.round(a*180/Math.PI);
const triggerNames:Record<Trigger,string>={time:'Timed fire',range:'On entering range',last:'Last instant',hold:'Hold fire'};
export interface BattleProps {state:State;side:Side;orders:Orders;update:(id:string,o:Order)=>void;replaceOrders:(o:Orders)=>void;commit:()=>void;busy:boolean;replay:Replay|null;playing:boolean;enterReplay:()=>void;exitReplay:()=>void;
  training?:boolean;soundOn:boolean;reduced:boolean;room?:RoomView;send?:(m:Request)=>void;leave:()=>void;rematch:()=>void;surrender:()=>void;refit:(ship:Ship)=>void;past?:(n:number)=>void;error:string;}
export function Battle(p:BattleProps){
  const {state:s,side,orders,room}=p,allies=active(s,side),opponents=active(s,enemy(side));
  const [id,select]=useState(''),[sheet,show]=useState(''),[zoom,setZoom]=useState(1),[chat,say]=useState('');
  const [pane,setPane]=useState('Fleet view');
  const [fleetView,setFleetView]=useState(true);
  const [cinema,cam]=useState(false),[t,seek]=useState(0),[run,setRun]=useState(true),[speed,rate]=useState(1),[copy,note]=useState('');
  const [eventIndex,focusEvent]=useState<number|null>(null);
  const [inspect,setInspect]=useState(0),[bank,selectBank]=useState(0);
  const announcedReports=useRef(new Set<string>());
  const [finishedTurn,setFinishedTurn]=useState('');
  const [readChat,markChat]=useState(0);
  const [prior,setPrior]=useState('1'),[now,clock]=useState(Date.now());const time=useRef(0),lastSfx=useRef(-1),lastAudioFrame=useRef(-1);
  const replay=p.playing?p.replay:null,selectable=replay||s.result?s.ships.filter(h=>h.original===side||h.side===side):allies;
  const ship=selectable.find(h=>h.id===id)??selectable[0]??s.ships.find(h=>h.side===side)??s.ships[0];
  const order=orders[ship.id],target=s.ships.find(h=>h.id===order?.target)??opponents[0];
  const locked=!!room?.locked[side],waiting=!!room&&!room.occupied,disabled=p.busy||locked||waiting||!!s.result||!!replay;
  const patch=(values:Partial<Order>)=>{const next={...order,...values};
    if(values.heading!==undefined&&!values.waypoint)delete next.waypoint;
    if(next.battery?.to==='focus'&&next.battery.from===next.focus)delete next.battery;
    let excess=next.guns+next.drive+next.shield-fundedPower(ship,next);
    for(const k of ['shield','drive','guns'] as const){if(excess<=0)break;const reduction=Math.min(next[k],excess);next[k]-=reduction;excess-=reduction;}
    if(next.next&&next.next.start<next.start+next.duration){const start=next.start+next.duration;next.next={...next.next,start,duration:Math.min(16-start,next.next.duration)};}p.update(ship.id,next);};
  const bankIndex=clamp(bank,0,Math.max(0,ship.fit.mounts.length-1));
  const mountOrders=order?.banks?.[bankIndex]??order;
  const bankTarget=s.ships.find(h=>h.id===mountOrders?.target)??target;
  const bankPatch=(v:Partial<FireOrder>)=>patch({banks:{...order.banks,[bankIndex]:{target:mountOrders.target,trigger:mountOrders.trigger,range:mountOrders.range,second:mountOrders.second,...v}}});
  const slide=(v:number)=>{setFinishedTurn(v>=16&&replay?replay.checksum:'');focusEvent(null);time.current=v;seek(v);lastSfx.current=v===0?-1:replay?.events.findLastIndex(e=>e.t<=v)??-1;lastAudioFrame.current=v===0?-1:replay?.frames.findLastIndex(f=>f.t<=v)??-1;};
  useEffect(()=>{if(replay){setPane('Fleet view');slide(0);lastSfx.current=-1;setRun(true);cam(!p.reduced);}},[replay?.turn,p.playing]);
  useEffect(()=>{combatMusic(!!replay&&run);return()=>combatMusic(false);},[!!replay,run]);
  useEffect(()=>{if(!replay||!run)return;let last=performance.now(),lastReport=0,raf=0;
    const next=(stamp:number)=>{const v=Math.min(16,time.current+Math.min(100,Math.max(0,stamp-last))/1000*speed);last=stamp;time.current=v;
      if(stamp-lastReport>=80||v===16){seek(v);lastReport=stamp;}
      const frameIndex=replay.frames.findLastIndex(frame=>frame.t<=v);
      for(let i=lastAudioFrame.current+1;i<=frameIndex;i++){
        const previous=replay.frames[i-1];
        if(replay.frames[i].ships.some(h=>h.burn&&!previous?.ships.find(last=>last.id===h.id)?.burn)){cue('engine',p.soundOn);break;}
      }
      lastAudioFrame.current=frameIndex;
      const end=replay.events.findLastIndex(e=>e.t<=v);
      const caught=replay.events.slice(Math.max(0,lastSfx.current+1),end+1);
      if(caught.some(e=>e.kind==='launch'))cue('launch',p.soundOn);
      const shots=caught.filter(e=>e.mount!==undefined&&(e.kind==='hit'||e.kind==='miss'&&e.text.includes('tracking lost')));
      if(shots.some(e=>e.weapon==='railgun'))cue('railgun',p.soundOn);
      if(shots.some(e=>e.weapon!=='railgun'))cue('beam',p.soundOn);
      if(caught.some(e=>e.kind==='hit'&&!e.text.includes('absorbed 0 ')))cue('shield',p.soundOn);
      if(caught.some(e=>e.kind==='hit'&&!e.text.endsWith('hull −0')))cue('hit',p.soundOn);
      if(caught.some(e=>e.kind==='destroy'))cue('destroy',p.soundOn);
      if(end>=0)lastSfx.current=end;
      if(v<16)raf=requestAnimationFrame(next);else {setRun(false);setFinishedTurn(replay.checksum);}};raf=requestAnimationFrame(next);return()=>cancelAnimationFrame(raf);
  },[replay?.turn,run,speed,p.playing,p.soundOn]);
  useEffect(()=>{if(!room?.deadline)return;const tick=setInterval(()=>clock(Date.now()),1000);return()=>clearInterval(tick);},[room?.deadline]);
  const setPower=(field:'drive'|'guns'|'shield',value:number)=>{
    const a={drive:order.drive,guns:order.guns,shield:order.shield};a[field]=value;let overflow=a.drive+a.guns+a.shield-fundedPower(ship,order);
    for(const k of (['shield','drive','guns'] as const).filter(v=>v!==field)){if(overflow<=0)break;const take=Math.min(a[k],overflow);a[k]-=take;overflow-=take;}patch(a);
  };
  const fr=replay?frameAt(replay,t):undefined,own=fr?.ships.find(h=>h.id===ship.id)??ship,other=fr?.ships.find(h=>h.id===target?.id)??target;
  const selectedEvent=eventIndex===null?undefined:replay?.events[eventIndex];
  const source=fr?.ships.find(h=>h.id===selectedEvent?.from),victim=fr?.ships.find(h=>h.id===selectedEvent?.to);
  const relative=other?Math.hypot((own.vx??ship.vx)-(other.vx??target?.vx??0),(own.vy??ship.vy)-(other.vy??target?.vy??0)):undefined,result=s.result;
  const unread=room?.chat.filter(c=>c.side!==side&&c.at>readChat).length??0;
  useEffect(()=>{if(sheet==='room'&&room?.chat.length)markChat(room.chat.at(-1)!.at);},[sheet,room?.chat.length]);
  useEffect(()=>{if(result&&!replay)cue('finish',p.soundOn);},[result,!!replay]);
  const panelTitle=replay?'Turn replay':result?'After-action report':'Command orders';
  return <main class="workpage battle" data-pane={pane}><div class="page-title"><div><small class="eyebrow">{mission(s.id).sector} / {room?'Online match':'Local command'}</small><h1>{mission(s.id).name}</h1></div><div class="inline">{room&&<button onClick={()=>show('room')}>Room {room.room}{unread>0&&<small class="chat-count">{unread}</small>}</button>}<button onClick={()=>show('brief')}>Briefing</button><button onClick={p.leave}>Operations ↗</button></div></div>
    {p.training&&<aside class="exercise" aria-label="Flight exercise"><strong>Flight school · Coast and turn</strong>
      {p.replay?(()=>{const first=p.replay.frames[0].ships.find(h=>h.id==='K1')!,last=p.replay.frames.at(-1)!.ships.find(h=>h.id==='K1')!;
        const angle=Math.abs(Math.atan2(Math.sin(last.a-first.a),Math.cos(last.a-first.a))*180/Math.PI),dv=Math.hypot(last.vx-first.vx,last.vy-first.vy);
        return <p>{angle>=20&&dv<.1?'Maneuver complete.':'Try another pass.'} The bow turned {angle.toFixed(0)}° and velocity changed by {dv.toFixed(2)} m/s. Inspect a firing event, then refit the cruiser or repeat the turn in a rematch.</p>;
      })():<p>Set heading to 60°, leave the burn duration at zero, and allocate at least three power units to maneuver. Commit to see the bow rotate while the ship keeps drifting.</p>}</aside>}
    {p.error&&<p class="notice" role="status">{p.error}</p>}
    <div class="pane-switch" aria-label="Battle view">{['Fleet view','Instruments','Command'].map(x=><button aria-pressed={pane===x} onClick={()=>setPane(x)}>{x}</button>)}</div>
    <div class="battle-grid"><section class="visual-card"><div class="visual-head"><span class="live-dot"/>{replay?'Resolved flight':fleetView?'Fleet camera':'Tactical plot'}<span class="right mono">{replay?'T + '+t.toFixed(1)+' s':'T + 00.0 s'} / 16.0</span></div>
      <div class="battle-view"><Viewport data={{state:s,mode:replay?(cinema?'cinema':'plot'):fleetView?'bridge':'plot',frame:fr,time:t,readReplayTime:()=>time.current,plotTime:inspect,plotMount:bankIndex,event:selectedEvent,replay:replay??undefined,ship,order,side,reduced:p.reduced,zoom,quality:'high'}}/>
        <div class="view-tools"><button aria-label="Zoom out" onClick={()=>setZoom(Math.max(.5,zoom-.2))}>−</button><button aria-label="Reset zoom" onClick={()=>setZoom(1)}>{zoom.toFixed(1)}×</button><button aria-label="Zoom in" onClick={()=>setZoom(Math.min(2.4,zoom+.2))}>+</button>{!replay&&<button onClick={()=>setFleetView(!fleetView)}>{fleetView?'Tactical plot':'Fleet camera'}</button>}{replay&&<button onClick={()=>cam(!cinema)}>{cinema?'Overhead plot':'Cinematic camera'}</button>}</div>
        {waiting&&<div class="plot-toast"><strong>Waiting for a commander</strong><span>Invite code <b>{room!.room}</b></span><button onClick={()=>show('room')}>Open invitation ↗</button></div>}
      </div><div class="instrument-scroll" role="region" aria-label="Ship instruments" tabIndex={0}>{(replay||result)&&selectable.length>1&&<Field name="Inspect ship"><select value={ship.id} onChange={e=>select(e.currentTarget.value)}>{selectable.map(h=><option value={h.id}>{h.fit.name} · {h.id}</option>)}</select></Field>}<TacticalSystems key={ship.id} ship={ship} relativeSpeed={relative} targetName={target?.fit.name} orders={replay||result?undefined:order} pose={fr?.ships.find(h=>h.id===ship.id)} events={(p.replay?.events??[]).filter(e=>!replay||e.t<=t)} inReplay={!!replay} visible={!room||ship.side===side} selected={bankIndex} onMount={i=>{
        selectBank(i);
        if(!replay&&!result)setInspect(orders[ship.id]?.banks?.[i]?.second??orders[ship.id]?.second??0);
      }}/>{!replay&&!result&&order&&bankTarget&&<CommandPlot state={s} ship={ship} target={bankTarget} mountIndex={bankIndex} order={order} second={inspect} setSecond={n=>{setFleetView(false);setPane('Fleet view');setInspect(n);}}/>}</div></section>
    <section class="panel command"><div key={replay?'replay':result?'result':'orders'} class={replay?'replay-panel':'command-scroll'}>{!replay&&!result&&<BridgeConsole key={s.turn+'-'+side} state={s} side={side} ship={ship} orders={orders} disabled={disabled} soundOn={p.soundOn} replay={p.replay} apply={(o,id)=>{p.replaceOrders(o);select(id);}} commit={p.commit}/>}
      <div class="command-heading"><div><small class="eyebrow">{side?'Commander two':'Commander one'} / Turn {replay?.turn??(result?s.turn-1:s.turn)}</small><h2>{panelTitle}</h2></div>{replay&&<div class="replay-actions"><button onClick={()=>{focusEvent(null);if(t>=16)slide(0);else if(run)seek(time.current);setRun(!run||t>=16);}}>{run?'Pause':t>=16?'Restart':'Play'}</button><button onClick={()=>rate(speed===4?1:speed*2)}>{speed}× speed</button></div>}</div>
      {replay?<><label class="field replay-timeline"><span>Replay timeline <span class="replay-time">{t.toFixed(1)} s</span></span><input aria-label="Replay timeline" type="range" min={0} max={16} step=".25" value={t} onInput={e=>{setRun(false);slide(+e.currentTarget.value);}}/></label>
      <div class="replay-report" role="region" aria-label="Replay report" tabIndex={0}>
        {finishedTurn===replay.checksum&&<CrewDebrief key={side+'-'+replay.turn+'-'+replay.checksum} reports={crewDamageReports(replay,side,s.ships)} soundOn={p.soundOn&&readSetting('bridgeReadback',true)} autoPlayed={announcedReports.current} reportId={side+'-'+replay.turn+'-'+replay.checksum}/>}
        <div class="events"><small class="eyebrow">Event log</small>{!replay.events.length?<p>Both fleets coasted through this interval.</p>:replay.events.map((e,i)=><button class={eventIndex===i?'event-selected':e.t<=t?'passed':''} aria-pressed={eventIndex===i} key={i} onClick={()=>{setRun(false);slide(e.t);focusEvent(i);const involved=selectable.find(h=>h.id===e.to)??selectable.find(h=>h.id===e.from);if(involved)select(involved.id);if(e.mount!==undefined&&involved?.id===e.from)selectBank(e.mount);}}><time>{e.t.toFixed(2)} s</time><span>{e.from} → {e.to}<strong>{e.text}</strong></span></button>)}</div>
      {selectedEvent&&source&&victim&&<div class="event-analysis" aria-live="polite"><strong>{selectedEvent.from} → {selectedEvent.to} · {selectedEvent.t.toFixed(2)} s</strong><p>{selectedEvent.text}{selectedEvent.text.includes('tracking lost')?' · The bank discharged and the shot missed.':''}</p>{source.id!==victim.id&&<small>Range {(distance(source,victim)/1000).toFixed(2)} km · attacker sector {sector(source.a,direction(source,victim))+1}{selectedEvent.arc!==undefined?' · impacted sector '+(selectedEvent.arc+1):''}</small>}</div>}
      </div></>:
      result?<><h3>{result.winner===null?'Draw':result.winner===side?'Victory':'Defeat'}</h3><p>{result.reason}</p><div class="scores"><div>Kestrel <strong>{result.score[0]}</strong></div><div>Sable <strong>{result.score[1]}</strong></div></div>
      {scorecard(s).map(r=><div class="unit-row"><span>{r.name} · {r.id}<small>{r.detail} · {r.side?'Sable':'Kestrel'}</small></span><strong>{r.value.toFixed(1)} pts</strong></div>)}
      {p.past&&s.turn>1&&<button onClick={()=>show('history')}>Flight recorder</button>}
      <div class="inline wrap">{p.replay&&<button onClick={p.enterReplay}>Last replay</button>}{ship.original===side&&!ship.station&&!(s.id==='commerce'&&side===1)&&<button onClick={()=>p.refit(ship)}>Refit ship</button>}<button class="primary" onClick={p.rematch}>{room?(room.rematch?.[side]?'Cancel rematch request':'Request rematch'):'Rematch'} ↗</button></div>{room&&<small role="status">{room.rematch?.[side]?'Waiting for the other commander.':room.rematch?.[enemy(side)]?'Opponent is ready for a rematch.':'Both commanders must accept a rematch.'}</small>}</>:
      <><div class="field-pair"><Field name="Command ship"><select value={ship.id} onChange={e=>select(e.currentTarget.value)}>{allies.map(h=><option value={h.id}>{h.fit.name} · {h.id}</option>)}</select></Field><Field name="Track contact"><select value={order?.target} disabled={disabled} onChange={e=>patch({target:e.currentTarget.value})}>{opponents.map(h=><option value={h.id}>{h.fit.name} · {h.id}</option>)}</select></Field></div>
      {order&&<>
        <fieldset class="order-card flight-orders" disabled={disabled}>
          <StationLegend title="Flight" station="navigator"/>
          <div class="field-pair">
            <Field name={'Desired heading · '+deg(order.heading)+'°'}><input type="range" min={-180} max={180} value={deg(order.heading)} onInput={e=>patch({heading:(+e.currentTarget.value)*Math.PI/180})}/></Field>
            <Field name={'Throttle · '+Math.round(order.throttle*100)+'%'}><input type="range" min="0" max="100" value={order.throttle*100} onInput={e=>patch({throttle:+e.currentTarget.value/100})}/></Field>
          </div>
          <div class="quick"><button type="button" onClick={()=>show('course')}>{order.waypoint?'Course · '+order.waypoint.x+' × '+order.waypoint.y+' m':'Set X/Y course'}</button><button onClick={()=>target&&patch({heading:direction(ship,target)})}>Face contact</button><button onClick={()=>target&&patch({heading:Math.atan2(target.vy-ship.vy,target.vx-ship.vx)})}>Retrograde to contact</button></div>
          <div class="field-pair"><Field name="Ignition (s)"><input type="number" min="0" max="16" step=".25" value={order.start} onChange={e=>{const start=clamp(Math.round(+e.currentTarget.value*4)/4,0,16);patch({start,duration:Math.min(16-start,order.duration)});}}/></Field><Field name="Burn duration (s)"><input type="number" min="0" max={16-order.start} step=".25" value={order.duration} onChange={e=>patch({duration:clamp(Math.round(+e.currentTarget.value*4)/4,0,16-order.start)})}/></Field></div>
          <button type="button" class="order-detail" onClick={()=>show('maneuver')}>Follow-up maneuver{order.next?' · +'+order.next.start+' s':''} ↗</button>
          <div class="readout"><span>Working maneuver drive</span><strong>{Math.round(ship.driveHealth*100)}% · {ship.warp} warp units</strong></div>
        </fieldset>
        <div class="order-pair">
          <fieldset class="order-card power-orders" disabled={disabled}>
            <StationLegend title="Power" station="power"/>
            {(['drive','guns','shield'] as const).map((k,i)=><Field name={['Maneuver','Weapons','Shield & defenses'][i]+' · '+order[k]+' PU'}><input type="range" min="0" max={fundedPower(ship,order)} value={order[k]} onInput={e=>setPower(k,+e.currentTarget.value)}/></Field>)}
        <Field name="Reinforce shield sector"><select value={order.focus} onChange={e=>patch({focus:+e.currentTarget.value})}>{ship.shield.map((v,i)=><option value={i}>Sector {i+1} · {Math.round(v)} / {shieldLimit(ship,i)}</option>)}</select></Field><Meter label="Allocated reactor output" value={order.drive+order.guns+order.shield} max={fundedPower(ship,order)}/>
          </fieldset>
          <fieldset class="order-card weapons-orders" disabled={disabled}>
            <StationLegend title="Weapons" station="weapons"/>
            <Field name="Firing bank"><select value={order.mount} onChange={e=>patch({mount:+e.currentTarget.value})}><option value={-1}>All mounted weapons</option>{ship.fit.mounts.map((m,i)=><option value={i}>{String.fromCharCode(65+i)} · {weapons[m.type].label} · {ship.charges[i]} stored</option>)}</select></Field>
        <div class="field-pair"><Field name="Fire control"><select value={order.trigger} onChange={e=>patch({trigger:e.currentTarget.value as Trigger})}>{Object.entries(triggerNames).map(([k,label])=><option value={k}>{label}</option>)}</select></Field>
        {order.trigger==='range'?<Field name="Range (m)"><input type="number" min="1" max="50000" value={order.range} onChange={e=>patch({range:clamp(+e.currentTarget.value,1,50000)})}/></Field>:
        <Field name="Fire at (s)"><input disabled={order.trigger!=='time'} type="number" min="1" max="16" value={order.second} onChange={e=>patch({second:clamp(Math.round(+e.currentTarget.value),1,16)})}/></Field>}</div>
        
        <Field name="Auxiliary order"><select value={order.special} onChange={e=>patch({special:e.currentTarget.value as Special})}><option value="none">Stand by</option>{ship.ammo>0&&<option value="seekers">Launch seeker ({ship.ammo})</option>}{(ship.heavy??0)>0&&<option value="heavy">Launch heavy seeker ({ship.heavy})</option>}{ship.fighters>0&&<option value="fighters">Launch drone fighters ({ship.fighters})</option>}{ship.fit.units.transporter>0&&<option value="board">Board target ({ship.marines} marines)</option>}{ship.fit.units.tractor>0&&<option value="tractor">Tractor escort</option>}{ship.fit.units.warp>0&&<option value="withdraw">Withdraw (turn 11+)</option>}</select></Field>
            {ship.fit.mounts.length>0&&<button type="button" class="order-detail" onClick={()=>show('mount')}>Mount {String.fromCharCode(65+bankIndex)} orders ↗</button>}
          </fieldset>
        </div>
      </>}

      {room?.locked[enemy(side)]&&!locked&&<small class="hint">Opponent’s orders are sealed.</small>}
      {locked&&room?.deadline&&<p class="hint">Opponent window · {Math.max(0,Math.ceil((room.deadline-now)/60000))} min {now>=room.deadline&&<button onClick={()=>p.send?.({type:'claim'})}>Claim result</button>}</p>}
      <div class="under-actions">{p.replay&&<button class="text-button" onClick={p.enterReplay}>Review last turn</button>}{p.past&&s.turn>2&&<button class="text-button" onClick={()=>show('history')}>Flight recorder</button>}</div></>}
    </div>{replay&&<button class="primary wide" onClick={p.exitReplay}>{result?'View result':'Return to orders'} ↗</button>}{!replay&&!result&&<button class="primary wide" disabled={disabled||!order} onClick={p.commit}>{p.busy?'Resolving…':waiting?'Waiting for opponent':locked?'Orders sealed':'Commit fleet orders'} <ArrowMark/></button>}</section></div>
    {sheet==='course'&&order&&!replay&&!result&&<Sheet title="Set X/Y course" close={()=>show('')}>
      <p>Plot a waypoint in meters from the sector origin. {ship.fit.name} is at X {Math.round(ship.x)}, Y {Math.round(ship.y)}.</p>
      <form onSubmit={e=>{
        e.preventDefault();if(disabled)return;
        const data=new FormData(e.currentTarget);
        patch(plotCourse(ship,Number(data.get('x')),Number(data.get('y'))));show('');
      }}>
        <fieldset disabled={disabled} class="controls"><div class="field-pair">
          <Field name="X (m)"><input type="number" name="x" step="any" min={Number.MIN_SAFE_INTEGER} max={Number.MAX_SAFE_INTEGER} required defaultValue={order.waypoint?.x}/></Field>
          <Field name="Y (m)"><input type="number" name="y" step="any" min={Number.MIN_SAFE_INTEGER} max={Number.MAX_SAFE_INTEGER} required defaultValue={order.waypoint?.y}/></Field>
        </div><button class="primary" type="submit">Set course</button></fieldset>
      </form>
    </Sheet>}
    {sheet==='maneuver'&&order&&!replay&&!result&&<Sheet title="Follow-up maneuver" close={()=>show('')}>
      <fieldset class="controls" disabled={disabled} aria-label="Second maneuver">
        <label class="check"><input type="checkbox" checked={!!order.next} onChange={e=>patch({next:e.currentTarget.checked?{heading:order.heading,start:Math.max(8,order.start+order.duration),duration:0,throttle:1}:undefined})}/> Schedule second maneuver</label>
        {order.next&&<><Field name={'New heading · '+deg(order.next.heading)+'°'}><input type="range" min="-180" max="180" value={deg(order.next.heading)} onInput={e=>patch({next:{...order.next!,heading:+e.currentTarget.value*Math.PI/180}})}/></Field>
        <div class="field-pair"><Field name="Change at (s)"><input type="number" min={order.start+order.duration} max="16" step=".25" value={order.next.start} onChange={e=>{const start=clamp(Math.round(+e.currentTarget.value*4)/4,order.start+order.duration,16);patch({next:{...order.next!,start,duration:Math.min(order.next!.duration,16-start)}});}}/></Field><Field name="Second burn (s)"><input type="number" min="0" max={16-order.next.start} step=".25" value={order.next.duration} onChange={e=>patch({next:{...order.next!,duration:clamp(Math.round(+e.currentTarget.value*4)/4,0,16-order.next!.start)}})}/></Field></div></>}
      </fieldset>
    </Sheet>}
    {sheet==='mount'&&order&&ship.fit.mounts.length>0&&!replay&&!result&&<Sheet title="Individual mount orders" close={()=>show('')}>
      <fieldset class="controls" disabled={disabled} aria-label="Mount override">
        <Field name="Override mount"><select value={bankIndex} onChange={e=>selectBank(+e.currentTarget.value)}>{ship.fit.mounts.map((m,i)=><option value={i}>{String.fromCharCode(65+i)} · {weapons[m.type].label}</option>)}</select></Field>
        <div class="field-pair"><Field name="Bank target"><select value={mountOrders.target} onChange={e=>bankPatch({target:e.currentTarget.value})}>{opponents.map(h=><option value={h.id}>{h.fit.name}</option>)}</select></Field><Field name="Bank trigger"><select value={mountOrders.trigger} onChange={e=>bankPatch({trigger:e.currentTarget.value as Trigger})}>{Object.entries(triggerNames).map(([k,label])=><option value={k}>{label}</option>)}</select></Field></div>
        {mountOrders.trigger==='time'&&<Field name="Bank firing second"><input type="number" min="1" max="16" value={mountOrders.second} onChange={e=>bankPatch({second:clamp(Math.round(+e.currentTarget.value),1,16)})}/></Field>}
        {mountOrders.trigger==='range'&&<Field name="Bank range (m)"><input type="number" min="1" max="50000" value={mountOrders.range} onChange={e=>bankPatch({range:clamp(+e.currentTarget.value,1,50000)})}/></Field>}
        {order.banks?.[bankIndex]&&<button onClick={()=>{const banks={...order.banks};delete banks[bankIndex];patch({banks});}}>Use fleet fire order</button>}
      </fieldset>
    </Sheet>}
    {sheet==='brief'&&<Sheet title="Mission briefing" close={()=>show('')}><h3>{mission(s.id).name}</h3><p>{mission(s.id).objective}</p><p>{mission(s.id).limit?'Mission limit · '+mission(s.id).limit+' turns.':'Withdrawal opens on turn eleven.'} Each turn resolves sixteen seconds of simultaneous orders.</p><div class="unit-row"><span>Engagement field</span><strong>{s.field?'Planetary gravity':'Deep-space inertial'}</strong></div>{!room&&!s.result&&<button onClick={()=>show('concede')}>Concede engagement</button>} <button class="wide" onClick={()=>show('')}>Return to command</button></Sheet>}
    {sheet==='room'&&room&&<Sheet title="Private match" close={()=>show('')}><div class="roomcode">{room.room}</div><p>{room.occupied?'Two seats assigned.':'Send this code or invitation link to the other commander.'} {room.online[enemy(side)]?'Opponent connected.':'Opponent offline.'}</p><button onClick={async()=>{const url=new URL(location.href);url.search='?join='+room.room;try{await navigator.clipboard.writeText(url.href);note('Invitation copied.');}catch{note(url.href);}}}>Copy invitation link</button><p class="hint" role="status">{copy}</p><div class="chatlog">{room.chat.map(c=><p><b>{c.side===side?'You':'Opponent'}</b> {c.body}</p>)}</div><form class="inline" onSubmit={e=>{e.preventDefault();if(chat.trim()){p.send?.({type:'chat',body:chat});say('');}}}><input aria-label="Room message" maxLength={320} value={chat} onInput={e=>say(e.currentTarget.value)} placeholder="Message opponent"/><button>Send</button></form>{!s.result&&room.occupied&&<button class="text-button" onClick={()=>show('concede')}>Concede match</button>}</Sheet>}
    {sheet==='concede'&&<Sheet title="Concede this match?" close={()=>show(room?'room':'brief')}><p>Your opponent will win this engagement.</p><button onClick={()=>show(room?'room':'brief')}>Keep playing</button> <button onClick={()=>{p.surrender();show('');}}>Concede</button></Sheet>}
    {sheet==='history'&&<Sheet title="Flight recorder" close={()=>show('')}><Field name="Recorded turn"><input type="number" min="1" max={s.turn-1} value={prior} onInput={e=>setPrior(e.currentTarget.value)}/></Field><button onClick={()=>{p.past?.(clamp(Math.round(+prior),1,s.turn-1));show('');}}>Open replay</button></Sheet>}
  </main>;
}
function ArrowMark(){return <span aria-hidden="true">↗</span>;}
