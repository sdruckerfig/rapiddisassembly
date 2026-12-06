import type {Mission} from '../game/catalog.ts';
import {MissionScore} from './score.ts';
import {note,noise,freq} from './synth.ts';
let context:AudioContext|undefined,score:GainNode|undefined,effects:GainNode|undefined,orchestra:MissionScore|undefined;
let mission:Mission='duel';
let enabled=false,combat=false,duck=false,musicLevel=.35,effectsLevel=.72;
function levels(){
  if(!context||!score||!effects)return;
  const t=context.currentTime;
  if(enabled&&musicLevel)score.gain.setTargetAtTime(musicLevel*(duck?.18:1),t,.09);
  else {score.gain.cancelScheduledValues(t);score.gain.setValueAtTime(0,t);}
  if(enabled&&effectsLevel)effects.gain.setTargetAtTime(effectsLevel*(duck?.26:1),t,.04);
  else {effects.gain.cancelScheduledValues(t);effects.gain.setValueAtTime(0,t);}
}
function startScore(){
  if(enabled&&musicLevel&&!document.hidden)orchestra?.select(mission);
}
export function selectMissionMusic(id:Mission){
  if(id===mission)return;
  mission=id;
  startScore();
}
export function audioSettings(master:boolean,music:number,sfx:number){
  enabled=master;musicLevel=music;effectsLevel=sfx;
  if(master&&!context&&navigator.userActivation&&!navigator.userActivation.hasBeenActive)return;
  if(master&&!context){try{
    context=new AudioContext();score=context.createGain();effects=context.createGain();const limiter=context.createDynamicsCompressor();
    score.gain.value=0;effects.gain.value=0;
    score.connect(limiter);effects.connect(limiter);limiter.connect(context.destination);
    orchestra=new MissionScore(context,score);orchestra.combat(combat);
    document.addEventListener('visibilitychange',()=>{if(!context)return;if(document.hidden)void context.suspend();else if(enabled){void context.resume().catch(()=>{});startScore();}});
  }catch{return;}}
  levels();if(!context)return;
  if(master){void context.resume().catch(()=>{});startScore();}
  else void context.suspend().catch(()=>{});
}
export const duckMusic=(on:boolean)=>{duck=on;levels();};
export async function playRadioWave(wave:ArrayBuffer,signal:AbortSignal,onAir:()=>void){
  const ctx=context;
  if(!ctx||!enabled||ctx.state!=='running')throw Error('Press Play transmission to listen.');
  const buffer=await ctx.decodeAudioData(wave);
  signal.throwIfAborted();
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  source.buffer=buffer;
  filter.type='highpass';filter.frequency.value=230;gain.gain.value=.9;
  source.connect(filter);filter.connect(gain);gain.connect(ctx.destination);
  await new Promise<void>((resolve,reject)=>{
    function cleanup(){
      signal.removeEventListener('abort',stop);source.onended=null;
      source.disconnect();filter.disconnect();gain.disconnect();
    }
    function stop(){source.stop();cleanup();reject(signal.reason);}
    signal.addEventListener('abort',stop,{once:true});
    source.onended=()=>{cleanup();resolve();};
    source.start();onAir();
  });
}
export const combatMusic=(on:boolean)=>{combat=on;orchestra?.combat(on);};
export function cue(kind:string,on=true){
  if(!on||!enabled||!context||!effects||context.state!=='running'||document.hidden)return;
  const t=context.currentTime,g=effects;
  if(kind==='radio'){noise(g,t,.06,1900,.035);note(g,'sine',t+.05,.06,860,.045);note(g,'sine',t+.12,.07,620,.035);}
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
