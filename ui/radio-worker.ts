import voiceUrl from '@echogarden/flite-wasi/flite.wasm?url&no-inline';
import {synthesizeRadio} from './radio-synthesis.ts';
import type {RadioSpeaker} from './radio-synthesis.ts';

self.onmessage=async({data}:MessageEvent<{text:string;speaker:RadioSpeaker}>)=>{
  try{
    const response=await fetch(voiceUrl,{signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Radio voice unavailable.');
    const module=await WebAssembly.compile(await response.arrayBuffer());
    const wave=await synthesizeRadio(module,data.text,data.speaker);
    self.postMessage(wave,{transfer:[wave]});
  }catch{self.postMessage(null);}
};
