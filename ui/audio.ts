import {createScore} from './score.ts';
import {note,noise,freq} from './synth.ts';
let context:AudioContext|undefined,score:GainNode|undefined,effects:GainNode|undefined;
let soundtrack:HTMLAudioElement|undefined;
let enabled=false,duck=false,musicLevel=.35,effectsLevel=.72;
function levels(){
  if(!context||!score||!effects)return;
  const t=context.currentTime;
  if(enabled&&musicLevel)score.gain.setTargetAtTime(musicLevel*(duck?.18:1),t,.09);
  else {score.gain.cancelScheduledValues(t);score.gain.setValueAtTime(0,t);}
  if(enabled&&effectsLevel)effects.gain.setTargetAtTime(effectsLevel*(duck?.26:1),t,.04);
  else {effects.gain.cancelScheduledValues(t);effects.gain.setValueAtTime(0,t);}
}
function syncPlayback(){
  if(!context||!score)return;
  const audible=enabled&&!document.hidden;
  if(audible)void context.resume().catch(()=>{});
  else void context.suspend().catch(()=>{});
  if(!audible||musicLevel<=0){soundtrack?.pause();return;}
  soundtrack??=createScore(context,score);
  if(soundtrack.error)soundtrack.load();
  if(soundtrack.paused)void soundtrack.play().catch(()=>{});
}
export function audioSettings(master:boolean,music:number,sfx:number){
  enabled=master;musicLevel=music;effectsLevel=sfx;
  if(master&&!context&&navigator.userActivation&&!navigator.userActivation.hasBeenActive)return;
  if(master&&!context){try{
    context=new AudioContext();score=context.createGain();effects=context.createGain();const limiter=context.createDynamicsCompressor();
    score.gain.value=0;effects.gain.value=0;
    score.connect(limiter);effects.connect(limiter);limiter.connect(context.destination);
    document.addEventListener('visibilitychange',syncPlayback);
  }catch{return;}}
  levels();
  syncPlayback();
}
export const duckMusic=(on:boolean)=>{duck=on;levels();};
export async function playVoiceAudio(signal:AbortSignal,onAir:()=>void,radio:boolean,generate:(receive:(samples:Float32Array<ArrayBuffer>)=>void)=>Promise<void>){
  const ctx=context;
  if(!ctx||!enabled||ctx.state!=='running')throw new DOMException('Press Play to listen.','NotAllowedError');
  signal.throwIfAborted();
  const filter=ctx.createBiquadFilter(),sources=new Set<AudioBufferSourceNode>();
  filter.type='highpass';filter.frequency.value=radio?120:60;filter.connect(ctx.destination);
  let nextTime=0,finished=false,started=false;
  let drained=()=>{};
  const playback=new Promise<void>(resolve=>{drained=resolve;});
  const stop=()=>{for(const source of sources){source.onended=null;source.stop();source.disconnect();}sources.clear();drained();};
  signal.addEventListener('abort',stop,{once:true});
  try{
    await generate(samples=>{
      if(signal.aborted||!samples.length)return;
      const buffer=ctx.createBuffer(1,samples.length,24000);
      buffer.copyToChannel(samples,0);
      const source=ctx.createBufferSource();
      source.buffer=buffer;source.connect(filter);sources.add(source);
      source.onended=()=>{sources.delete(source);source.disconnect();if(finished&&!sources.size)drained();};
      nextTime=Math.max(ctx.currentTime+.015,nextTime);
      source.start(nextTime);nextTime+=buffer.duration+.12;
      if(!started){started=true;onAir();}
    });
    signal.throwIfAborted();
    if(!started)throw Error('No speech was generated.');
    finished=true;
    if(sources.size)await playback;
    signal.throwIfAborted();
  }finally{signal.removeEventListener('abort',stop);stop();filter.disconnect();}
}
export function cue(kind:string,on=true){
  if(!on||!enabled||!context||!effects||context.state!=='running'||document.hidden)return;
  const t=context.currentTime,g=effects;
  if(kind==='static')noise(g,t,.22,2600,.12);
  else if(kind==='radio'){noise(g,t,.06,1900,.035);note(g,'sine',t+.05,.06,860,.045);note(g,'sine',t+.12,.07,620,.035);}
  else if(kind==='destroy'){
    noise(g,t,.17,3900,.22);
    note(g,'sawtooth',t+.04,.38,175,.10,.012,44);
    noise(g,t+.16,1.45,1350,.30);
    note(g,'sine',t+.12,1.6,86,.26,.025,24);
  }
  else if(kind==='hit'){noise(g,t,.33,1550,.13);note(g,'triangle',t,.24,120,.13,.003,36);}
  else if(kind==='shield'){note(g,'sine',t,.48,580,.09,.004,155);note(g,'triangle',t,.32,410,.05,.012,245);}
  else if(kind==='railgun'){noise(g,t,.085,3200,.18);note(g,'triangle',t,.22,135,.16,.002,31);}
  else if(kind==='beam'){note(g,'sawtooth',t,.18,780,.052,.008,125);}
  else if(kind==='launch'||kind==='engine'){noise(g,t,kind==='engine'?.85:.47,kind==='engine'?600:1750,.15);note(g,'sine',t,.36,55,.12,.06,104);}
  else if(kind==='finish'){[62,65,69].forEach((n,i)=>note(g,'sine',t+i*.14,.5,freq(n),.1));}
  else{note(g,'sine',t,.12,510,.08,.006,780);note(g,'sine',t+.08,.13,785,.06);}
}
