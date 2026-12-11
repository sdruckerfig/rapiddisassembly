import {useEffect,useRef,useState} from 'preact/hooks';
import {applyInstructions,bridgeStatus,directInstruction,normalizeWords,orderStation,weaponsReport} from '../game/bridge.ts';
import type {Context,Instruction,ReadbackStation} from '../game/bridge.ts';
import type {Orders,Replay,Ship,State} from '../game/state.ts';
import {active,distance,fundedPower} from '../game/state.ts';
import {clone} from '../game/catalog.ts';
import type {Side} from '../game/catalog.ts';
import {officers,OfficerPortrait} from './OfficerPortrait.tsx';
import {listen} from './microphone.ts';
import {duckMusic} from './audio.ts';
import {readSetting,setSetting} from './session.ts';
import {playCrewReports,speakRadio} from './crew-audio.ts';
import {cleanTransmission,recordedHail} from '../game/captain.ts';
import type {LoggedHail} from '../game/captain.ts';
import {readBridgeReply} from '../game/bridge-language.ts';
import {addressFleetOrder,crewInstrumentReading,crewQuestion,crewReply} from '../game/bridge-crew.ts';
import type {CrewBriefing,CrewStation} from '../game/bridge-crew.ts';
import {ChromeBridge,directiveContext,exactChromeDirective} from './chrome-bridge.ts';
import {hasGameServer} from './hosting.ts';
import {browserLanguageModel} from './chrome-model.ts';
import type {ModelStatus} from './chrome-model.ts';

interface Props {state:State;side:Side;ship:Ship;orders:Orders;disabled:boolean;soundOn:boolean;replay:Replay|null;lastHail?:LoggedHail;apply:(orders:Orders,ship:string)=>void;commit:()=>void;
  journal?:BridgeJournal;conversation?:{station:CrewStation;allowOrders:boolean;briefing:()=>CrewBriefing;onReply:(text:string)=>void}}
interface NativeRecognition {lang:string;interimResults:boolean;start:()=>void;stop:()=>void;abort:()=>void;onresult:((e:{results:{[index:number]:{[index:number]:{transcript:string}}}})=>void)|null;onend:(()=>void)|null;onerror:((e:{error:string})=>void)|null}
type Line={who:'You'|'Bridge';text:string;station?:ReadbackStation;chrome?:boolean;shipId?:string};
type Previous={orders:Orders;after:Orders;context:Context;station:ReadbackStation};
export interface BridgeJournal {lines:Line[];previous?:Previous;address?:Context}
export function useBridgeModel(){
  const live=useRef(true);
  const [capabilities,cap]=useState({speech:false,language:false,readback:false});
  const [chromeOrders,setChromeOrders]=useState(()=>readSetting<boolean>('chromeBridgeOrders',false)===true);
  const [modelStatus,setModelStatus]=useState<ModelStatus>({phase:'checking'});
  const [bridge]=useState(()=>new ChromeBridge(browserLanguageModel(),s=>{if(live.current)setModelStatus(s);}));
  useEffect(()=>{live.current=true;void bridge.inspect();if(hasGameServer)void fetch('/voice/status').then(r=>r.json()).then(v=>{if(live.current)cap(v);}).catch(()=>{});
    return()=>{live.current=false;bridge.release();};},[bridge]);
  useEffect(()=>{if(chromeOrders&&modelStatus.phase==='available')bridge.prepare(false);},[chromeOrders,modelStatus.phase]);
  function changeChrome(enabled:boolean){
    if(enabled)bridge.prepare(true);else bridge.release();
    setChromeOrders(enabled);setSetting('chromeBridgeOrders',enabled);
  }
  return {bridge,modelStatus,chromeOrders,changeChrome,capabilities};
}
export function BridgeConsole(props:Props){
  const model=useBridgeModel();
  return <BridgeChannel {...props} model={model}/>;
}
export function BridgeChannel(props:Props&{model:ReturnType<typeof useBridgeModel>}){
  const {bridge,modelStatus,chromeOrders,changeChrome,capabilities}=props.model;
  const [draft,setDraft]=useState(''),[lines,log]=useState<Line[]>(props.journal?.lines??[]),[phase,status]=useState('ready');
  const [readback,read]=useState(()=>readSetting('bridgeReadback',true));
  const playback=useRef<(()=>void)|null>(null),readEnabled=useRef(readback),logView=useRef<HTMLDivElement>(null);
  const [voiceError,setVoiceError]=useState(''),[retry,setRetry]=useState<(()=>void)|null>(null);
  readEnabled.current=readback;
  const live=useRef(true),latest=useRef(props),stop=useRef<((cancel?:boolean)=>void)|null>(null),controller=useRef<AbortController|null>(null);
  const savedAddress=props.journal?.address;
  const previous=useRef<Previous|null>(props.journal?.previous??null),context=useRef<Context>(savedAddress?.ship===props.ship.id?savedAddress:{ship:props.ship.id}),confirm=useRef<Orders|null>(null),dialog=useRef<Line[]>(lines);
  if(latest.current.ship.id!==props.ship.id&&context.current.ship!==props.ship.id)context.current={ship:props.ship.id};
  latest.current=props;
  useEffect(()=>{live.current=true;return()=>{live.current=false;controller.current?.abort();stop.current?.(true);playback.current?.();duckMusic(false);};},[]);
  useEffect(()=>{if(props.journal&&logView.current)logView.current.scrollTop=logView.current.scrollHeight;},[lines]);
  const line=(who:Line['who'],text:string,station?:ReadbackStation,chrome?:boolean,shipId?:string)=>{if(!live.current)return;dialog.current=[...dialog.current.slice(-15),{who,text,station,chrome,shipId}];if(props.journal)props.journal.lines=dialog.current;log(dialog.current);};
  useEffect(()=>{if(!props.soundOn||!readback)playback.current?.();},[props.soundOn,readback]);
  const sameDraft=(p:Props)=>latest.current.side===p.side&&latest.current.state.turn===p.state.turn&&latest.current.ship.id===p.ship.id&&latest.current.orders===p.orders;
  async function handle(text:string,orderFromReport?:string){
    const p=latest.current;if(!live.current||p.disabled||!text.trim()||controller.current||orderFromReport&&p.conversation&&!p.conversation.allowOrders)return;
    const request=controller.current=new AbortController(),address={...context.current,ship:orderFromReport??context.current.ship};
    playback.current?.();setVoiceError('');
    const input=text.trim().slice(0,550),q=normalizeWords(input).replace(/[.!?]+$/,'');line('You',input);setDraft('');status('interpreting');
    let station=orderStation(q),usedChrome=false;
    function respond(reply:string,shipId?:string){
      const speaker=p.conversation?.station??(station==='bridge'&&/\b(power|reactor|battery)\b/i.test(reply)?'power':station);
      line('Bridge',reply,speaker,usedChrome,shipId??p.ship.id);
      p.conversation?.onReply(reply);
      if(!live.current||!readEnabled.current||!latest.current.soundOn)return;
      playback.current=playCrewReports([{station:speaker,text:reply}],{local:!capabilities.readback,speaking:()=>{},retry:next=>{if(live.current)setRetry(()=>next);},
        unavailable:()=>{if(live.current)setVoiceError('Voice playback is unavailable.');}});
    }
    try{
      if(p.conversation&&!orderFromReport){
        const {station:officer,briefing}=p.conversation,facts=briefing();
        const recent=dialog.current.slice(0,-1);
        const last=recent.findLast(l=>l.who==='You')?.text;
        let reply=crewInstrumentReading(officer,input,facts,last);
        if(!reply&&chromeOrders&&bridge.status.phase==='ready'){
          try{
            reply=await bridge.converse(officer,facts,input,recent,AbortSignal.any([request.signal,AbortSignal.timeout(18000)]));
            usedChrome=true;
          }catch{if(request.signal.aborted)return;}
        }
        if(live.current&&!latest.current.disabled)respond(reply??crewReply(officer,input,facts,last));
        return;
      }
      if(station==='comms'){
        const radio=p.lastHail??recordedHail(p.replay);
        const reply=radio?'Last hail from '+radio.from+', turn '+radio.turn+'. “'+(cleanTransmission(radio.text)??radio.text)+'”':'Communications online. No rival transmissions logged.';
        line('Bridge',reply,'comms');
        if(readEnabled.current&&latest.current.soundOn)playback.current=speakRadio(reply,error=>{if(live.current)setVoiceError(error??'');},undefined,'comms');
        return;
      }
      if(confirm.current&&/^(yes|confirm|confirm commit|affirmative|commit now)$/.test(q)){
        const requested=confirm.current;confirm.current=null;
        if(requested!==p.orders){respond('The draft changed. Review it and say “commit orders” again.');return;}
        respond('Committing fleet orders.');p.commit();return;
      }
      confirm.current=null;
      if(/^(commit|execute|submit|lock in)( (my|the|fleet|these))?( orders| turn)?$/.test(q)){
        confirm.current=p.orders;respond('Ready to commit this turn. Say “confirm commit” or use Commit fleet orders.');return;
      }
      if(/^(cancel|never mind|nevermind)$/.test(q)){respond('Cancelled.');return;}
      if(/^(undo|undo that|belay that|undo last (command|order))$/.test(q)){
        if(previous.current&&previous.current.after!==p.orders){respond('The fleet draft has changed since that order. Review the current draft before issuing a correction.');return;}
        if(previous.current){station=previous.current.station;context.current=previous.current.context;p.apply(previous.current.orders,context.current.ship);previous.current=null;if(p.journal){delete p.journal.previous;p.journal.address=context.current;}respond('Previous fleet orders restored.');}else respond('There is no bridge order to undo this turn.');return;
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
        respond(weaponsReport(subject,p.orders[subject.id]),subject.id);return;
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
      const routed=p.journal?addressFleetOrder(input,p.state,p.side):{text:input};
      if(routed.ship&&routed.ship!=='fleet')address.ship=routed.ship;
      const parse=chromeOrders&&bridge.status.phase==='ready'?exactChromeDirective:directInstruction;
      let actions:Instruction[]|null=parse(routed.text,address);
      if(!actions){
        const recent=dialog.current.slice(-5,-1);
        let answer;
        if(chromeOrders){
          if(bridge.status.phase!=='ready')throw Error('Chrome AI is not ready. Try a standard command or check the bridge model below.');
          usedChrome=true;
          answer=await bridge.interpret(p.state,p.side,p.orders,address,routed.text,recent,AbortSignal.any([request.signal,AbortSignal.timeout(30000)]));
        }else{
          if(!capabilities.language)throw Error('Try “face Vesper”, “burn for four seconds”, or “fire bank A at nine seconds”.');
          const briefing=directiveContext(p.state,p.side,p.orders,address,routed.text,recent);
          const res=await fetch('/voice/interpret',{method:'POST',headers:{'Content-Type':'application/json'},signal:request.signal,body:JSON.stringify(briefing)});
          const data=await res.json();if(!res.ok)throw Error(data.error||'Bridge interpreter unavailable.');
          answer=readBridgeReply(data);
        }
        if(!live.current||latest.current.disabled)return;
        if(!sameDraft(p)){respond('The draft or selected ship changed. Please repeat the directive.');return;}
        if(!answer.orders.length){respond(answer.question||'Which directive would you like to set?');return;}actions=answer.orders;
      }
      if(routed.ship)actions=actions.map(a=>({...a,ship:routed.ship}));
      station=orderStation(q,actions);
      const result=applyInstructions(p.state,p.side,p.orders,address,actions);previous.current={orders:clone(p.orders),after:result.orders,context:address,station};
      const nextAddress=p.journal&&result.context.previousInstruction?.ship==='fleet'?{...result.context,ship:p.ship.id}:result.context;
      context.current=nextAddress;
      if(p.journal){p.journal.previous=previous.current;p.journal.address=nextAddress;}
      p.apply(result.orders,nextAddress.ship);
      respond(result.reply,nextAddress.ship);
    }catch(e){if(live.current&&!latest.current.disabled)respond(e instanceof Error&&e.name==='TimeoutError'?'Chrome timed out. Please repeat the directive.':e instanceof Error?e.message:'Transmission failed.');}
    finally{controller.current=null;if(live.current)status('ready');}
  }
  async function microphone(){
    if(stop.current){stop.current();return;}
    const capture=latest.current;
    const receive=(text:string)=>{
      if(!live.current||latest.current.disabled)return;
      if(!sameDraft(capture)){line('Bridge','The draft or selected ship changed. Please repeat the directive.');status('ready');return;}
      void handle(text);
    };
    playback.current?.();setVoiceError('');duckMusic(true);status('opening');
    try{
      if(!window.isSecureContext)throw Error('Microphone access requires localhost or HTTPS. You can type orders here.');
      const chromeAudio=chromeOrders&&bridge.supportsAudio;
      if(chromeOrders&&modelStatus.phase!=='ready')throw Error('Chrome AI is not ready. Check the bridge model or type a standard command.');
      if(chromeAudio&&!navigator.mediaDevices?.getUserMedia)throw Error('Microphone capture is unavailable here. Type the same order.');
      if(chromeAudio||capabilities.speech&&typeof navigator.mediaDevices?.getUserMedia==='function'){
        const close=await listen(async blob=>{stop.current=null;duckMusic(false);if(!live.current)return;
          if(!blob){status('ready');line('Bridge','No speech received. Try again.');return;}status('transcribing');
          const request=controller.current=new AbortController();
          let text:string;
          try{
            if(chromeAudio)text=await bridge.transcribe(blob,AbortSignal.any([request.signal,AbortSignal.timeout(30000)]));
            else{
              const res=await fetch('/voice/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav'},body:blob,signal:request.signal});
              const data=await res.json();if(!res.ok||!data.text)throw Error(data.error||'No speech recognized.');text=data.text;
            }
          }catch(e){if(live.current){line('Bridge',e instanceof Error?e.message:'Transcription failed.');status('ready');}return;}
          finally{controller.current=null;}
          if(live.current){status('ready');receive(text);}
        });
        if(!live.current){close(true);return;}stop.current=close;status('listening');return;
      }
      const w=window as unknown as {SpeechRecognition?:new()=>NativeRecognition;webkitSpeechRecognition?:new()=>NativeRecognition};
      const Recognition=w.SpeechRecognition??w.webkitSpeechRecognition;
      if(!Recognition)throw Error('Voice recognition is unavailable here. Type your orders or enable the host’s voice models.');
      const recog=new Recognition();recog.lang='en-US';recog.interimResults=false;let matched=false;
      recog.onresult=e=>{matched=true;stop.current=null;duckMusic(false);receive(e.results[0][0].transcript);};
      recog.onerror=e=>{if(live.current)line('Bridge','Microphone '+e.error+'. You can type the same orders.');};
      recog.onend=()=>{stop.current=null;duckMusic(false);if(live.current&&!matched)status('ready');};
      stop.current=cancel=>cancel?recog.abort():recog.stop();recog.start();status('listening');
    }catch(e){stop.current=null;duckMusic(false);status('ready');line('Bridge',e instanceof Error?e.message:'Microphone unavailable.');}
  }
  const modelPhase=modelStatus.phase;
  const modelHelp=modelPhase==='starting'?(modelStatus.progress!==undefined&&modelStatus.progress<100?'Downloading the Chrome model · '+modelStatus.progress+'%':'Starting Chrome AI…'):
    modelPhase==='ready'?(props.conversation?(bridge.supportsAudio?'Voice input and crew replies run on this device.':capabilities.speech?'The host transcribes speech. Chrome generates crew replies on this device.':'Browser speech recognition supplies the transcript. Chrome generates crew replies on this device.'):bridge.supportsAudio?'Chrome transcribes and interprets your orders on this device.':
      capabilities.speech?'The game host transcribes your speech. Chrome interprets the orders on this device.':'Browser speech recognition supplies the transcript. Chrome interprets the orders on this device.'):
    modelPhase==='unavailable'?'Chrome AI is unavailable on this device or site.':
    modelPhase==='error'?'Chrome could not start the model.':modelPhase==='downloadable'?'Chrome needs to download its local model.':'Checking the local model…';
  const colleague=props.conversation?.station,channel=colleague??'comms',role=officers[channel].role;
  const reply=lines.at(-1);
  const reportingShip=reply?.who==='Bridge'&&reply.station==='weapons'&&(!props.conversation||props.conversation.allowOrders)
    ? active(props.state,props.side).find(h=>h.id===(reply.shipId??props.ship.id)):undefined;
  const reportedOrder=reportingShip&&props.orders[reportingShip.id];
  const contact=reportedOrder&&props.state.ships.find(h=>h.id===reportedOrder.target&&h.status==='active'&&h.side!==props.side);
  const staged=reportedOrder?.special==='seekers';
  return <section class="bridge-comms" aria-label={colleague?'Crew conversation':'Bridge voice control'}><div class="comms-title"><div class="radio-officer"><OfficerPortrait station={channel}/><div><h3>{colleague?role:props.journal?'Fleet channel':'Bridge comms'}</h3><small>{colleague?props.ship.fit.name:officers.comms.role}</small></div></div><button class={'talk '+(phase==='listening'?'listening':'')} disabled={props.disabled||!['ready','listening'].includes(phase)} aria-pressed={phase==='listening'} onClick={microphone}>{phase==='ready'?(colleague?'◉ Talk':'◉ Speak orders'):phase==='listening'?'■ Finish transmission':phase==='opening'?'Opening mic…':phase==='transcribing'?'Transcribing…':'Interpreting…'}</button></div>
    {colleague&&<button type="button" class="crew-question" disabled={props.disabled||phase!=='ready'} onClick={()=>void handle(crewQuestion(colleague))}>{crewQuestion(colleague)}</button>}
    <form onSubmit={e=>{e.preventDefault();void handle(draft);}}><input aria-label={colleague?'Message the '+role:'Message the bridge'} maxLength={550} value={draft} onInput={e=>setDraft(e.currentTarget.value)} placeholder={colleague?'Ask the '+role.toLowerCase()+'…':'Face Vesper and burn for four seconds'} disabled={props.disabled||phase!=='ready'}/><button disabled={!draft.trim()||props.disabled||phase!=='ready'}>Send</button></form>
    {lines.length>0&&<div ref={logView} class="comms-log" role="log" aria-live="polite">{lines.slice(props.journal?-8:-4).map(l=><p class="comms-line">{l.station&&l.station!=='bridge'&&<OfficerPortrait station={l.station}/>}<span><b>{l.station&&l.station!=='bridge'?officers[l.station].role:l.who}{l.chrome?' · Chrome AI':''}</b> {l.text}</span></p>)}</div>}
    {reportingShip&&reportingShip.ammo>0&&contact&&!props.disabled&&(!staged||previous.current?.after===props.orders)&&<button type="button" class="order-detail" disabled={phase!=='ready'}
      onClick={()=>void handle(staged?'Undo that':'Launch a seeker at '+contact.id,reportingShip.id)}>
      {staged?'Undo seeker order':'Preview seeker launch at '+contact.fit.name} · {reportingShip.fit.name}</button>}
    {props.soundOn&&readback&&voiceError&&<small role="status">{voiceError}</small>}
    {props.soundOn&&readback&&retry&&<button type="button" onClick={retry}>Play readback</button>}
    <div class="comms-footer"><label class="comms-readback"><input type="checkbox" checked={readback} onChange={e=>{read(e.currentTarget.checked);setSetting('bridgeReadback',e.currentTarget.checked);}}/> Spoken readback with sound on</label>
      <label class="comms-readback" title={modelPhase==='unavailable'?modelHelp:undefined}><input type="checkbox" checked={chromeOrders} onChange={e=>changeChrome(e.currentTarget.checked)}
        disabled={props.disabled||phase!=='ready'||!chromeOrders&&(modelPhase==='checking'||modelPhase==='unavailable')}/>{colleague?(modelPhase==='downloadable'&&!chromeOrders?'Download Chrome AI for conversation':'Use Chrome AI for conversation'):modelPhase==='downloadable'&&!chromeOrders?'Download Chrome AI for orders':'Use Chrome AI for orders'}</label>
      {!colleague&&(props.lastHail||props.replay?.captain?.radio)&&<button class="text-button" disabled={props.disabled||phase!=='ready'} onClick={()=>void handle('Repeat last transmission')}>Repeat last transmission</button>}</div>
    {chromeOrders&&<div class="bridge-model-status"><small role="status">{modelHelp}</small>
      {(modelPhase==='downloadable'||modelPhase==='error')&&<button type="button" class="text-button" disabled={props.disabled||phase!=='ready'} onClick={()=>bridge.prepare(true)}>{modelPhase==='downloadable'?'Download model':'Retry model'}</button>}</div>}
  </section>;
}
