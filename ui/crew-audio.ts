import type {CrewReport} from '../game/damage-report.ts';
import {duckMusic,playRadioWave} from './audio.ts';
import {playReadback} from './readback.ts';
import type {RadioSpeaker} from './radio-synthesis.ts';

interface PlaybackEvents {
  speaking:(index:number)=>void;
  retry:(play:(()=>void)|null)=>void;
  unavailable:()=>void;
  finished?:()=>void;
}

export function playCrewReports(reports:CrewReport[],events:PlaybackEvents){
  let active=true,localVoice=false;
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
    function unavailable(){stop();events.unavailable();}
    function speakLocally(){
      if(!active)return;
      localVoice=true;
      if(report.station==='comms'){
        stopLine=speakRadio(report.text,(error,completed)=>{
          if(!active)return;
          if(error)unavailable();else if(completed)next(index+1);
        },()=>events.retry(null),'comms');
        return;
      }
      if(!window.speechSynthesis){unavailable();return;}
      const synth=window.speechSynthesis,line=new SpeechSynthesisUtterance(report.text);
      const voices=synth.getVoices().filter(v=>v.lang.startsWith('en'));
      if(voices.length)line.voice=voices[index%voices.length];
      line.onstart=()=>{if(active){events.retry(null);duckMusic(true);}};
      stopLine=()=>{line.onend=line.onerror=line.onstart=null;synth.cancel();duckMusic(false);};
      line.onend=()=>{duckMusic(false);stopLine=undefined;next(index+1);};
      line.onerror=e=>{
        if(!active)return;
        duckMusic(false);
        if(e.error==='not-allowed'){events.retry(speakLocally);return;}
        unavailable();
      };
      synth.speak(line);
    }
    if(localVoice)speakLocally();
    else stopLine=playReadback(report.text,report.station,speakLocally,
      resume=>{if(active)events.retry(resume);},()=>next(index+1));
  }
  next(0);
  return stop;
}

async function offlineRadio(text:string,signal:AbortSignal,onAir:()=>void,speaker:RadioSpeaker){
  const wave=await new Promise<ArrayBuffer>((resolve,reject)=>{
    const worker=new Worker(new URL('./radio-worker.ts',import.meta.url),{type:'module'});
    function cleanup(){worker.terminate();signal.removeEventListener('abort',cancel);}
    function cancel(){cleanup();reject(signal.reason);}
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage=({data})=>{cleanup();if(data instanceof ArrayBuffer)resolve(data);else reject(Error('Radio voice unavailable.'));};
    worker.onerror=()=>{cleanup();reject(Error('Radio voice unavailable.'));};
    worker.postMessage({text,speaker});
  });
  signal.throwIfAborted();await playRadioWave(wave,signal,onAir);
}

export function speakRadio(text:string,done:(error?:string,completed?:boolean)=>void,onAir?:()=>void,speaker:RadioSpeaker='rival',renderOffline=offlineRadio){
  const synth=window.speechSynthesis,life=new AbortController();
  const line=synth&&typeof SpeechSynthesisUtterance!=='undefined'?new SpeechSynthesisUtterance(text):undefined;
  let submitted=false,started:number|undefined,offline=false,timer:ReturnType<typeof setTimeout>|undefined;
  function detachNative(){
    clearTimeout(timer);
    if(line)line.onstart=line.onend=line.onerror=null;
    synth?.removeEventListener('voiceschanged',voicesReady);
  }
  function finish(error?:string,completed=false){
    if(life.signal.aborted)return;
    detachNative();life.abort();
    if(submitted)synth.cancel();
    if(started!==undefined)duckMusic(false);
    done(error,completed);
  }
  function start(){
    started=performance.now();duckMusic(true);onAir?.();
  }
  function useOffline(){
    if(offline||life.signal.aborted)return;
    offline=true;detachNative();
    if(submitted){submitted=false;synth.cancel();}
    void renderOffline(text,life.signal,start,speaker).then(()=>finish(undefined,true),
      error=>{if(!life.signal.aborted)finish(error instanceof Error?error.message:'Radio voice unavailable.');});
  }
  function voicesReady(){
    if(!line||submitted||offline||life.signal.aborted)return;
    const voices=synth.getVoices().filter(v=>v.localService&&/^en(?:[-_]|$)/i.test(v.lang));
    const preferred=speaker==='comms'?/Samantha|Aria|Zira/i:/Daniel|David|Alex\b/i;
    const voice=voices.find(v=>preferred.test(v.name))??voices.find(v=>v.default)??voices[0];
    if(!voice)return;
    clearTimeout(timer);synth.removeEventListener('voiceschanged',voicesReady);
    line.voice=voice;line.lang=voice.lang;line.rate=1.04;submitted=true;
    timer=setTimeout(useOffline,1800);
    line.onstart=()=>{clearTimeout(timer);start();};
    line.onend=()=>{
      submitted=false;
      // Some native voices signal completion without ever playing the utterance.
      if(started===undefined||performance.now()-started<100)useOffline();else finish(undefined,true);
    };
    line.onerror=()=>{submitted=false;useOffline();};
    try{synth.speak(line);}catch{useOffline();}
  }
  if(line){
    synth.addEventListener('voiceschanged',voicesReady);
    timer=setTimeout(useOffline,1500);voicesReady();
  }else useOffline();
  return ()=>finish();
}
