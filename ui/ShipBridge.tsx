import {useEffect,useState} from 'preact/hooks';
import type {ComponentChildren} from 'preact';
import {hulls} from '../game/catalog.ts';
import type {Side} from '../game/catalog.ts';
import {bridgeBriefing,crewRoles} from '../game/bridge-crew.ts';
import type {CrewStation} from '../game/bridge-crew.ts';
import {formatTurnSecond} from './director.ts';
import {active,distance} from '../game/state.ts';
import type {Frame,Orders,Replay,Ship,State} from '../game/state.ts';
import {recordedHail} from '../game/captain.ts';
import type {LoggedHail} from '../game/captain.ts';
import {BridgeChannel,useBridgeModel} from './BridgeConsole.tsx';
import type {BridgeJournal} from './BridgeConsole.tsx';
import {bridgeLayout} from './bridge-layouts.ts';
import {Viewport} from './shared.tsx';
import {RadioTransmission} from './RadioTransmission.tsx';
import './ship-bridge.css';

interface Props {
  state:State;side:Side;aboard:Ship;board:(id:string)=>void;orders:Orders;apply:(o:Orders)=>void;
  showWindow:()=>void;locked:boolean;canCommit:boolean;commitLabel:string;commit:()=>void;soundOn:boolean;readAloud:boolean;reduced:boolean;
  replay:Replay|null;lastReplay:Replay|null;lastHail?:LoggedHail;frame?:Frame;time:number;end:number;clock:()=>number;
  running:boolean;speed:number;play:()=>void;changeSpeed:()=>void;seek:(t:number)=>void;
  next:()=>void;nextLabel:string;lastTurn:()=>void;caption:string;debrief?:ComponentChildren;
  journals:Map<string,BridgeJournal>;heard:Set<string>;
}
const labels:Record<CrewStation,string>={navigator:'Helm',power:'Engineering',weapons:'Weapons',comms:'Comms'};
const stations:CrewStation[]=['navigator','power','weapons','comms'];

export function ShipBridge(p:Props){
  const model=useBridgeModel();
  const [station,setStation]=useState<CrewStation>('navigator'),[channel,tune]=useState<'crew'|'orders'>('crew');
  const [address,route]=useState(''),[feed,tuneScreen]=useState('contact'),[artFailure,failArt]=useState('');
  const [subtitle,setSubtitle]=useState<{thread:string;text:string}|null>(null);
  useEffect(()=>{
    if(!subtitle)return;
    const readingTime=Math.min(15000,Math.max(4000,subtitle.text.split(/\s+/).length*360));
    const timer=setTimeout(()=>setSubtitle(null),readingTime);
    return ()=>clearTimeout(timer);
  },[subtitle]);
  const roster=p.frame?p.state.ships.filter(h=>p.frame!.ships.some(v=>v.id===h.id&&v.side===p.side)):active(p.state,p.side);
  const aboard=roster.find(h=>h.id===p.aboard.id)??roster[0];
  if(!aboard)return <section class="bridge-offline"><h2>Bridge link lost</h2><p>No friendly ship is transmitting at this point in the engagement.</p>{p.replay&&<button onClick={p.next}>{p.nextLabel}</button>}</section>;
  const deck=bridgeLayout(aboard),className=aboard.station?'Orbital station':hulls[aboard.fit.size];
  const ships=p.frame?.ships??p.state.ships,eye=ships.find(h=>h.id===aboard.id)??aboard;
  const contacts=ships.filter(h=>h.side!==p.side&&h.status!=='away');
  const named=(id:string)=>p.state.ships.find(h=>h.id===id)?.fit.name??id;
  const target=contacts.find(h=>h.id===feed)??contacts.find(h=>h.id===p.orders[aboard.id]?.target&&!p.replay)??contacts.find(h=>h.status==='active')??contacts[0];
  const sensor=feed==='forward'?'forward':feed==='fleet'?'fleet':target?.id??'forward';
  const signal=eye.status==='active';
  const recipient=roster.find(h=>h.id===address)??aboard,talking=channel==='crew'||!!p.replay;
  const radio=p.replay?recordedHail(p.replay):p.lastHail??recordedHail(p.lastReplay);
  const turn=p.replay?.turn??p.state.turn;
  const key=p.side+'/'+(talking?'crew/'+aboard.id+'/'+station+(p.replay?'/replay/'+turn:''):'orders/'+turn);
  const thread=key+'/'+turn,reply=talking&&subtitle?.thread===thread?subtitle.text:'';
  let journal=p.journals.get(key);
  if(!journal){journal={lines:[]};p.journals.set(key,journal);}
  const [left,top,width,height]=deck.screen;
  const hull=Math.max(0,Math.ceil(100*eye.hp/aboard.maxHp)),lostArt=artFailure===deck.art;
  const impact=!p.reduced&&p.replay?.events.findLast(e=>e.kind==='hit'&&e.to===aboard.id&&p.time>=e.t&&p.time-e.t<.7);
  const addressStation=(s:CrewStation)=>{setStation(s);tune('crew');};
  const editable=!p.locked&&!p.replay&&!!p.orders[recipient.id];
  const order=p.orders[recipient.id];
  return <div class="ship-bridge">
    <section class="deck-flight" aria-label={className+' bridge interior'}>
      <div class="deck-toolbar"><label>Aboard<select aria-label="Board ship" value={aboard.id} onChange={e=>{p.board(e.currentTarget.value);route('');tuneScreen('contact');}}>
        {roster.map(h=><option value={h.id} key={h.id}>{h.fit.name} · {h.id}</option>)}</select></label>
        <label>Viewscreen<select aria-label="Viewscreen feed" value={sensor} onChange={e=>tuneScreen(e.currentTarget.value)}>
          {contacts.map(h=><option value={h.id} key={h.id}>Track {named(h.id)}</option>)}<option value="forward">Forward view</option><option value="fleet">Fleet camera</option></select></label></div>
      <div class={'deck-stage-wrap'+(impact?' incoming':'')}><div class={'deck-stage'+(lostArt?' no-art':'')}>
        {!lostArt&&<img class="deck-plate" src={'/art/bridges/'+deck.art+'.webp'} alt={className+' command deck seen from the captain’s chair'} onError={()=>failArt(deck.art)}/>}
        <div class="deck-screen" style={lostArt?undefined:{left:left+'%',top:top+'%',width:width+'%',height:height+'%',clipPath:deck.mask}}>
          {signal||sensor==='fleet'?<Viewport data={{mode:sensor==='fleet'?'cinema':'viewscreen',screenFeed:sensor==='forward'?'forward':'contact',screenTarget:target?.id,
            state:p.state,side:p.side,ship:aboard,order:p.replay?undefined:p.orders[aboard.id],frame:p.frame,time:p.time,readReplayTime:p.clock,replay:p.replay??undefined,
            losses:p.replay?.events.filter(e=>e.kind==='destroy'),reduced:p.reduced,zoom:1,quality:'high'}}/>:<span class="deck-signal">Bridge signal lost</span>}
        </div>
        {!lostArt&&stations.map(s=><button key={s} class="deck-hotspot" aria-label={'Talk to the '+crewRoles[s]} aria-pressed={talking&&station===s} title={'Talk to the '+crewRoles[s]}
          style={{left:deck.stations[s][0]+'%',top:deck.stations[s][1]+'%'}} onClick={()=>addressStation(s)}><i aria-hidden="true"/><span>{labels[s]}</span></button>)}
      </div>
        {reply&&<div class="deck-subtitle" aria-hidden="true"><b>{crewRoles[station]}</b> {reply}</div>}
      </div>
      <div class="deck-strip"><div><span>{className} bridge</span><strong>{aboard.fit.name} <small>{aboard.id}</small></strong></div>
        <div><span>Hull</span><strong>{hull}%</strong></div><div><span>{target?'Range to '+named(target.id):'Contacts'}</span><strong>{target?(distance(eye,target)/1000).toFixed(2)+' km':'Clear'}</strong></div>
        <div><span>Turn {turn}</span><strong>{p.replay?'T + '+formatTurnSecond(Math.min(p.time,16))+' s':'Planning'}</strong></div></div>
      {p.replay&&<div class="deck-playback"><button onClick={p.play}>{p.running?'Pause':p.time>=p.end?'Restart':'Play'}</button><input type="range" aria-label="Bridge replay timeline" min="0" max={p.end} step=".25" value={p.time} onInput={e=>p.seek(+e.currentTarget.value)}/><button onClick={p.changeSpeed}>{p.speed}× speed</button></div>}
      {p.replay&&p.caption&&<p class="deck-caption">{p.caption}</p>}
    </section>
    <section class="deck-intercom" aria-label="Captain’s intercom"><div class="deck-channels" aria-label="Intercom channel">
      <button aria-pressed={talking} onClick={()=>tune('crew')}>Talk to crew</button><button aria-pressed={!talking} disabled={!!p.replay} onClick={()=>tune('orders')}>Fleet orders</button></div>
      <div class="deck-intercom-scroll">
        {talking?<label class="deck-route">At your station<select aria-label="Address officer" value={station} onChange={e=>addressStation(e.currentTarget.value as CrewStation)}>{stations.map(s=><option value={s} key={s}>{crewRoles[s]}</option>)}</select></label>:
          <label class="deck-route">Send orders to<select aria-label="Order recipient" value={recipient.id} onChange={e=>route(e.currentTarget.value)}>{roster.map(h=><option value={h.id} key={h.id}>{h.fit.name} · {h.id}</option>)}</select></label>}
        {talking&&!signal&&<p role="status">Contact with this bridge has been lost. Board another friendly vessel to reach its crew.</p>}
        <BridgeChannel key={key+'/'+turn+'/'+(p.replay?'replay':'planning')} model={model} journal={journal} state={p.state} side={p.side} ship={talking?aboard:recipient} orders={p.orders} replay={p.replay??p.lastReplay} lastHail={radio}
          soundOn={p.soundOn} disabled={talking?!signal:!editable} apply={(draft,id)=>{p.apply(draft);route(id);}} commit={p.commit}
          conversation={talking?{station,allowOrders:!p.locked&&!p.replay&&signal&&!!p.orders[aboard.id],briefing:()=>bridgeBriefing(p.state,p.side,aboard,p.orders,p.frame,p.replay??p.lastReplay??undefined,radio),onReply:text=>setSubtitle({thread,text})}:undefined}/>
        {talking&&station==='weapons'&&!p.replay&&signal&&<button class="order-detail" onClick={p.showWindow}>Show firing window ↗</button>}
        {!talking&&order&&<div class="deck-draft" aria-label={'Draft for '+recipient.fit.name}><h3>{recipient.fit.name}’s draft</h3><p>Heading {Math.round(order.heading*180/Math.PI)}° · {order.duration?order.duration+' s burn':'Coast'} · {order.trigger==='hold'?'Hold fire':order.trigger==='time'?'Fire at '+order.second+' s':order.trigger==='range'?'Fire in range':'Fire at last instant'}{order.special==='seekers'?' · Seeker queued for '+named(order.target):''}</p></div>}
        {p.replay&&radio&&<RadioTransmission key={turn} radio={radio} sender={named(radio.from)} turn={turn} soundOn={p.readAloud} lost={!!p.frame?.ships.some(h=>h.id===radio.from&&h.status==='wreck')} playing={p.running} autoReceive={p.running&&p.time<5} debriefing={p.time>=p.end} heard={p.heard}/>}
        {p.replay?.captain&&<p class="captain-credit">{p.replay.captain.source==='chrome'?'Chrome AI captain':'Local reserve planner'} · {p.replay.captain.skill} · {p.replay.captain.effort} effort</p>}{p.debrief}
      </div>
      <div class="deck-actions">{!p.replay&&p.lastReplay&&<button class="text-button" onClick={p.lastTurn}>Review last turn</button>}
        {p.replay?<button class="primary wide" onClick={p.next}>{p.nextLabel} ↗</button>:<button class="primary wide" disabled={!p.canCommit} onClick={p.commit}>{p.commitLabel} ↗</button>}</div>
    </section>
  </div>;
}
