import {playVoiceAudio} from './audio.ts';
import type {VoiceRole} from './crew-voice-model.ts';

export type VoiceRequest={kind:'speak';id:number;text:string;role:VoiceRole}|{kind:'cancel';id:number};
export type VoiceResponse={kind:'audio';id:number;samples:Float32Array<ArrayBuffer>}|{kind:'done'|'error';id:number};
let worker:Worker|undefined,nextId=0;

function streamSpeech(text:string,role:VoiceRole,signal:AbortSignal,receive:(pcm:Float32Array<ArrayBuffer>)=>void){
  signal.throwIfAborted();
  const channel=worker??=new Worker(new URL('./voice-worker.ts',import.meta.url),{type:'module'});
  const id=++nextId;
  return new Promise<void>((resolve,reject)=>{
    function cleanup(){
      signal.removeEventListener('abort',cancel);
      channel.removeEventListener('message',message);
      channel.removeEventListener('error',crashed);
    }
    function cancel(){cleanup();channel.postMessage({kind:'cancel',id} satisfies VoiceRequest);reject(signal.reason);}
    function crashed(){cleanup();channel.terminate();if(worker===channel)worker=undefined;reject(Error('Voice engine unavailable.'));}
    function message({data}:MessageEvent<VoiceResponse>){
      if(data.id!==id)return;
      if(data.kind==='audio'){receive(data.samples);return;}
      cleanup();
      if(data.kind==='done')resolve();else reject(Error('Voice could not be prepared.'));
    }
    channel.addEventListener('message',message);
    channel.addEventListener('error',crashed);
    signal.addEventListener('abort',cancel,{once:true});
    channel.postMessage({kind:'speak',id,text,role} satisfies VoiceRequest);
  });
}

export function playNeuralVoice(text:string,signal:AbortSignal,onAir:()=>void,role:VoiceRole){
  return playVoiceAudio(signal,onAir,role==='rival',
    receive=>streamSpeech(text,role,AbortSignal.any([signal,AbortSignal.timeout(90000)]),receive));
}
