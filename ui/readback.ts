import {duckMusic} from './audio.ts';

import type {ReadbackStation} from '../game/bridge.ts';

export function playReadback(text:string,station:ReadbackStation,failure:(reason:string)=>void,retry:(play:(()=>void)|null)=>void,ended?:()=>void,onAir?:()=>void){
  return playSpeechClip(async signal=>{
    const response=await fetch('/voice/readback',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({text,station})});
    if(!response.ok)throw Error((await response.json()).error);
    return response.blob();
  },failure,retry,ended,onAir);
}

export function playSpeechClip(loadClip:(signal:AbortSignal)=>Promise<Blob>,failure:(reason:string)=>void,retry:(play:(()=>void)|null)=>void,ended?:()=>void,onAir?:()=>void){
  const request=new AbortController(),audio=new Audio();
  let url='';
  function stop(){
    request.abort();
    audio.onended=audio.onerror=null;
    audio.pause();
    if(url){URL.revokeObjectURL(url);url='';}
    duckMusic(false);
    retry(null);
  }
  async function play(){
    if(request.signal.aborted)return;
    try{
      await audio.play();
      if(!request.signal.aborted){retry(null);duckMusic(true);onAir?.();}
    }catch(error){
      if(request.signal.aborted)return;
      if(error instanceof DOMException&&error.name==='NotAllowedError'){retry(()=>void play());return;}
      stop();failure('Could not play the voice readback.');
    }
  }
  async function load(){
    try{
      const blob=await loadClip(request.signal);
      if(request.signal.aborted)return;
      url=URL.createObjectURL(blob);audio.src=url;audio.onended=()=>{stop();ended?.();};
      audio.onerror=()=>{stop();failure('Could not play the voice readback.');};
      await play();
    }catch(error){if(!request.signal.aborted){stop();failure(error instanceof Error?error.message:'Voice readback unavailable.');}}
  }
  void load();
  return stop;
}
