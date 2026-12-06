import {File,OpenFile,PreopenDirectory,WASI} from '@bjorn3/browser_wasi_shim';

export type RadioSpeaker='rival'|'comms';

export async function synthesizeRadio(module:WebAssembly.Module,text:string,speaker:RadioSpeaker='rival'):Promise<ArrayBuffer>{
  const message=new File(new TextEncoder().encode(text),{readonly:true});
  const wave=new File([]);
  const files=new PreopenDirectory('.',new Map([['message.txt',message],['radio.wav',wave]]));
  const voice=speaker==='comms'?'slt':'rms';
  const wasi=new WASI(['flite','-voice',voice,'-f','message.txt','-o','radio.wav'],[],[
    new OpenFile(new File([])),new OpenFile(new File([])),new OpenFile(new File([])),files
  ],{debug:false});
  const instance=await WebAssembly.instantiate(module,{wasi_snapshot_preview1:wasi.wasiImport});
  const {memory,_start}=instance.exports;
  if(!(memory instanceof WebAssembly.Memory)||typeof _start!=='function')throw Error('Invalid radio voice.');
  if(wasi.start({exports:{memory,_start:()=>_start()}})!==0||wave.data.length<=44)throw Error('Radio synthesis failed.');
  return new Uint8Array(wave.data).buffer;
}
