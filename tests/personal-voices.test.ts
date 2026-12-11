import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseElevenVoice,elevenSettings,loadElevenLibrary,personalReadback,retryEleven,setElevenKey,usesPersonalVoice} from '../ui/elevenlabs.ts';
import {playCrewReports,speakRadio} from '../ui/crew-audio.ts';

const cleanSignal=()=>new AbortController().signal;
const mp3=()=>new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'audio/mpeg'}});
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const custom='CustomVoice123456789',second='second-library-voice';
const originalCast=elevenSettings().cast;

test.afterEach(()=>{
  setElevenKey('');
  for(const role of Object.keys(originalCast) as (keyof typeof originalCast)[])chooseElevenVoice(role,originalCast[role]);
});

test('library pagination and per-speaker casting use the tab key exclusively on ElevenLabs',async t=>{
  const urls:URL[]=[],written:string[]=[];
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(_:string,value:string)=>written.push(value)}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else Reflect.deleteProperty(globalThis,'localStorage');});
  const key='mock-personal-key';
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,init:RequestInit)=>{
    const url=new URL(String(input));urls.push(url);
    assert.equal(url.origin,'https://api.elevenlabs.io');
    assert.equal(url.href.includes(key),false);
    assert.equal(new Headers(init.headers).get('xi-api-key'),key);
    assert.equal(init.credentials,'omit');assert.equal(init.referrerPolicy,'no-referrer');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
    if(init.method==='GET'){
      assert.equal(url.pathname,'/v2/voices');
      if(url.searchParams.get('next_page_token')==='next')return json({voices:[{voice_id:second,name:'Second'}],has_more:false});
      return json({voices:[{voice_id:custom,name:'Custom'}],has_more:true,next_page_token:'next'});
    }
    return mp3();
  });
  setElevenKey(key);await loadElevenLibrary();
  assert.deepEqual(elevenSettings().voices.map(v=>v.id),[custom,second]);
  chooseElevenVoice('weapons',custom);chooseElevenVoice('rival',second);
  assert.equal(elevenSettings().cast.navigator,originalCast.navigator);
  assert.throws(()=>chooseElevenVoice('weapons','https://example.invalid/secret'));
  assert.throws(()=>chooseElevenVoice('weapons',key));
  assert.equal(JSON.stringify(elevenSettings()).includes(key),false);
  assert.ok(written.length&&written.every(v=>!v.includes(key)));
  await personalReadback('Mount A at 8.5 s.', 'weapons',cleanSignal());
  await personalReadback('Mount A at 8.5 s.', 'weapons',cleanSignal());
  await personalReadback('Mount A at 8.5 s.', 'rival',cleanSignal());
  assert.deepEqual(urls.slice(2).map(u=>u.pathname),['/v1/text-to-speech/'+custom,'/v1/text-to-speech/'+second]);
  setElevenKey(key);await personalReadback('Mount A at 8.5 s.','weapons',cleanSignal());
  assert.equal(urls.length,5);
});

test('limited library access preserves speech and a missing voice only affects its assigned speaker',async t=>{
  const key='private-test-value';let status=404;
  const provider=t.mock.method(globalThis,'fetch',async(_url:unknown,options:RequestInit)=>{
    if(options.method==='GET')return json({detail:{status:'missing_permissions',message:key}},401);
    if(status!==200)return json({detail:{status:status===404?'voice_not_found':'invalid_api_key',message:key}},status);
    assert.equal(JSON.parse(String(options.body)).text,'Bank Alpha at 75 percent. Fire at 9 seconds.');
    return mp3();
  });
  setElevenKey(key);await loadElevenLibrary();
  assert.match(elevenSettings().libraryIssue,/Voices Read/);assert.equal(usesPersonalVoice('weapons'),true);
  const line='Bank A at 75%. Fire at 9 s.';
  await assert.rejects(personalReadback(line,'weapons',cleanSignal()));
  assert.equal(usesPersonalVoice('weapons'),false);assert.equal(usesPersonalVoice('navigator'),true);
  chooseElevenVoice('weapons',custom);assert.equal(usesPersonalVoice('weapons'),true);
  status=401;await assert.rejects(personalReadback(line,'weapons',cleanSignal()));
  assert.equal(usesPersonalVoice('navigator'),false);
  assert.equal(JSON.stringify(elevenSettings()).includes(key),false);
  const calls=provider.mock.callCount();
  await assert.rejects(personalReadback(line,'power',cleanSignal()));
  assert.equal(provider.mock.callCount(),calls);
  status=200;retryEleven('weapons');
  assert.ok((await personalReadback(line,'weapons',cleanSignal())).size);
});

test('removing or replacing a key cancels both outstanding synthesis and old library results',async t=>{
  const requests:AbortSignal[]=[];
  t.mock.method(globalThis,'fetch',(_url:unknown,options:RequestInit)=>new Promise<Response>((_resolve,reject)=>{
    const signal=options.signal!;requests.push(signal);
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  }));
  setElevenKey('first-test-key');
  const library=loadElevenLibrary(),clip=personalReadback('Hello.','comms',cleanSignal());
  setElevenKey('second-test-key');
  await library;await assert.rejects(clip,{name:'AbortError'});
  assert.equal(requests.length,2);assert.ok(requests.every(s=>s.aborted));
  assert.equal(elevenSettings().issue,'');assert.equal(elevenSettings().libraryIssue,'');
  setElevenKey('');assert.equal(elevenSettings().configured,false);
  await assert.rejects(personalReadback('Hello.','comms',cleanSignal()));
  assert.equal(requests.length,2);
});

test('officer reports and rival transmissions play the chosen account voices through the game audio path',async t=>{
  const clips:Clip[]=[],requests:string[]=[],played:string[]=[];
  class Clip {src='';onended:(()=>void)|null=null;onerror:(()=>void)|null=null;
    constructor(){clips.push(this);}
    async play(){assert.ok(this.src.startsWith('blob:'));}
    pause(){}
  }
  const old=Object.getOwnPropertyDescriptor(globalThis,'Audio');
  Object.defineProperty(globalThis,'Audio',{configurable:true,value:Clip});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'Audio',old);else Reflect.deleteProperty(globalThis,'Audio');});
  t.mock.method(globalThis,'fetch',async(input:unknown)=>{requests.push(String(input));return mp3();});
  setElevenKey('test-key');chooseElevenVoice('weapons',custom);chooseElevenVoice('rival',second);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  playCrewReports([{station:'weapons',text:'Standing by.'}],{speaking:()=>{},retry:()=>{},onAir:()=>played.push('weapons'),finished:()=>played.push('crew ended'),unavailable:()=>assert.fail()});
  await tick();clips[0].onended!();
  speakRadio('Until next time.',(error,done)=>{assert.equal(error,undefined);if(done)played.push('rival ended');},()=>played.push('rival'),'rival');
  await tick();clips[1].onended!();
  assert.deepEqual(played,['weapons','crew ended','rival','rival ended']);
  assert.deepEqual(requests.map(u=>new URL(u).pathname),['/v1/text-to-speech/'+custom,'/v1/text-to-speech/'+second]);
});
