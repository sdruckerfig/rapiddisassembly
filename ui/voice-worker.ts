import {env,InferenceSession} from 'onnxruntime-web/wasm';
import runtimeUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url&no-inline';
import runtimeModule from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url&no-inline';
import {speechPhrases,synthesizePhrase,voiceCast} from './crew-voice-model.ts';
import type {VoiceRequest,VoiceResponse} from './neural-voice.ts';

env.wasm.numThreads=1;
env.wasm.wasmPaths={wasm:new URL(runtimeUrl,self.location.href).href,mjs:new URL(runtimeModule,self.location.href).href};
const directory='/voices/kitten-0.8/';
let model:Promise<InferenceSession>|undefined;
const voices=new Map<string,Promise<Float32Array>>();
const active=new Set<number>();
let queue=Promise.resolve();

async function asset(file:string){
  const response=await fetch(directory+file,{signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error('Voice asset unavailable.');
  return response.arrayBuffer();
}
function loadModel(){
  model??=asset('model.onnx').then(buffer=>InferenceSession.create(buffer,{executionProviders:['wasm']}))
    .catch(error=>{model=undefined;throw error;});
  return model;
}
function loadVoice(name:string){
  let voice=voices.get(name);
  if(!voice){
    voice=asset(name+'.f32').then(buffer=>new Float32Array(buffer)).catch(error=>{voices.delete(name);throw error;});
    voices.set(name,voice);
  }
  return voice;
}
const send=(reply:VoiceResponse)=>self.postMessage(reply,{transfer:reply.kind==='audio'?[reply.samples.buffer]:[]});
self.onmessage=({data}:MessageEvent<VoiceRequest>)=>{
  const {id}=data;
  if(data.kind==='cancel'){active.delete(id);return;}
  active.add(id);
  queue=queue.then(async()=>{
    if(!active.has(id))return;
    const {name,speed}=voiceCast[data.role];
    const [session,style]=await Promise.all([loadModel(),loadVoice(name)]);
    for(const phrase of speechPhrases(data.text)){
      if(!active.has(id))return;
      const samples=await synthesizePhrase(session,style,phrase,speed);
      if(active.has(id))send({kind:'audio',id,samples});
    }
    if(active.has(id))send({kind:'done',id});
  }).catch(()=>{if(active.has(id))send({kind:'error',id});}).finally(()=>{active.delete(id);});
};
