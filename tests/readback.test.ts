import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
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
  for(const [station,voice] of [['power','TLS15X9bCEDl1vGoUK57'],['weapons','Xh5OictnmgRO4dff7pLm'],['navigator','R1LhBz1HkGC0EKSMHe1z'],['bridge','general-bridge']]){
    const reply=await send(station);
    assert.equal(reply.status,200);
    assert.equal(reply.headers.get('content-type'),'audio/mpeg');
    assert.deepEqual([...new Uint8Array(await reply.arrayBuffer())],[1,2,3]);
    assert.equal(provider.mock.calls.at(-1)!.arguments[0],'https://api.elevenlabs.io/v1/text-to-speech/'+voice);
  }
  assert.equal((await send('arbitrary-voice')).status,400);
  assert.equal(provider.mock.callCount(),4);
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
