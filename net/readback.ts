import type {IncomingMessage,ServerResponse} from 'node:http';

import type {ReadbackStation} from '../game/bridge.ts';

const officerVoices={power:'TLS15X9bCEDl1vGoUK57',weapons:'Xh5OictnmgRO4dff7pLm',navigator:'R1LhBz1HkGC0EKSMHe1z',comms:'Xb7hH8MSUJpSbSDYk0k2'};
const bridgeVoice='JBFqnCBsd6RMkjVDRZzb';
let pending=0;
const starts:number[]=[];

export async function readbackRequest(req:IncomingMessage,res:ServerResponse,read:()=>Promise<Buffer>){
  const fail=(code:number,error:string)=>res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error}));
  const key=process.env.ELEVENLABS_API_KEY;
  if(!key){fail(503,'ElevenLabs readback needs a server API key.');return;}
  if(req.headers['content-type']?.split(';')[0]!=='application/json'){fail(415,'Expected a JSON readback.');return;}
  let text:string,station:ReadbackStation;
  try{
    const body=JSON.parse((await read()).toString());
    if(typeof body.text!=='string'||!body.text.trim()||body.text.length>2500||typeof body.station!=='string'||(body.station!=='bridge'&&!Object.hasOwn(officerVoices,body.station)))throw Error();
    text=body.text.trim();station=body.station;
  }catch{fail(400,'Invalid bridge readback.');return;}
  const now=Date.now();
  while(starts.length&&starts[0]<=now-60000)starts.shift();
  if(pending>=4||starts.length>=40){fail(429,'Voice channel busy.');return;}
  pending++;starts.push(now);
  const voice=station==='bridge'?(process.env.ELEVENLABS_BRIDGE_VOICE_ID||bridgeVoice):officerVoices[station];
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  res.once('close',cancel);
  try{
    const result=await fetch('https://api.elevenlabs.io/v1/text-to-speech/'+encodeURIComponent(voice),{
      method:'POST',headers:{'xi-api-key':key,'Content-Type':'application/json',Accept:'audio/mpeg'},
      body:JSON.stringify({text,model_id:'eleven_multilingual_v2'}),
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])
    });
    if(!result.ok){await result.body?.cancel();fail(502,'ElevenLabs could not generate this readback. Check the server key, voice access and credits.');return;}
    const audio=Buffer.from(await result.arrayBuffer());
    res.writeHead(200,{'Content-Type':'audio/mpeg','Cache-Control':'no-store'}).end(audio);
  }catch{if(!res.destroyed)fail(503,'ElevenLabs voice channel unavailable.');}
  finally{pending--;res.off('close',cancel);}
}
