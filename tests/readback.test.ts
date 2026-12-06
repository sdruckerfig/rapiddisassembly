import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import type {AddressInfo} from 'node:net';
import {directInstruction,orderStation} from '../game/bridge.ts';
import {voiceRequest} from '../net/voice.ts';

test('bridge readbacks select server-owned voices and handle an unconfigured host',async t=>{
  const clientFetch=globalThis.fetch;
  const oldKey=process.env.ELEVENLABS_API_KEY,oldVoice=process.env.ELEVENLABS_BRIDGE_VOICE_ID;
  const server=createServer((req,res)=>void voiceRequest(req,res,req.url!));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    for(const [key,value] of Object.entries({ELEVENLABS_API_KEY:oldKey,ELEVENLABS_BRIDGE_VOICE_ID:oldVoice})){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
    server.close();await once(server,'close');
  });
  const endpoint='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/voice/readback';
  const send=(station:string)=>clientFetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({station,text:'Reactor online.'})});
  delete process.env.ELEVENLABS_API_KEY;
  assert.equal((await send('power')).status,503);
  process.env.ELEVENLABS_API_KEY='test-only';process.env.ELEVENLABS_BRIDGE_VOICE_ID='general-bridge';
  const provider=t.mock.method(globalThis,'fetch',async(url:string,options:RequestInit)=>{
    assert.equal(new Headers(options.headers).get('xi-api-key'),'test-only');
    assert.equal(JSON.parse(String(options.body)).text,'Reactor online.');
    return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'audio/mpeg'}});
  });
  for(const [station,voice] of [['power','TLS15X9bCEDl1vGoUK57'],['weapons','Xh5OictnmgRO4dff7pLm'],['navigator','R1LhBz1HkGC0EKSMHe1z'],['comms','Xb7hH8MSUJpSbSDYk0k2'],['bridge','general-bridge']]){
    const reply=await send(station);
    assert.equal(reply.status,200);
    assert.equal(reply.headers.get('content-type'),'audio/mpeg');
    assert.deepEqual([...new Uint8Array(await reply.arrayBuffer())],[1,2,3]);
    assert.equal(provider.mock.calls.at(-1)!.arguments[0],'https://api.elevenlabs.io/v1/text-to-speech/'+voice);
  }
  assert.equal((await send('arbitrary-voice')).status,400);
  assert.equal(provider.mock.callCount(),5);
});

test('firing, weapons power and helm orders reach their respective officers',()=>{
  const context={ship:'K1'};
  for(const [line,expected] of [
    ['fire bank A at nine seconds','weapons'],['hold fire','weapons'],['weapons status','weapons'],
    ['send four units to weapons','power'],['power report','power'],['face Vesper','navigator'],
    ['burn for four seconds','navigator'],['how far is Vesper?','navigator'],['commit orders','bridge']
  ]){
    assert.equal(orderStation(line,directInstruction(line,context)??[]),expected);
  }
  assert.equal(orderStation('make that six',[{action:'fire',at:6}]),'weapons');
  assert.equal(orderStation('make that six',[{action:'burn',value:6}]),'navigator');
  assert.equal(orderStation('repeat last transmission'),'comms');
});

test('radio waits for a local English voice, reads the original hail, and cancels cleanly',async t=>{
  const {speakRadio}=await import('../ui/crew-audio.ts');
  const events=new EventTarget();
  const voices=[{lang:'en-US',localService:false}],clips:{text:string;voice?:unknown}[]=[];
  let cancels=0;
  const synth=Object.assign(events,{getVoices:()=>voices,speak:(line:{text:string})=>clips.push(line),cancel:()=>cancels++});
  const globals={window:{speechSynthesis:synth},SpeechSynthesisUtterance:class {text:string;constructor(text:string){this.text=text;}}};
  for(const [key,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else Reflect.deleteProperty(globalThis,key);});
  }
  let finished=0;
  const stop=speakRadio('Nice parking, captain.',error=>{assert.equal(error,undefined);finished++;});
  assert.equal(clips.length,0);
  voices.push({lang:'en_US',localService:true});events.dispatchEvent(new Event('voiceschanged'));
  assert.equal(clips[0].text,'Nice parking, captain.');assert.equal(clips[0].voice,voices[1]);
  events.dispatchEvent(new Event('voiceschanged'));assert.equal(clips.length,1);
  stop();stop();assert.equal(finished,1);assert.equal(cancels,1);
});

test('a native voice that ends silently plays the recorded hail through the offline radio',async t=>{
  const {speakRadio}=await import('../ui/crew-audio.ts');
  const synth=Object.assign(new EventTarget(),{getVoices:()=>[{lang:'en-US',localService:true}],
    speak:(line:SpeechSynthesisUtterance)=>line.onend?.call(line,{} as SpeechSynthesisEvent),cancel:()=>{}});
  for(const [key,value] of Object.entries({window:{speechSynthesis:synth},SpeechSynthesisUtterance:class {}})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else Reflect.deleteProperty(globalThis,key);});
  }
  const hail='Nice parking, captain.',events:string[]=[];
  await new Promise<void>(resolve=>{
    speakRadio(hail,(error,completed)=>{assert.equal(error,undefined);assert.ok(completed);events.push('complete');resolve();},
      ()=>events.push('playing'),'rival',async(text,signal,onAir,speaker)=>{
        assert.equal(text,hail);assert.equal(signal.aborted,false);assert.equal(speaker,'rival');onAir();
      });
  });
  assert.deepEqual(events,['playing','complete']);
});

test('the bundled radio voice produces audible English speech on device',async()=>{
  const {synthesizeRadio}=await import('../ui/radio-synthesis.ts');
  const module=await WebAssembly.compile(await readFile(new URL(import.meta.resolve('@echogarden/flite-wasi'))));
  const text='Still flailing about, Kestrel? Nice parking, captain.';
  const wave=await synthesizeRadio(module,text);
  const view=new DataView(wave),samples=new Int16Array(wave,44);
  assert.equal(new TextDecoder().decode(new Uint8Array(wave,0,4)),'RIFF');
  assert.ok(samples.length>view.getUint32(24,true)*1.5);
  assert.ok(samples.some(s=>Math.abs(s)>1500));
  assert.notDeepEqual(wave,await synthesizeRadio(module,text,'comms'));
});

test('crew playback waits for each officer, supports gesture retry, and cancels the remaining queue',async t=>{
  const {playCrewReports}=await import('../ui/crew-audio.ts');
  const sent:string[]=[],clips:TestAudio[]=[];
  let blocked=true;
  class TestAudio {
    src='';onended:(()=>void)|null=null;onerror:(()=>void)|null=null;
    constructor(){clips.push(this);}
    async play(){if(blocked)throw new DOMException('Gesture required','NotAllowedError');}
    pause(){}
  }
  const original=Object.getOwnPropertyDescriptor(globalThis,'Audio');
  Object.defineProperty(globalThis,'Audio',{configurable:true,value:TestAudio});
  t.after(()=>{if(original)Object.defineProperty(globalThis,'Audio',original);else Reflect.deleteProperty(globalThis,'Audio');});
  t.mock.method(globalThis,'fetch',async(_url:string,options:RequestInit)=>{
    sent.push(JSON.parse(String(options.body)).station);
    return {ok:true,blob:async()=>new Blob(['audio'])};
  });
  const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
  const retry:{current:(()=>void)|null}={current:null};
  const speaking:number[]=[];let completed=0;
  const stop=playCrewReports([{station:'power',text:'Engineering.'},{station:'navigator',text:'Navigation.'},{station:'weapons',text:'Weapons.'}],{
    finished:()=>{completed++;},speaking:i=>speaking.push(i),retry:play=>{retry.current=play;},unavailable:()=>assert.fail('unexpected audio failure')
  });
  await tick();
  assert.deepEqual(sent,['power']);
  assert.ok(retry.current);
  blocked=false;retry.current();await tick();
  assert.deepEqual(sent,['power']);
  clips[0].onended!();await tick();
  assert.deepEqual(sent,['power','navigator']);
  clips[1].onended!();await tick();
  assert.deepEqual(sent,['power','navigator','weapons']);
  assert.equal(completed,0);
  clips[2].onended!();
  assert.equal(completed,1);
  assert.deepEqual(speaking,[0,1,2,-1]);
  stop();

  const cancel=playCrewReports([{station:'power',text:'First.'},{station:'weapons',text:'Second.'}],{
    finished:()=>assert.fail('Cancelled advice advanced the replay'),speaking:()=>{},retry:()=>{},unavailable:()=>assert.fail()
  });
  await tick();cancel();
  assert.equal(clips.at(-1)!.onended,null);
  assert.deepEqual(sent,['power','navigator','weapons','power']);
});
