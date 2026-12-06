import type {CrewReport} from '../game/damage-report.ts';
import {duckMusic} from './audio.ts';
import {playReadback} from './readback.ts';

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
