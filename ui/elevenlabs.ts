import type {VoiceRole} from './crew-voice-model.ts';
import {readSetting,setSetting} from './session.ts';
import {spokenText} from './spoken-text.ts';

interface Voice {id:string;name:string}
const starterVoices:Voice[]=[
  {id:'Xb7hH8MSUJpSbSDYk0k2',name:'Alice'},
  {id:'nPczCjzI2devNBz1zQrb',name:'Brian'},
  {id:'N2lVS1w4EtoT3dr4eOWO',name:'Callum'},
  {id:'onwK4e9ZLuTAKqWW03F9',name:'Daniel'},
  {id:'cjVigY5qzO86Huf0OWal',name:'Eric'},
  {id:'JBFqnCBsd6RMkjVDRZzb',name:'George'},
  {id:'XrExE9yKIg1WjnnlVkGX',name:'Matilda'},
  {id:'EXAVITQu4vr4xnSDxMaL',name:'Sarah'}
];
const defaults:Record<VoiceRole,string>={
  weapons:'onwK4e9ZLuTAKqWW03F9',power:'nPczCjzI2devNBz1zQrb',navigator:'XrExE9yKIg1WjnnlVkGX',
  comms:'Xb7hH8MSUJpSbSDYk0k2',rival:'N2lVS1w4EtoT3dr4eOWO',bridge:'JBFqnCBsd6RMkjVDRZzb'
};
const cast={...defaults};
function validVoiceId(id:unknown):id is string{
  return typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id)&&!/^sk[_-]/i.test(id);
}
const saved=readSetting<Partial<typeof cast>>('elevenVoiceCast',{});
for(const role of Object.keys(defaults) as VoiceRole[]){
  const id=saved[role];
  if(validVoiceId(id))cast[role]=id;
}

interface VoiceSession {key:string;life:AbortController;clips:Map<string,Blob>}
const origin='https://api.elevenlabs.io';
const changes=new EventTarget();
let session:VoiceSession|undefined;
let voices=starterVoices,loading=false,libraryIssue='',issue='';
let roleIssues:Partial<Record<VoiceRole,string>>={};
export function elevenSettings(){
  return {configured:!!session,issue,roleIssues:{...roleIssues},cast:{...cast},voices,loading,libraryIssue};
}
export function usesPersonalVoice(role:VoiceRole){return !!session&&!issue&&!roleIssues[role];}
export function watchElevenSettings(update:()=>void){
  changes.addEventListener('change',update);
  return ()=>changes.removeEventListener('change',update);
}
function changed(){changes.dispatchEvent(new Event('change'));}
export function setElevenKey(value:string){
  const key=value.trim();
  if(key&&(/[^\x21-\x7e]/.test(key)||key.length>512))throw Error('Enter the key without spaces or line breaks.');
  session?.life.abort();
  session=key?{key,life:new AbortController(),clips:new Map()}:undefined;
  voices=starterVoices;loading=false;issue='';libraryIssue='';roleIssues={};changed();
}
export function retryEleven(role:VoiceRole){issue='';delete roleIssues[role];changed();}
export function chooseElevenVoice(role:VoiceRole,id:string){
  if(!validVoiceId(id)||id===session?.key)throw Error('Enter the voice ID from your ElevenLabs library.');
  cast[role]=id;
  delete roleIssues[role];
  setSetting('elevenVoiceCast',cast);
  changed();
}

// The key is scoped to this tab and only attached to first-party requests.
function request(current:VoiceSession,path:string,init:RequestInit,signal?:AbortSignal){
  const signals=[current.life.signal,AbortSignal.timeout(22000)];
  if(signal)signals.push(signal);
  const headers=new Headers(init.headers);
  headers.set('xi-api-key',current.key);
  return fetch(origin+path,{...init,headers,signal:AbortSignal.any(signals),
    credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
}

export async function loadElevenLibrary(){
  const current=session;
  if(!current||loading)return;
  loading=true;libraryIssue='';changed();
  try{
    const catalog=new Map<string,Voice>(),seen=new Set<string>();
    let page='';
    do{
      const params=new URLSearchParams({page_size:'100',include_total_count:'false'});
      if(page)params.set('next_page_token',page);
      const response=await request(current,'/v2/voices?'+params,{method:'GET'});
      if(!response.ok){await response.body?.cancel();throw Error('Voice library unavailable.');}
      const data=await response.json() as {voices:{voice_id:string;name:string}[];has_more:boolean;next_page_token?:string};
      for(const item of data.voices){
        if(validVoiceId(item.voice_id)&&typeof item.name==='string')catalog.set(item.voice_id,{id:item.voice_id,name:item.name});
      }
      if(data.has_more&&(!data.next_page_token||seen.has(data.next_page_token)))throw Error('Invalid library page.');
      page=data.has_more?data.next_page_token!:'';
      seen.add(page);
    }while(page);
    if(session===current)voices=[...catalog.values()].sort((a,b)=>a.name.localeCompare(b.name));
  }catch{
    if(session===current)libraryIssue='Could not read your voice library. Choose a preset or enter a voice ID. Library access requires Voices Read permission.';
  }finally{
    if(session===current){loading=false;changed();}
  }
}

function providerIssue(status:number,code:unknown){
  if(code==='quota_exceeded'||status===402)return 'ElevenLabs reports that more speech credits are needed.';
  if(status===401)return 'ElevenLabs rejected the key or its text-to-speech permission.';
  if(status===403)return 'ElevenLabs denied access. Check the key’s text-to-speech permission.';
  if(status===429)return 'ElevenLabs reached a usage or rate limit.';
  return 'ElevenLabs could not generate this line.';
}
export async function personalReadback(text:string,role:VoiceRole,signal:AbortSignal){
  const current=session;
  if(!current||!usesPersonalVoice(role))throw Error('Personal voice is inactive.');
  signal.throwIfAborted();
  const voice=cast[role],spoken=spokenText(text),id=voice+'\n'+spoken;
  const cached=current.clips.get(id);
  if(cached)return cached;
  let message='Could not reach ElevenLabs.',voiceUnavailable=false;
  try{
    const response=await request(current,'/v1/text-to-speech/'+voice+'?output_format=mp3_44100_128',{
      method:'POST',headers:{'Content-Type':'application/json',Accept:'audio/mpeg'},
      body:JSON.stringify({text:spoken,model_id:'eleven_multilingual_v2',voice_settings:{stability:.64,similarity_boost:.78}})
    },signal);
    if(!response.ok){
      const info=await response.json().catch(()=>null);
      const code=info?.detail?.status;
      voiceUnavailable=response.status===404||code==='voice_not_found'||code==='voice_access_denied';
      message=voiceUnavailable?'ElevenLabs could not use this voice. Choose another voice for this speaker.':providerIssue(response.status,code);
      throw Error(message);
    }
    const clip=await response.blob();
    if(!clip.type.startsWith('audio/')||!clip.size)throw Error('Empty ElevenLabs response.');
    signal.throwIfAborted();current.life.signal.throwIfAborted();
    if(current.clips.size>=16)current.clips.delete(current.clips.keys().next().value!);
    current.clips.set(id,clip);
    return clip;
  }catch(error){
    if(current===session&&!signal.aborted){
      if(voiceUnavailable){if(cast[role]===voice)roleIssues[role]=message;}
      else issue=message+' Using on-device voices.';
      changed();
    }
    throw error;
  }
}
