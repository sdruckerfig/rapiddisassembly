import {TurnPractice} from './TurnPractice.tsx';
import type {OfficerAdvice} from '../game/after-action.ts';
import type {PracticeSource} from '../game/practice.ts';
import {turningPoint} from '../game/turning-point.ts';
import {allocationReadback,bankReadiness,burnSummary,cargoOutcome,defaultPlan,liveObjective} from '../game/turn-plan.ts';
import {officerReview} from '../game/after-action.ts';
import {defensiveFacing,describeMoment,replayHighlights} from '../game/duel-coach.ts';
import {plotCourse} from '../game/course.ts';
import {crewDamageReports} from '../game/damage-report.ts';
import {CrewDebrief} from './CrewDebrief.tsx';
import {OfficerPortrait,StationLegend} from './OfficerPortrait.tsx';
import {useEffect,useMemo,useRef,useState} from 'preact/hooks';
import {bankChargePercent,clamp,enemy,mission,weapons} from '../game/catalog.ts';
import type {Side} from '../game/catalog.ts';
import {active,defaultOrder,direction,distance,power,fundedPower,reportedResult,shieldLimit,scorecard} from '../game/state.ts';
import type {FireOrder,Order,Orders,Replay,Ship,State,Trigger,Special} from '../game/state.ts';
import {armedCharges,encounterForecast,firingEnvelope,frameAt,sector} from '../game/combat.ts';
import {TURN,wrap} from '../game/flight.ts';
import {breakupDuration,breakupLead,formatTurnSecond,replayEndTime,replayEventSubject} from './director.ts';
import {BridgeConsole} from './BridgeConsole.tsx';
import type {BridgeJournal} from './BridgeConsole.tsx';
import {ShipBridge} from './ShipBridge.tsx';
import {RadioTransmission} from './RadioTransmission.tsx';
import type {ComponentChildren} from 'preact';
import type {LoggedHail} from '../game/captain.ts';
import {recordedHail} from '../game/captain.ts';
import {TacticalSystems} from './TacticalSystems.tsx';
import {cue} from './audio.ts';
import {CommandPlot,CoursePreview} from './CommandPlot.tsx';
import {Field,Meter,Sheet,Viewport} from './shared.tsx';
import type {RoomView,Request} from '../net/protocol.ts';
import type {DuelBenchmark} from './session.ts';
import {readSetting,sound} from './session.ts';
const deg=(a:number)=>Math.round(a*180/Math.PI);
const triggerNames:Record<Trigger,string>={time:'Timed fire',range:'On entering range',last:'Last instant',hold:'Hold fire'};
export interface BattleProps {practiceTurn?:(n:number)=>Promise<PracticeSource>;exerciseAdvice?:OfficerAdvice;state:State;side:Side;orders:Orders;update:(id:string,o:Order)=>void;replaceOrders:(o:Orders)=>void;commit:()=>void;busy:boolean;replay:Replay|null;playing:boolean;enterReplay:()=>void;exitReplay:()=>void;
  planning?:boolean;sealed?:boolean;lastHail?:LoggedHail;captainControls?:ComponentChildren;
  previousDuel?:DuelBenchmark;resumeDraft?:boolean;guided?:'exercise'|'captain';soloDuel?:boolean;training?:boolean;privateRival?:boolean;soundOn:boolean;reduced:boolean;room?:RoomView;send?:(m:Request)=>void;leave:()=>void;rematch:()=>void;onAbout:()=>void;surrender:()=>void;refit:(ship:Ship)=>void;loadTurn?:(n:number)=>Promise<Replay|undefined>;past?:(n:number)=>void;error:string;}
export function Battle(p:BattleProps){
  const {state:s,side,orders,room}=p,allies=active(s,side),opponents=active(s,enemy(side));
  const [id,select]=useState(p.exerciseAdvice?.shipId??''),[sheet,show]=useState(''),[zoom,setZoom]=useState(1),[chat,say]=useState('');
  const opening=p.guided&&s.turn===1;
  const [pane,setPane]=useState(s.result?'Command':'Fleet view');
  const [fullControls,setFullControls]=useState(!!p.resumeDraft);
  const [preview,setPreview]=useState<'attack'|'shield'|'cross'|null>(null);
  const [highlights,setHighlights]=useState(false);
  const [fleetView,setFleetView]=useState(false);
  const [bridgeMode,setBridgeMode]=useState(false);
  const journals=useRef(new Map<string,BridgeJournal>());
  const [cinema,cam]=useState(false),[t,seek]=useState(0),[run,setRun]=useState(true),[speed,rate]=useState(1),[copy,note]=useState('');
  const [eventIndex,focusEvent]=useState<number|null>(null);
  const [inspect,setInspect]=useState(()=>{const initial=orders[id]??Object.values(orders)[0];return initial?.banks?.[0]?.second??initial?.second??0;}),[bank,selectBank]=useState(0);
  const announcedReports=useRef(new Set<string>());
  const [finishedTurn,setFinishedTurn]=useState('');
  const [readChat,markChat]=useState(0);
  const [prior,setPrior]=useState('1'),[now,clock]=useState(Date.now());const time=useRef(0),lastSfx=useRef(-1),lastAudioFrame=useRef(-1);
  const replayFrame=useRef(0);
  const [recording,setRecording]=useState<Replay[]|null>(null),[loadError,setLoadError]=useState(''),[attempt,retry]=useState(0);
  const [review,setReview]=useState<number|null>(null);
  const [practice,setPractice]=useState<OfficerAdvice|null>(null);
  const reviewJump=useRef<number|null>(null);
  const [singleReview,setSingleReview]=useState(false);
  const [inspected,inspectShip]=useState(''),[inspectionBank,setInspectionBank]=useState(0);
  useEffect(()=>{
    if(!s.result||!p.loadTurn)return;
    let current=true;
    const load=p.loadTurn;
    setLoadError('');setRecording(null);
    (async()=>{
      const turns:Replay[]=[];
      for(let turn=1;turn<s.turn&&current;turn++){
        const entry=await load(turn);
        if(!entry||entry.turn!==turn)throw Error('Turn '+turn+' is missing from the flight recorder.');
        turns.push(entry);
      }
      if(current)setRecording(turns);
    })().catch(err=>{if(current)setLoadError(err instanceof Error?err.message:String(err));});
    return ()=>{current=false;};
  },[!!s.result,s.turn,attempt]);
  const replay=review!==null?recording?.[review]??null:p.playing?p.replay:null;
  const losses=useMemo(()=>replay?.events.filter(event=>event.kind==='destroy')??[],[replay]);
  const replayEnd=replayEndTime(losses,p.reduced);
  const selectable=replay||s.result?s.ships.filter(h=>h.original===side||h.side===side):allies;
  const officers=useMemo(()=>recording?.length?officerReview(recording,side,s.ships):[],[recording,side,s.ships]);
  const turnAdvice=useMemo(()=>review!==null&&replay?officerReview([replay],side,s.ships):[],[review,replay,side,s.ships]);
  const reviewVoices=useRef(new Set<string>());
  const ship=selectable.find(h=>h.id===id)??selectable[0]??s.ships.find(h=>h.side===side)??s.ships[0];
  const order=orders[ship.id],target=s.ships.find(h=>h.id===order?.target)??opponents[0];
  const locked=!!room?.locked[side],waiting=!!room&&!room.occupied,disabled=p.busy||p.sealed||locked||waiting||!!s.result||!!replay;
  const patch=(values:Partial<Order>)=>{setPreview(null);const next={...order,...values};
    if(values.heading!==undefined&&!values.waypoint)delete next.waypoint;
    if(next.battery?.to==='focus'&&next.battery.from===next.focus)delete next.battery;
    let excess=next.guns+next.drive+next.shield-fundedPower(ship,next);
    for(const k of ['shield','drive','guns'] as const){if(excess<=0)break;const reduction=Math.min(next[k],excess);next[k]-=reduction;excess-=reduction;}
    if(next.next&&next.next.start<next.start+next.duration){const start=next.start+next.duration;next.next={...next.next,start,duration:Math.min(16-start,next.next.duration)};}p.update(ship.id,next);};
  const guidedOrders=opening&&!fullControls&&!p.playing&&!s.result;
  const facing=target&&p.soloDuel?defensiveFacing(ship,target):null;
  const beats=useMemo(()=>replay?turningPoint(replay):[],[replay]);
  const moments=useMemo(()=>highlights&&beats.length?beats.map(b=>b.index):replay?replayHighlights(replay.events,ship.id):[],[highlights,beats,replay,ship.id]);
  const liveIndex=eventIndex!==null?eventIndex:moments.findLast(i=>replay!.events[i].t<=t);
  const liveMoment=liveIndex===undefined?undefined:replay?.events[liveIndex];
  const beat=highlights?beats.find(b=>b.index===liveIndex):undefined;
  const caption=liveMoment&&t-liveMoment.t<=(beat?.label==='Killing blow'?breakupDuration:2)?(beat?beat.label+' · ':'')+describeMoment(liveMoment,s.ships):'';
  const exitReplay=()=>{setReview(null);p.exitReplay();setPane('Command');setPreview(null);};
  function reviewTurn(index:number){
    if(!recording?.[index]){exitReplay();return;}
    reviewVoices.current.clear();
    setFinishedTurn('');setReview(index);
  }
  function watchAdvice(advice:OfficerAdvice){
    setBridgeMode(false);
    const index=recording?.findIndex(r=>r.turn===advice.turn)??-1;
    if(index<0)return;
    const second=advice.second??0;
    setSingleReview(true);setHighlights(false);setPane('Fleet view');
    if(advice.shipId)inspectShip(advice.shipId);
    if(review===index){pauseReplay();slide(second);}
    else {reviewJump.current=second;reviewTurn(index);}
  }
  const speechEnabled=p.soundOn&&readSetting('bridgeReadback',true);
  const atReviewBreak=!singleReview&&review!==null&&!!replay&&finishedTurn===replay.checksum;
  useEffect(()=>{
    if(practice||!atReviewBreak||speechEnabled||review===null)return;
    const timer=setTimeout(()=>reviewTurn(review+1),6000);
    return ()=>clearTimeout(timer);
  },[atReviewBreak,speechEnabled,review,practice]);
  function draftManeuver(choice:'attack'|'shield'|'cross'){
    if(!target||!order||choice==='shield'&&!facing)return;
    const baseline=opening?defaultOrder(s,ship):order;
    const values=choice==='shield'&&facing
      ? {heading:facing.heading,focus:facing.index}
      : choice==='cross'?{heading:wrap(direction(ship,target)+Math.PI/2),start:0,duration:4,throttle:.75}
      : {heading:direction(ship,target),trigger:'time' as const,mount:-1,second:9};
    patch({...baseline,...values,next:undefined});
    setPreview(choice);setInspect(9);setFleetView(false);setPane('Fleet view');
  }
  const bankIndex=clamp(bank,0,Math.max(0,ship.fit.mounts.length-1));
  const mountOrders=order?.banks?.[bankIndex]??order;
  const bankTarget=s.ships.find(h=>h.id===mountOrders?.target)??target;
  const forecast=useMemo(()=>order&&bankTarget&&!replay&&!s.result?encounterForecast(s,ship,bankTarget,order):undefined,[s,ship,order,bankTarget,!!replay]);
  const shotTime=mountOrders?.trigger==='time'?mountOrders.second:inspect;
  const atShot=forecast?.own[Math.round(shotTime*4)],atContact=forecast?.contact[Math.round(shotTime*4)];
  const shotRange=atShot&&atContact?distance(atShot,atContact):undefined;
  const shotEnvelope=ship.fit.mounts[bankIndex]&&atShot&&atContact&&shotRange!==undefined
    ?firingEnvelope(ship.fit.mounts[bankIndex],sector(atShot.a,direction(atShot,atContact)),shotRange):undefined;
  const bankPatch=(v:Partial<FireOrder>)=>patch({banks:{...order.banks,[bankIndex]:{target:mountOrders.target,trigger:mountOrders.trigger,range:mountOrders.range,second:mountOrders.second,...v}}});
  function commandShip(id:string){
    select(id);inspectShip(id);selectBank(0);setPreview(null);setInspect(orders[id]?.banks?.[0]?.second??orders[id]?.second??0);
  }
  function aimBank(i:number){
    selectBank(i);const fire=order?.banks?.[i]??order;
    setInspect(fire?.trigger==='last'?16:fire?.second??0);
  }
  function showWindow(){
    setBridgeMode(false);setFleetView(false);setPane('Fleet view');inspectShip(ship.id);
    aimBank(order?.mount>=0?order.mount:bankIndex);
    requestAnimationFrame(()=>document.querySelector<HTMLElement>('.command-plot input:not(:disabled),.command-plot summary')?.focus());
  }
  const slide=(v:number)=>{setFinishedTurn(v>=replayEnd&&replay?replay.checksum:'');focusEvent(null);time.current=v;seek(v);lastSfx.current=v===0?-1:replay?.events.findLastIndex(e=>e.t<=v)??-1;lastAudioFrame.current=v===0?-1:replay?.frames.findLastIndex(f=>f.t<=v)??-1;};
  const pauseReplay=()=>{cancelAnimationFrame(replayFrame.current);setRun(false);};
  const toggleReplay=()=>{
    focusEvent(null);
    if(t>=replayEnd){slide(0);setRun(true);}
    else if(run){pauseReplay();seek(time.current);}
    else setRun(true);
  };
  useEffect(()=>{if(replay){if(review===null||review===0)setPane('Fleet view');const jump=reviewJump.current;reviewJump.current=null;
    const firstBeat=highlights&&p.reduced?beats[0]:undefined;
    if(firstBeat&&jump===null)inspectEvent(firstBeat.index);
    else {slide(jump??0);setRun(jump===null);}
    setPreview(null);cam(!p.reduced);}},[replay?.turn,p.playing,review]);
  useEffect(()=>{if(!replay||!run)return;let last=performance.now(),lastReport=0;
    const next=(stamp:number)=>{let v=Math.min(replayEnd,time.current+Math.min(100,Math.max(0,stamp-last))/1000*speed);last=stamp;
      if(highlights&&(p.reduced||!losses.some(loss=>v>=loss.t&&v<loss.t+breakupDuration))){
        const upcoming=moments.find(i=>replay.events[i].t>v);
        const previous=moments.findLast(i=>replay.events[i].t<=v);
        if(v>(previous===undefined?0:replay.events[previous].t)+1.6){
          v=Math.max(v,upcoming===undefined?replayEnd:replay.events[upcoming].t-breakupLead);
        }
      }
      time.current=v;
      if(stamp-lastReport>=80||v===replayEnd){seek(v);lastReport=stamp;}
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
      if(v<replayEnd)replayFrame.current=requestAnimationFrame(next);else {setRun(false);setFinishedTurn(replay.checksum);}};
    replayFrame.current=requestAnimationFrame(next);return()=>cancelAnimationFrame(replayFrame.current);
  },[replay,run,speed,p.playing,p.soundOn,p.reduced,highlights,moments,losses,replayEnd]);
  useEffect(()=>{if(!room?.deadline)return;const tick=setInterval(()=>clock(Date.now()),1000);return()=>clearInterval(tick);},[room?.deadline]);
  const setPower=(field:'drive'|'guns'|'shield',value:number)=>{
    const a={drive:order.drive,guns:order.guns,shield:order.shield};a[field]=value;let overflow=a.drive+a.guns+a.shield-fundedPower(ship,order);
    for(const k of (['shield','drive','guns'] as const).filter(v=>v!==field)){if(overflow<=0)break;const take=Math.min(a[k],overflow);a[k]-=take;overflow-=take;}patch(a);
  };
  const fr=replay?frameAt(replay,t):undefined;
  const selectedEvent=eventIndex===null?undefined:replay?.events[eventIndex];
  const source=fr?.ships.find(h=>h.id===selectedEvent?.from),victim=fr?.ships.find(h=>h.id===selectedEvent?.to);
  const result=useMemo(()=>reportedResult(s),[s]);
  const manifest=cargoOutcome(s);
  const finalManifest=manifest&&replay?.turn===s.turn-1&&finishedTurn===replay?.checksum?manifest:undefined;
  const beatTarget=highlights&&replay&&run&&beat&&liveMoment?.kind==='hit'?liveMoment.to:undefined;
  const viewShip=s.ships.find(h=>h.id===(beatTarget??inspected))??ship;
  const scoreMargin=result?Math.abs(result.score[0]-result.score[1]):0;
  const scoreDigits=scoreMargin?clamp(Math.ceil(-Math.log10(scoreMargin)),1,15):1;
  const draftCharges=order&&!replay&&!result?armedCharges(ship,order):[];
  const viewSecond=replay?Math.min(t,TURN):fleetView||result?0:inspect;
  const pose=fr?.ships.find(h=>h.id===viewShip.id),viewSide=pose?.side??viewShip.side;
  const contact=viewShip.id===ship.id&&target&&target.id!==viewShip.id?target:s.ships.find(h=>(fr?.ships.find(v=>v.id===h.id)?.side??h.side)!==viewSide);
  const contactPose=fr?.ships.find(h=>h.id===contact?.id)??contact;
  const relative=contactPose?Math.hypot((pose?.vx??viewShip.vx)-(contactPose.vx??0),(pose?.vy??viewShip.vy)-(contactPose.vy??0)):undefined;
  function browseShip(step:number){
    const index=s.ships.indexOf(viewShip);
    inspectShip(s.ships[(index+step+s.ships.length)%s.ships.length].id);
    setInspectionBank(0);
  }
  function inspectEvent(index:number){
    const event=replay?.events[index];
    if(!event)return;
    pauseReplay();
    slide(event.t);
    focusEvent(index);
    const subject=replayEventSubject(event);
    inspectShip(subject);
    if(selectable.some(h=>h.id===subject)){
      select(subject);
      if(subject===event.from&&event.mount!==undefined)selectBank(event.mount);
    }else{
      setInspectionBank(subject===event.from?event.mount??0:0);
    }
  }
  const unread=room?.chat.filter(c=>c.side!==side&&c.at>readChat).length??0;
  useEffect(()=>{if(sheet==='room'&&room?.chat.length)markChat(room.chat.at(-1)!.at);},[sheet,room?.chat.length]);
  useEffect(()=>{if(result&&!replay)cue('finish',p.soundOn);},[result,!!replay]);
  const lastImpact=p.soloDuel&&result?p.replay?.events.findLast(e=>e.kind==='hit'&&s.ships.some(h=>h.id===e.to&&h.status==='wreck')):undefined;
  const reportedMoment=replay&&finishedTurn===replay.checksum?(losses.find(e=>e.to===ship.id)??losses.at(-1)??replay.events.find(e=>e.to===ship.id&&e.kind==='hit'&&e.arc!==undefined&&!e.text.includes('absorbed 0 '))):undefined;
  const markedHit=selectedEvent??(caption?liveMoment:reportedMoment);
  const markedSector=preview==='shield'&&viewShip.id===ship.id?order?.focus:markedHit?.to===viewShip.id?markedHit.arc:undefined;
  const hullPercent=Math.ceil(100*ship.hp/ship.maxHp);
  const challengeMet=result?.winner===side&&p.previousDuel&&(p.previousDuel.warp<ship.fit.units.warp
    ? ship.warp===ship.fit.units.warp : hullPercent>p.previousDuel.hull||hullPercent===100);
  const panelTitle=review!==null?'Engagement replay':replay?'Turn replay':result?'After-action report':'Command orders';
  const heardRadio=useRef(new Set<string>());
  const radio=recordedHail(replay);
  const onBridge=bridgeMode&&(!result||!!replay);
  function toggleBridge(){
    if(onBridge){setFleetView(false);setPane('Fleet view');if(replay)cam(false);}
    setBridgeMode(!onBridge);
  }
  const commitLabel=p.exerciseAdvice?(p.busy?'Resolving…':'Compare practice turn'):p.planning?'Rival captain is planning…':p.busy?'Resolving…':p.sealed?'Resolve sealed orders':waiting?'Waiting for opponent':locked?'Orders sealed':'Commit fleet orders';
  const renderBeats=(place:string)=>(highlights&&beats.length>0&&<nav class={'replay-beats '+place} aria-label="Turning point">{beats.map(b=><button key={b.index} aria-pressed={b.index===(eventIndex??liveIndex)} onClick={()=>inspectEvent(b.index)}><time>+{replay!.events[b.index].t} s</time> {b.label}</button>)}</nav>);
  if(practice&&p.practiceTurn)return <TurnPractice key={practice.turn} advice={practice} load={p.practiceTurn} side={side}
    reduced={p.reduced} soundOn={p.soundOn} privateRival={!!room} close={()=>setPractice(null)}/>;
  return <main class={'workpage battle'+(onBridge?' on-bridge':'')} data-pane={pane} data-reduced={p.reduced}><div class="page-title"><div><small class="eyebrow">{onBridge?mission(s.id).name:mission(s.id).sector} / {p.exerciseAdvice?'Practice · Turn '+s.turn:room?'Online match':'Local command'}</small><h1>{onBridge?'Captain’s bridge':mission(s.id).name}</h1></div><div class="inline">{room&&<button onClick={()=>show('room')}>Room {room.room}{unread>0&&<small class="chat-count">{unread}</small>}</button>}{!p.exerciseAdvice&&(!result||replay)&&<button class="bridge-switch" aria-pressed={onBridge} onClick={toggleBridge}>{onBridge?'Tactical view':'Enter bridge'}</button>}{!p.exerciseAdvice&&<button onClick={()=>show('brief')}>Briefing</button>}<button onClick={p.leave}>{p.exerciseAdvice?'Return to after-action report':'Operations ↗'}</button></div></div>
    {!onBridge&&p.training&&<aside class="exercise" aria-label="Flight exercise"><strong>Flight school · Coast and turn</strong>
      {p.replay?(()=>{const first=p.replay.frames[0].ships.find(h=>h.id==='K1')!,last=p.replay.frames.at(-1)!.ships.find(h=>h.id==='K1')!;
        const angle=Math.abs(Math.atan2(Math.sin(last.a-first.a),Math.cos(last.a-first.a))*180/Math.PI),dv=Math.hypot(last.vx-first.vx,last.vy-first.vy);
        return <p>{angle>=20&&dv<.1?'Maneuver complete.':'Try another pass.'} The bow turned {angle.toFixed(0)}° and velocity changed by {dv.toFixed(2)} m/s. Inspect a firing event, then refit the cruiser or repeat the turn in a rematch.</p>;
      })():<p>Set heading to 60°, leave the burn duration at zero, and allocate at least three power units to maneuver. Commit to see the bow rotate while the ship keeps drifting.</p>}</aside>}
    {p.exerciseAdvice&&<p class="practice-advice">{p.exerciseAdvice.text} <small>The rival repeats its recorded orders.</small></p>}
    {p.error&&<p class="notice" role="status">{p.error}</p>}
    {onBridge?<ShipBridge key={side} state={s} side={side} aboard={s.ships.find(h=>h.id===id)??ship} board={commandShip} showWindow={showWindow} orders={orders} apply={p.replaceOrders}
      locked={!!disabled} canCommit={!p.busy&&!locked&&!waiting&&!!order} commitLabel={commitLabel} commit={p.commit}
      replay={replay} lastReplay={p.replay} lastHail={p.lastHail} frame={fr} time={t} end={replayEnd} clock={()=>time.current}
      soundOn={p.soundOn} readAloud={speechEnabled} reduced={p.reduced} journals={journals.current} heard={heardRadio.current}
      running={run} speed={speed} play={toggleReplay} changeSpeed={()=>rate(speed===4?1:speed*2)} seek={v=>{pauseReplay();slide(v);}}
      next={atReviewBreak&&review!==null?()=>reviewTurn(review+1):exitReplay}
      nextLabel={atReviewBreak&&review!==null?(review+1===recording?.length?'Finish review':'Play next turn'):result?'After-action report':'Issue turn '+s.turn+' orders'}
      lastTurn={p.enterReplay} caption={finalManifest||caption||(reportedMoment?describeMoment(reportedMoment,s.ships):'')}
      debrief={atReviewBreak&&review!==null?<CrewDebrief key={'deck-'+review} title="Officer recommendations" practice={p.practiceTurn?setPractice:undefined} watch={watchAdvice} reports={turnAdvice} soundOn={speechEnabled} autoPlayed={reviewVoices.current} reportId={'review-'+review} onFinished={()=>reviewTurn(review+1)}/>:undefined}/>:<>
    <div class="pane-switch" aria-label="Battle view">{['Fleet view','Instruments','Command'].map(x=><button aria-pressed={pane===x} onClick={()=>setPane(x)}>{x}</button>)}</div>
    <div class="battle-grid"><section class="visual-card"><div class="visual-head"><span class="live-dot"/>{replay?'Resolved flight':fleetView?'Fleet camera':'Tactical plot'}{!replay&&!result&&<span class="live-objective">{liveObjective(s,side)}</span>}<span class="right mono">T + {formatTurnSecond(viewSecond)} s / {TURN.toFixed(1)}</span></div>
      <div class="battle-view"><Viewport data={{state:s,mode:replay?(cinema?'cinema':'plot'):fleetView?'bridge':'plot',frame:fr,time:t,readReplayTime:()=>time.current,plotTime:inspect,plotForecast:forecast,plotMount:bankIndex,shieldPreview:preview==='shield'?order?.focus:undefined,event:selectedEvent??(beat&&liveMoment?.kind==='hit'?liveMoment:undefined),replay:replay??undefined,losses,ship,order,side,reduced:p.reduced,zoom,quality:'high'}}/>
        <div class="view-tools"><button aria-label="Zoom out" onClick={()=>setZoom(Math.max(.5,zoom-.2))}>−</button><button class="mono" aria-label="Reset zoom" onClick={()=>setZoom(1)}>{zoom.toFixed(1)}×</button><button aria-label="Zoom in" onClick={()=>setZoom(Math.min(2.4,zoom+.2))}>+</button>{!replay&&<button onClick={()=>setFleetView(!fleetView)}>{fleetView?'Tactical plot':'Fleet camera'}</button>}{replay&&<button onClick={()=>cam(!cinema)}>{cinema?'Overhead plot':'Cinematic camera'}</button>}</div>
        {renderBeats('plot-beats')}
        {finalManifest?<div class="cargo-arrival" role="status"><small class="eyebrow">Final cargo manifest</small><strong>{finalManifest}</strong></div>
          :replay&&(caption||reportedMoment)&&<p class="battle-caption">{caption||(reportedMoment&&describeMoment(reportedMoment,s.ships))}</p>}
        {!replay&&preview&&target&&<p class="battle-caption" role="status">{preview==='cross'?'Crossing maneuver · four-second burn at 75% throttle':preview==='shield'?'Turning sector '+(order.focus+1)+' toward '+target.fit.name:'Bow on '+target.fit.name+' · fire at 9 s'}</p>}
        {waiting&&<div class="plot-toast"><strong>Waiting for a commander</strong><span>Invite code <b class="mono">{room!.room}</b></span><button onClick={()=>show('room')}>Open invitation ↗</button></div>}
        {atReviewBreak&&review!==null&&<div class="plot-toast review-break"><strong>Turn {replay?.turn} debrief</strong><button onClick={()=>setPane('Command')}>Officer recommendations</button><button onClick={()=>reviewTurn(review+1)}>{review+1===recording?.length?'Finish review':'Play next turn'} ↗</button></div>}
      </div>{replay&&t>=replayEnd&&!atReviewBreak&&<div class="mobile-turn"><button onClick={()=>setPane('Command')}>Crew report</button><button class="primary wide" onClick={exitReplay}>{result?'After-action report':'Issue turn '+s.turn+' orders'} ↗</button></div>}
      {!replay&&preview&&<div class="mobile-turn"><button class="wide" onClick={()=>setPane('Command')}>Review orders ↗</button></div>}
      {!replay&&!result&&order&&bankTarget&&forecast&&<CommandPlot forecast={forecast} state={s} ship={ship} target={bankTarget} mountIndex={bankIndex} order={order} second={inspect} locked={!!disabled}
        chooseBank={aimBank} setSecond={n=>{setFleetView(false);setInspect(n);}}
        moveShot={n=>{if(disabled)return;if(order.banks?.[bankIndex])bankPatch({second:n});else patch({second:n});setFullControls(true);setFleetView(false);setInspect(n);}}/>}
      <div class="instrument-scroll" role="region" aria-label="Ship instruments" tabIndex={0}>{!replay&&!result&&<div class="inspection-route"><span>Inspecting <b>{viewShip.fit.name}</b> · Orders to <b>{ship.fit.name}</b></span>
        {viewShip.id!==ship.id&&allies.some(h=>h.id===viewShip.id)&&<button onClick={()=>{commandShip(viewShip.id);setPane('Command');}}>Command {viewShip.fit.name}</button>}</div>}<TacticalSystems key={viewShip.id}
        navigation={s.ships.length>1&&<div class="ship-cycle" role="group" aria-label="Inspect fleet ships"><button aria-label="Previous ship" onClick={()=>browseShip(-1)}>‹</button><span>{s.ships.indexOf(viewShip)+1} / {s.ships.length}</span><button aria-label="Next ship" onClick={()=>browseShip(1)}>›</button></div>}
        markedSector={markedSector} ship={viewShip} relativeSpeed={relative} targetName={contact?.fit.name} orders={replay||result?undefined:orders[viewShip.id]} pose={pose} events={((replay??p.replay)?.events??[]).filter(e=>!replay||e.t<=t)} inReplay={!!replay} visible={!(room||p.privateRival)||(viewSide===side&&viewShip.side===side)} selected={viewShip.id===ship.id?bankIndex:inspectionBank} onMount={i=>{
        if(viewShip.id!==ship.id){setInspectionBank(i);return;}
        selectBank(i);
        if(!replay&&!result)setInspect(orders[ship.id]?.banks?.[i]?.second??orders[ship.id]?.second??0);
      }}/></div></section>
    <section class="panel command"><div key={replay?'replay':result?'result':'orders'} class={replay?'replay-panel':'command-scroll'}>{!replay&&!result&&!guidedOrders&&<BridgeConsole key={s.turn+'-'+side} state={s} side={side} ship={ship} orders={orders} disabled={disabled} soundOn={p.soundOn} replay={p.replay} lastHail={p.lastHail} apply={(o,id)=>{setPreview(null);p.replaceOrders(o);select(id);inspectShip('');}} commit={p.commit}/>}
      <div class="command-heading"><div><small class="eyebrow">{side?'Commander two':'Commander one'} / Turn {replay?.turn??(result?s.turn-1:s.turn)}</small><h2>{panelTitle}</h2></div>{replay&&<div class="replay-actions"><button onClick={toggleReplay}>{run?'Pause':t>=replayEnd?'Restart':'Play'}</button><button onClick={()=>rate(speed===4?1:speed*2)}>{speed}× speed</button><button aria-pressed={highlights} onClick={()=>{setHighlights(!highlights);if(!highlights&&p.reduced&&beats.length){inspectEvent(beats[0].index);}else if(t>=replayEnd){slide(0);setRun(true);}}}>Highlights</button></div>}</div>
      {replay?<>{review!==null&&recording&&<label class="field">Engagement turn<select value={review} onChange={e=>reviewTurn(+e.currentTarget.value)}>{recording.map((r,i)=><option value={i}>Turn {r.turn} of {recording.length}</option>)}</select></label>}<label class="field replay-timeline"><span>Replay timeline <span class="replay-time">{formatTurnSecond(t)} s</span></span><input aria-label="Replay timeline" type="range" min={0} max={replayEnd} step=".25" value={t} onInput={e=>{pauseReplay();slide(+e.currentTarget.value);}}/></label>
      {renderBeats('report-beats')}
      <div class="replay-report" role="region" aria-label="Replay report" tabIndex={0}>
        {radio&&replay&&<RadioTransmission key={replay.turn} radio={radio} sender={s.ships.find(h=>h.id===radio.from)?.fit.name??radio.from} turn={replay.turn}
          soundOn={speechEnabled} lost={!!fr?.ships.some(h=>h.id===radio.from&&h.status==='wreck')} playing={run} autoReceive={run&&t<5} debriefing={finishedTurn===replay.checksum} heard={heardRadio.current}/>}
        {replay.captain&&<p class="captain-credit">{replay.captain.source==='chrome'?'Chrome AI captain':'Local reserve planner'} · {replay.captain.skill} · {replay.captain.effort} effort</p>}
        {reportedMoment&&p.soloDuel&&<p class="turn-outcome">{describeMoment(reportedMoment,s.ships)}</p>}
        {atReviewBreak&&review!==null&&<><CrewDebrief key={'review-'+review} title="Officer recommendations" practice={p.practiceTurn?setPractice:undefined} watch={watchAdvice} reports={turnAdvice}
          soundOn={speechEnabled} autoPlayed={reviewVoices.current} reportId={'review-'+review} onFinished={()=>reviewTurn(review+1)}/>
          <button onClick={()=>reviewTurn(review+1)}>{review+1===(recording?.length??0)?'Finish review':'Play next turn'} ↗</button></>}
        {review===null&&finishedTurn===replay.checksum&&<CrewDebrief key={side+'-'+replay.turn+'-'+replay.checksum} reports={crewDamageReports(replay,side,s.ships)} soundOn={p.soundOn&&readSetting('bridgeReadback',true)} autoPlayed={announcedReports.current} reportId={side+'-'+replay.turn+'-'+replay.checksum}/>}
        {finishedTurn===replay.checksum&&facing&&order&&!result&&replay.turn===s.turn-1&&<button class="defensive-preview" onClick={()=>{exitReplay();draftManeuver('shield');}}>Preview a defensive turn ↗</button>}
        <div class="events"><small class="eyebrow">Event log</small>{!replay.events.some(e=>e.t<=t)?<p>{t<16?'Watching for contact…':'Both fleets coasted through this interval.'}</p>:replay.events.filter(e=>e.t<=t).map((e,i)=><button class={eventIndex===i?'event-selected':e.t<=t?'passed':''} aria-pressed={eventIndex===i} key={i} onClick={()=>inspectEvent(i)}><time>{e.t.toFixed(2)} s</time><span><span class="mono">{e.from} → {e.to}</span><strong>{e.text}</strong></span></button>)}</div>
      {selectedEvent&&source&&victim&&<div class="event-analysis" aria-live="polite"><strong class="mono">{selectedEvent.from} → {selectedEvent.to} · {selectedEvent.t.toFixed(2)} s</strong><p>{selectedEvent.text}{selectedEvent.text.includes('tracking lost')?' · The bank discharged and the shot missed.':''}</p>{source.id!==victim.id&&<small>Range {(distance(source,victim)/1000).toFixed(2)} km · attacker sector {sector(source.a,direction(source,victim))+1}{selectedEvent.arc!==undefined?' · impacted sector '+(selectedEvent.arc+1):''}</small>}</div>}
      </div></>:
      result?<><h3>{result.winner===null?'Draw':result.winner===side?'Victory':'Defeat'}</h3><p>{manifest??(lastImpact?describeMoment(lastImpact,s.ships):result.reason)}</p>
      {p.soloDuel&&<div class="turn-outcome"><strong>{ship.fit.name} finished with {hullPercent}% hull and {ship.warp} of {ship.fit.units.warp} warp drives.</strong>
        {p.previousDuel&&<p>{challengeMet?'Challenge met':'Challenge missed'} · Previous run · {p.previousDuel.hull}% hull · {p.previousDuel.warp} working warp drives</p>}
        <p>{ship.warp<ship.fit.units.warp?'Rematch challenge · Win with every warp drive intact.':hullPercent<100?'Rematch challenge · Win with more than '+hullPercent+'% hull.':'Rematch challenge · Win with your hull intact.'}</p></div>}<div class="scores"><div>Kestrel <strong>{result.score[0].toFixed(scoreDigits)}</strong></div><div>Sable <strong>{result.score[1].toFixed(scoreDigits)}</strong></div></div>
      {scorecard(s).map(r=><div class="unit-row"><span>{r.name} · <span class="mono">{r.id}</span><small>{r.detail} · {r.side?'Sable':'Kestrel'}</small></span><strong class="mono">{r.value.toFixed(scoreDigits)} pts</strong></div>)}
      {p.loadTurn&&<section class="engagement-report" aria-label="Engagement review">
        {loadError?<><p role="alert">{loadError}</p><button onClick={()=>retry(attempt+1)}>Retry flight recorder</button></>:
          recording===null?<p role="status">Reading the flight recorder…</p>:recording.length===0?<p>The engagement ended before the first turn resolved.</p>:
          <><button class="primary" onClick={()=>{setSingleReview(false);setHighlights(false);reviewTurn(0);}}>Replay entire engagement · {recording.length} {recording.length===1?'turn':'turns'} ↗</button>
            {recording.some(r=>r.events.some(e=>e.kind==='hit'||e.kind==='destroy'))&&<button onClick={()=>{
              const lastLoss=recording.findLastIndex(r=>r.events.some(e=>e.kind==='destroy'));
              const index=lastLoss>=0?lastLoss:recording.findLastIndex(r=>r.events.some(e=>e.kind==='hit'));
              setSingleReview(true);setHighlights(true);reviewTurn(index);setPane('Fleet view');
            }}>Watch the turning point ↗</button>}
            {recording.some(r=>r.captain?.radio)&&<details class="radio-log"><summary>Rival radio log</summary>{recording.map((r,i)=>{
              const message=recordedHail(r);
              return message&&<div key={r.turn}><button class="text-button" onClick={()=>reviewTurn(i)}>Turn {r.turn} · {message.from} ↗</button><p>{message.text}</p></div>;
            })}</details>}
            <CrewDebrief title="Officer recommendations" practice={p.practiceTurn?setPractice:undefined} watch={watchAdvice} reports={officers} soundOn={speechEnabled} readAutomatically={false} autoPlayed={announcedReports.current} reportId="after-action"/></>}
      </section>}
      {p.past&&s.turn>1&&<button onClick={()=>show('history')}>Flight recorder</button>}
      <button class="text-button" aria-haspopup="dialog" onClick={p.onAbout}>About</button>
      <div class="inline wrap">{p.replay&&<button onClick={p.enterReplay}>Last replay</button>}{ship.original===side&&!ship.station&&!(s.id==='commerce'&&side===1)&&<button onClick={()=>p.refit(ship)}>Refit ship</button>}<button class="primary" onClick={p.rematch}>{room?(room.rematch?.[side]?'Cancel rematch request':'Request rematch'):'Rematch'} ↗</button></div>{room&&<small role="status">{room.rematch?.[side]?'Waiting for the other commander.':room.rematch?.[enemy(side)]?'Opponent is ready for a rematch.':'Both commanders must accept a rematch.'}</small>}</>:
      guidedOrders&&target&&order?<section class="opening-orders" aria-label="Opening maneuver"><OfficerPortrait station="navigator"/><h3>Opening orders for {ship.fit.name}</h3>
        <p>{facing?'A stronger shield can face the contact. Choose a firing pass or a defensive turn.':'Choose a firing pass or a four-second burn across the contact’s course.'} You can edit either plan.</p>
        <button disabled={disabled} aria-pressed={preview==='attack'} onClick={()=>draftManeuver('attack')}>Face {target.fit.name} and fire</button>
        {facing&&<button disabled={disabled} aria-pressed={preview==='shield'} onClick={()=>draftManeuver('shield')}>Turn sector {facing.index+1} toward {target.fit.name}</button>}{!facing&&<button disabled={disabled} aria-pressed={preview==='cross'} onClick={()=>draftManeuver('cross')}>Preview crossing burn · 4 s</button>}
        <button class="text-button" onClick={()=>{setFullControls(true);}}>Full controls ↗</button></section>:
      <>{allies.length>1&&<div class="fleet-drafts" aria-label="Fleet order recipients">{allies.map(h=>{
        const draft=orders[h.id];if(!draft)return null;
        return <button key={h.id} aria-pressed={ship.id===h.id} onClick={()=>commandShip(h.id)}><strong>{h.fit.name} → {s.ships.find(c=>c.id===draft.target)?.fit.name}</strong>
          <small>{burnSummary(h,draft)} · {defaultPlan(s,h,draft)?'Default orders':'Edited orders'}</small></button>;})}</div>}
        <div class="field-pair"><Field name="Command ship"><select value={ship.id} onChange={e=>{commandShip(e.currentTarget.value);}}>{allies.map(h=><option value={h.id}>{h.fit.name} · {h.id}</option>)}</select></Field><Field name="Track contact"><select value={order?.target} disabled={disabled} onChange={e=>patch({target:e.currentTarget.value})}>{opponents.map(h=><option value={h.id}>{h.fit.name} · {h.id}</option>)}</select></Field></div>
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
            <StationLegend title="Weapons" station="weapons"/><p class="bank-readback">{allocationReadback(bankReadiness(ship,order),order.guns)}</p><button type="button" class="order-detail" onClick={showWindow}>Show firing window ↗</button>
            <Field name="Firing bank"><select value={order.mount} onChange={e=>patch({mount:+e.currentTarget.value})}><option value={-1}>All mounted weapons</option>{ship.fit.mounts.map((m,i)=><option value={i}>{String.fromCharCode(65+i)} · {weapons[m.type].label} · {bankChargePercent(m.type,draftCharges[i])}% charged</option>)}</select></Field>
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
    </div>{!replay&&!result&&order&&target&&<div class="commit-plan">
        <div><strong>{ship.fit.name} → {target.fit.name}</strong><span>{burnSummary(ship,order)} · {order.trigger==='time'?'Salvo +'+order.second+' s':triggerNames[order.trigger]}{Object.keys(order.banks??{}).length?' · Bank overrides':''}</span></div>
        {bankTarget&&shotRange!==undefined&&shotEnvelope&&<small>Bank {String.fromCharCode(65+bankIndex)} · {shotEnvelope} at +{shotTime} s · {(shotRange/1000).toFixed(2)} km if {bankTarget.fit.name} coasts</small>}
        <small>Ready after allocation · {bankReadiness(ship,order).filter(b=>b.projectedPercent===100).map(b=>b.bank).join(', ')||'None'}</small>
        {order.special==='seekers'&&<small>Seeker → {target.fit.name}{order.guns<4?' · Needs 4 weapons PU':''}</small>}
        <button class="text-button view-plan" onClick={showWindow}>{forecast&&<CoursePreview forecast={forecast} ship={ship} orbital={!!s.field} second={shotTime}/>}View plan ↗</button></div>}{replay&&<button class="primary wide" onClick={exitReplay}>{result?'After-action report':'Issue turn '+s.turn+' orders'} ↗</button>}{!replay&&!result&&<button class="primary wide" disabled={p.busy||locked||waiting||!order||!!guidedOrders&&p.guided==='exercise'&&!preview} onClick={p.commit}>{commitLabel} <ArrowMark/></button>}</section></div></>}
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
    {sheet==='brief'&&<Sheet title="Mission briefing" close={()=>show('')}
      footer={<button class="wide" onClick={()=>show('')}>Return to command</button>}>
      <h3 class="mission-title">{mission(s.id).name}</h3>
      <p>{mission(s.id).objective}</p>
      <p>{mission(s.id).limit?'Mission limit · '+mission(s.id).limit+' turns.':'Withdrawal opens on turn eleven.'} Each turn resolves sixteen seconds of simultaneous orders.</p>
      <div class="unit-row"><span>Engagement field</span><strong>{s.field?'Planetary gravity':'Deep-space inertial'}</strong></div>
      {p.captainControls}
      {!room&&!s.result&&<button disabled={p.busy||p.sealed} onClick={()=>show('concede')}>Concede engagement</button>}
    </Sheet>}
    {sheet==='room'&&room&&<Sheet title="Private match" close={()=>show('')}><div class="roomcode">{room.room}</div><p>{room.occupied?'Two seats assigned.':'Send this code or invitation link to the other commander.'} {room.online[enemy(side)]?'Opponent connected.':'Opponent offline.'}</p><button onClick={async()=>{const url=new URL(location.href);url.search='?join='+room.room;try{await navigator.clipboard.writeText(url.href);note('Invitation copied.');}catch{note(url.href);}}}>Copy invitation link</button><p class="hint" role="status">{copy}</p><div class="chatlog">{room.chat.map(c=><p><b>{c.side===side?'You':'Opponent'}</b> {c.body}</p>)}</div><form class="inline" onSubmit={e=>{e.preventDefault();if(chat.trim()){p.send?.({type:'chat',body:chat});say('');}}}><input aria-label="Room message" maxLength={320} value={chat} onInput={e=>say(e.currentTarget.value)} placeholder="Message opponent"/><button>Send</button></form>{!s.result&&room.occupied&&<button class="text-button" onClick={()=>show('concede')}>Concede match</button>}</Sheet>}
    {sheet==='concede'&&<Sheet title="Concede this match?" close={()=>show(room?'room':'brief')}><p>Your opponent will win this engagement.</p><button onClick={()=>show(room?'room':'brief')}>Keep playing</button> <button onClick={()=>{p.surrender();show('');}}>Concede</button></Sheet>}
    {sheet==='history'&&<Sheet title="Flight recorder" close={()=>show('')}><Field name="Recorded turn"><input type="number" min="1" max={s.turn-1} value={prior} onInput={e=>setPrior(e.currentTarget.value)}/></Field><button onClick={()=>{p.past?.(clamp(Math.round(+prior),1,s.turn-1));show('');}}>Open replay</button></Sheet>}
  </main>;
}
function ArrowMark(){return <span aria-hidden="true">↗</span>;}
