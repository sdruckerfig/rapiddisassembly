import {useEffect,useRef,useState} from 'preact/hooks';
import {applyInstructions,bridgeStatus,directInstruction,normalizeWords,orderStation,weaponsReport} from '../game/bridge.ts';
import type {Context,Instruction,ReadbackStation} from '../game/bridge.ts';
import type {Orders,Replay,Ship,State} from '../game/state.ts';
import {active,distance,fundedPower,power} from '../game/state.ts';
import {clone,enemy} from '../game/catalog.ts';
import type {Side} from '../game/catalog.ts';
import {playReadback} from './readback.ts';
import {officers,OfficerPortrait} from './OfficerPortrait.tsx';
import {listen} from './microphone.ts';
import {duckMusic} from './audio.ts';
import {readSetting,setSetting} from './session.ts';
import {speakRadio} from './crew-audio.ts';
import {cleanTransmission,recordedHail} from '../game/captain.ts';
import type {LoggedHail} from '../game/captain.ts';

interface Props {state:State;side:Side;ship:Ship;orders:Orders;disabled:boolean;soundOn:boolean;replay:Replay|null;lastHail?:LoggedHail;apply:(orders:Orders,ship:string)=>void;commit:()=>void}
interface NativeRecognition {lang:string;interimResults:boolean;start:()=>void;stop:()=>void;abort:()=>void;onresult:((e:{results:{[index:number]:{[index:number]:{transcript:string}}}})=>void)|null;onend:(()=>void)|null;onerror:((e:{error:string})=>void)|null}
type Line={who:'You'|'Bridge';text:string;station?:ReadbackStation};
export function BridgeConsole(props:Props){
  const [draft,setDraft]=useState(''),[lines,log]=useState<Line[]>([]),[phase,status]=useState('ready'),[capabilities,cap]=useState({speech:false,language:false});
  const [readback,read]=useState(()=>readSetting('bridgeReadback',true));
  const playback=useRef<(()=>void)|null>(null),readEnabled=useRef(readback);
  const [voiceError,setVoiceError]=useState(''),[retry,setRetry]=useState<(()=>void)|null>(null);
  readEnabled.current=readback;
  const live=useRef(true),latest=useRef(props),stop=useRef<((cancel?:boolean)=>void)|null>(null),controller=useRef<AbortController|null>(null);
  const previous=useRef<{orders:Orders;context:Context;station:ReadbackStation}|null>(null),context=useRef<Context>({ship:props.ship.id}),confirm=useRef(false),dialog=useRef<Line[]>([]);
  latest.current=props;context.current.ship=props.ship.id;
  useEffect(()=>{live.current=true;void fetch('/voice/status').then(r=>r.json()).then(v=>{if(live.current)cap(v);}).catch(()=>{});
    return()=>{live.current=false;controller.current?.abort();stop.current?.(true);playback.current?.();duckMusic(false);};},[]);
  const line=(who:Line['who'],text:string,station?:ReadbackStation)=>{if(!live.current)return;dialog.current=[...dialog.current.slice(-9),{who,text,station}];log(dialog.current);};
  useEffect(()=>{if(!props.soundOn||!readback)playback.current?.();},[props.soundOn,readback]);
  async function handle(text:string){
    const p=latest.current;if(!live.current||p.disabled||!text.trim())return;
    playback.current?.();setVoiceError('');
    const input=text.trim().slice(0,550),q=normalizeWords(input).replace(/[.!?]+$/,'');line('You',input);setDraft('');status('interpreting');
    let station=orderStation(q);
    function respond(reply:string){
      const speaker=station==='bridge'&&/\b(power|reactor|battery)\b/i.test(reply)?'power':station;
      line('Bridge',reply,speaker);
      if(!live.current||!readEnabled.current||!latest.current.soundOn)return;
      playback.current=playReadback(reply,speaker,reason=>{if(live.current)setVoiceError(reason);},next=>{if(live.current)setRetry(()=>next);});
    }
    try{
      if(station==='comms'){
        const radio=p.lastHail??recordedHail(p.replay);
        const reply=radio?'Last hail from '+radio.from+', turn '+radio.turn+'. “'+(cleanTransmission(radio.text)??radio.text)+'”':'Communications online. No rival transmissions logged.';
        line('Bridge',reply,'comms');
        if(readEnabled.current&&latest.current.soundOn)playback.current=speakRadio(reply,error=>{if(live.current)setVoiceError(error??'');},undefined,'comms');
        return;
      }
      if(confirm.current&&/^(yes|confirm|confirm commit|affirmative|commit now)$/.test(q)){
        confirm.current=false;respond('Committing fleet orders.');p.commit();return;
      }
      confirm.current=false;
      if(/^(commit|execute|submit|lock in)( (my|the|fleet|these))?( orders| turn)?$/.test(q)){
        confirm.current=true;respond('Ready to commit this turn. Say “confirm commit” or use Commit fleet orders.');return;
      }
      if(/^(cancel|never mind|nevermind)$/.test(q)){respond('Cancelled.');return;}
      if(/^(undo|undo that|belay that|undo last (command|order))$/.test(q)){
        if(previous.current){station=previous.current.station;context.current=previous.current.context;p.apply(previous.current.orders,context.current.ship);previous.current=null;respond('Previous fleet orders restored.');}else respond('There is no bridge order to undo this turn.');return;
      }
      if(station==='power'&&(/^(?:please )?(?:report|show|what(?:’s|'s| is| are| power)|how (?:much|many|is)|give me|tell me)\b/.test(q)||/^(?:power|reactor|battery)(?: (?:report|status|allocation|levels?|output|budget))?$/.test(q))){
        const ship=active(p.state,p.side).find(h=>q.includes(h.fit.name.toLowerCase())||q.includes(h.id.toLowerCase()))??p.ship;
        const order=p.orders[ship.id];
        if(order){
          const budget=fundedPower(ship,order),reserve=budget-order.drive-order.guns-order.shield;
          respond(ship.fit.name+' has '+budget+' power units available. Engines '+order.drive+', weapons '+order.guns+', shields '+order.shield+'. '+reserve+' unallocated.');
          return;
        }
      }
      if(station==='weapons'&&/^(?:(?:weapons?|banks?|phasers?)\s+(?:status|report|readiness)\b|(?:report|show|give me)\b.*\b(?:weapons?|banks?|phasers?)\b|(?:which|are|what)\b.*\bready\b)/.test(q)&&!/\b(last|shot|miss)\b/.test(q)){
        const subject=active(p.state,p.side).find(h=>q.includes(h.fit.name.toLowerCase())||q.includes(h.id.toLowerCase()))??p.ship;
        respond(weaponsReport(subject,p.orders[subject.id]));return;
      }
      if(/\b(status|damage report|how.*(hull|damaged)|report damage)\b/.test(q)){
        const subject=active(p.state,p.side).find(h=>q.includes(h.fit.name.toLowerCase())||q.includes(h.id.toLowerCase()))??p.ship;
        respond(bridgeStatus(subject));return;
      }
      if(/(what happened|last (shot|turn)|why.*miss)/.test(q)){
        station='weapons';
        const e=p.replay?.events.findLast(e=>e.from===p.ship.id&&['miss','hit','launch'].includes(e.kind));
        respond(e?'Last recorded action at '+e.t+' seconds. '+e.text:'No firing event recorded for this ship yet.');return;
      }
      if(/(how far|what.*range|distance to)/.test(q)){
        const target=p.state.ships.find(t=>t.id===p.orders[p.ship.id]?.target);respond(target?target.fit.name+' is '+(distance(p.ship,target)/1000).toFixed(2)+' kilometers away.':'No active contact.');return;
      }
      if(/^(help|what can i say|examples)$/.test(q)){respond('Try “set course to 112 by 23”, “face Vesper and burn for four seconds”, “fire bank A at nine seconds”, “damage report”, or “undo that”.');return;}
      let actions:Instruction[]|null=directInstruction(input,context.current);
      if(!actions){
        if(!capabilities.language)throw Error('Try “face Vesper”, “burn for four seconds”, or “fire bank A at nine seconds”.');
        controller.current=new AbortController();
        const res=await fetch('/voice/interpret',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.current.signal,body:JSON.stringify({
          utterance:input,selected:p.ship.id,turn:p.state.turn,friendlies:active(p.state,p.side).map(h=>({id:h.id,name:h.fit.name,power:power(h),banks:h.fit.mounts.map(m=>m.type)})),
          contacts:active(p.state,enemy(p.side)).map(h=>({id:h.id,name:h.fit.name})),order:p.orders[p.ship.id],recent:dialog.current.slice(-5,-1)
        })});
        const answer=await res.json();if(!res.ok)throw Error(answer.error||'Bridge interpreter unavailable.');
        if(!answer.orders?.length){respond(answer.question||'Which maneuver would you like?');return;}actions=answer.orders;
      }
      if(!live.current||latest.current.disabled)return;
      if(latest.current.orders!==p.orders){respond('The draft changed while I was listening. Please repeat the command.');return;}
      station=orderStation(q,actions!);
      const result=applyInstructions(p.state,p.side,p.orders,context.current,actions!);previous.current={orders:clone(p.orders),context:{...context.current},station};
      context.current=result.context;p.apply(result.orders,result.context.ship);respond(result.reply);
    }catch(e){if(live.current)respond(e instanceof Error?e.message:'Transmission failed.');}
    finally{if(live.current)status('ready');}
  }
  async function microphone(){
    if(stop.current){stop.current();return;}
    playback.current?.();setVoiceError('');duckMusic(true);status('opening');
    try{
      if(!window.isSecureContext)throw Error('Microphone access requires localhost or HTTPS. You can type orders here.');
      if(capabilities.speech&&typeof navigator.mediaDevices?.getUserMedia==='function'){
        const close=await listen(async blob=>{stop.current=null;duckMusic(false);if(!live.current)return;
          if(!blob){status('ready');line('Bridge','No speech received. Try again.');return;}status('transcribing');
          try{controller.current=new AbortController();const res=await fetch('/voice/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav'},body:blob,signal:controller.current.signal});
            const data=await res.json();if(!res.ok||!data.text)throw Error(data.error||'No speech recognized.');
            if(live.current){status('ready');await handle(data.text);}
          }catch(e){if(live.current){line('Bridge',e instanceof Error?e.message:'Transcription failed.');status('ready');}}
        });
        if(!live.current){close(true);return;}stop.current=close;status('listening');return;
      }
      const w=window as unknown as {SpeechRecognition?:new()=>NativeRecognition;webkitSpeechRecognition?:new()=>NativeRecognition};
      const Recognition=w.SpeechRecognition??w.webkitSpeechRecognition;
      if(!Recognition)throw Error('Voice recognition is unavailable here. Type your orders or enable the host’s voice models.');
      const recog=new Recognition();recog.lang='en-US';recog.interimResults=false;let matched=false;
      recog.onresult=e=>{matched=true;stop.current=null;duckMusic(false);void handle(e.results[0][0].transcript);};
      recog.onerror=e=>{if(live.current)line('Bridge','Microphone '+e.error+'. You can type the same orders.');};
      recog.onend=()=>{stop.current=null;duckMusic(false);if(live.current&&!matched)status('ready');};
      stop.current=cancel=>cancel?recog.abort():recog.stop();recog.start();status('listening');
    }catch(e){stop.current=null;duckMusic(false);status('ready');line('Bridge',e instanceof Error?e.message:'Microphone unavailable.');}
  }
  return <section class="bridge-comms" aria-label="Bridge voice control"><div class="comms-title"><div class="radio-officer"><OfficerPortrait station="comms"/><div><h3>Bridge comms</h3><small>Communications Officer</small></div></div><button class={'talk '+(phase==='listening'?'listening':'')} disabled={props.disabled||!['ready','listening'].includes(phase)} aria-pressed={phase==='listening'} onClick={microphone}>{phase==='ready'?'◉ Speak orders':phase==='listening'?'■ Finish transmission':phase==='opening'?'Opening mic…':phase==='transcribing'?'Transcribing…':'Interpreting…'}</button></div>
    <form onSubmit={e=>{e.preventDefault();void handle(draft);}}><input aria-label="Message the bridge" maxLength={550} value={draft} onInput={e=>setDraft(e.currentTarget.value)} placeholder="Face Vesper and burn for four seconds" disabled={props.disabled||phase!=='ready'}/><button disabled={!draft.trim()||props.disabled||phase!=='ready'}>Send</button></form>
    {lines.length>0&&<div class="comms-log" role="log" aria-live="polite">{lines.slice(-4).map(l=><p class="comms-line">{l.station&&l.station!=='bridge'&&<OfficerPortrait station={l.station}/>}<span><b>{l.station&&l.station!=='bridge'?officers[l.station].role:l.who}</b> {l.text}</span></p>)}</div>}
    {props.soundOn&&readback&&voiceError&&<small role="status">{voiceError}</small>}
    {props.soundOn&&readback&&retry&&<button type="button" onClick={retry}>Play readback</button>}
    <div class="comms-footer"><label class="comms-readback"><input type="checkbox" checked={readback} onChange={e=>{read(e.currentTarget.checked);setSetting('bridgeReadback',e.currentTarget.checked);}}/> Spoken readback with sound on</label>
      {(props.lastHail||props.replay?.captain?.radio)&&<button class="text-button" disabled={props.disabled||phase!=='ready'} onClick={()=>void handle('Repeat last transmission')}>Repeat last transmission</button>}</div>
  </section>;
}
