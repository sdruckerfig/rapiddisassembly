import type {ReadbackStation} from '../game/bridge.ts';
import {duckMusic} from './audio.ts';
import type {VoiceRole} from './crew-voice-model.ts';
import {hasGameServer} from './hosting.ts';
import {playNeuralVoice} from './neural-voice.ts';
import {elevenSettings,personalReadback,usesPersonalVoice} from './elevenlabs.ts';
import {playReadback,playSpeechClip} from './readback.ts';
import {spokenText} from './spoken-text.ts';

interface PlaybackEvents {
  local?:boolean;
  speaking:(index:number)=>void;
  retry:(play:(()=>void)|null)=>void;
  unavailable:()=>void;
  finished?:()=>void;
  onAir?:()=>void;
}

type SpokenLine={station:ReadbackStation;text:string};

export function playCrewReports(reports:SpokenLine[],events:PlaybackEvents){
  let active=true,localVoice=!hasGameServer||!!events.local;
  let stopLine:(()=>void)|undefined;
  function stop(){
    active=false;
    stopLine?.();
    events.retry(null);
    events.speaking(-1);
  }
  function next(index:number){
    if(!active)return;
    const report=reports[index];
    if(!report){stop();events.finished?.();return;}
    events.speaking(index);
    function speakLocally(){
      if(!active)return;
      localVoice=true;
      events.retry(null);
      stopLine=speakRadio(report.text,(error,completed)=>{
        if(!active)return;
        if(error){stop();events.unavailable();}
        else if(completed)next(index+1);
      },events.onAir,report.station,playNeuralVoice,()=>events.retry(speakLocally));
    }
    if(localVoice||elevenSettings().configured)speakLocally();
    else stopLine=playReadback(spokenText(report.text),report.station,speakLocally,
      resume=>{if(active)events.retry(resume);},()=>next(index+1),events.onAir);
  }
  next(0);
  return stop;
}

// Keep the fallback local and exclude the novelty voices supplied by some operating systems.
const preferred:Record<VoiceRole,RegExp>={weapons:/Evan|Daniel|Guy|Ryan/i,power:/Nathan|Oliver|Alex/i,
  navigator:/Ava|Serena|Aria/i,comms:/Samantha|Zoe|Jenny/i,rival:/Nathan|Oliver|George/i,bridge:/Ava|Serena|Aria/i};
export function naturalVoice(voices:SpeechSynthesisVoice[],station:VoiceRole){
  const eligible=voices.filter(voice=>voice.localService&&/^en(?:[-_]|$)/i.test(voice.lang)&&/premium|enhanced|natural|neural|siri/i.test(voice.name));
  return eligible.find(voice=>preferred[station].test(voice.name))??eligible[0];
}

export function speakRadio(text:string,done:(error?:string,completed?:boolean)=>void,onAir?:()=>void,station:VoiceRole='rival',
  render=playNeuralVoice,blocked?:()=>void){
  const life=new AbortController();
  let started=false,stopNative:(()=>void)|undefined,stopPersonal:(()=>void)|undefined;
  function finish(error?:string,completed=false){
    if(life.signal.aborted)return;
    life.abort();stopNative?.();stopPersonal?.();
    if(started)duckMusic(false);
    done(error,completed);
  }
  function start(){if(!started){started=true;duckMusic(true);onAir?.();}}
  function needsGesture(){if(blocked){finish();blocked();}else finish('Press Play transmission to listen.');}
  function fallback(){
    const synth=window.speechSynthesis,voice=synth&&naturalVoice(synth.getVoices(),station);
    if(!voice||typeof SpeechSynthesisUtterance==='undefined'){finish('Voice unavailable. The transmission is shown in text.');return;}
    const line=new SpeechSynthesisUtterance(spokenText(text));
    line.voice=voice;line.lang=voice.lang;
    const timer=setTimeout(()=>finish('Voice playback could not start.'),4000);
    line.onstart=()=>{clearTimeout(timer);start();};
    line.onend=()=>started?finish(undefined,true):finish('Voice playback could not start.');
    line.onerror=e=>e.error==='not-allowed'?needsGesture():finish('Voice playback was interrupted.');
    stopNative=()=>{clearTimeout(timer);line.onstart=line.onend=line.onerror=null;synth.cancel();};
    try{synth.speak(line);}catch{finish('Voice playback is unavailable.');}
  }
  const local=()=>{if(!life.signal.aborted)void render(text,life.signal,start,station).then(()=>finish(undefined,true),error=>{
    if(life.signal.aborted)return;
    if(error instanceof DOMException&&error.name==='NotAllowedError'){needsGesture();return;}
    if(started)finish('Voice playback was interrupted.');else fallback();
  });};
  if(usesPersonalVoice(station)){
    stopPersonal=playSpeechClip(signal=>personalReadback(text,station,signal),local,
      resume=>{if(resume)needsGesture();},()=>finish(undefined,true),start);
  }else local();
  return ()=>finish();
}
