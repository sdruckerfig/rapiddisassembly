import test from 'node:test';
import assert from 'node:assert/strict';
import {applyInstructions,directInstruction} from '../game/bridge.ts';
import {bridgeSchema,readBridgeReply} from '../game/bridge-language.ts';
import {createGame,defaultOrders,defaults} from '../game/state.ts';
import {bridgeBriefing} from '../game/bridge-crew.ts';
import {ChromeBridge,directiveContext,exactChromeDirective} from '../ui/chrome-bridge.ts';
import type {LanguageModelAPI} from '../ui/chrome-model.ts';

type Session=Awaited<ReturnType<LanguageModelAPI['create']>>;
function modelForBridge(audio:boolean,reply:(input:Parameters<Session['prompt']>[0],schema:object)=>string){
  let starts=0,closed=0;
  const session:Session={
    async clone(){return {...session,destroy(){closed++;}};},
    async prompt(input,options){return reply(input,options.responseConstraint);},
    destroy(){closed++;}
  };
  const api:LanguageModelAPI={
    async availability(options){return options.expectedInputs.some(x=>x.type==='audio')&&!audio?'unavailable':'available';},
    async create(){starts++;return session;}
  };
  return {bridge:new ChromeBridge(api,()=>{}),counts:()=>({starts,closed})};
}

test('an officer conversation carries its history and exposes only a spoken reply',async()=>{
  const state=createGame(defaults()),orders=defaultOrders(state,0),original=structuredClone(orders);
  const facts=bridgeBriefing(state,0,state.ships[0],orders);
  const {bridge}=modelForBridge(false,(input,schema)=>{
    assert.match(String(input),/Engineer aboard Kestrel/);assert.match(String(input),/We were discussing reactor output/);
    assert.deepEqual(Object.keys((schema as {properties:object}).properties),['reply']);
    return '{"reply":"All power is accounted for, Captain.","orders":[{"action":"coast"}]}';
  });
  await bridge.inspect();bridge.prepare(true);
  const answer=await bridge.converse('power',facts,'How much is left?',[{who:'You',text:'We were discussing reactor output.'}],new AbortController().signal);
  assert.equal(answer,'All power is accounted for, Captain.');assert.deepEqual(orders,original);bridge.release();
});

test('local speech is transcribed separately and free-form directives stage one validated draft',async()=>{
  const state=createGame(defaults('dogfight')),orders=defaultOrders(state,0),saved=structuredClone(orders);
  const audio=new Blob(['sample'],{type:'audio/wav'}),words='Let K2 drift with its guns silent.';
  const {bridge,counts}=modelForBridge(true,(input,schema)=>{
    if(typeof input!=='string'){
      assert.deepEqual(input[0].content[1],{type:'audio',value:audio});
      return JSON.stringify({transcript:words});
    }
    assert.equal(schema,bridgeSchema);
    assert.ok(input.includes(words));assert.ok(input.includes('"selected":"K1"'));
    return '{"orders":[{"ship":"K2","action":"coast"},{"ship":"K2","action":"hold"}]}';
  });
  await bridge.inspect();assert.equal(bridge.supportsAudio,true);assert.equal(counts().starts,0);
  bridge.prepare(true);
  const signal=new AbortController().signal,transcript=await bridge.transcribe(audio,signal);
  const context={ship:'K1'};
  assert.equal(directInstruction(transcript,context),null);
  const reply=await bridge.interpret(state,0,orders,context,transcript,[],signal);
  const draft=applyInstructions(state,0,orders,context,reply.orders);
  assert.deepEqual(orders,saved);assert.deepEqual(draft.orders.K1,orders.K1);
  assert.equal(draft.orders.K2.duration,0);assert.equal(draft.orders.K2.trigger,'hold');
  assert.match(draft.reply,/hold fire/);assert.equal(state.turn,1);
  bridge.release();assert.deepEqual(counts(),{starts:1,closed:3});
});

test('text-only Chrome can interpret directives for the active player and clarify an ambiguous request',async()=>{
  const state=createGame(defaults('dogfight')),orders=defaultOrders(state,1);
  const context=directiveContext(state,1,orders,{ship:'R1'},'Have the other ship slow down',[]);
  assert.ok(context.friendlies.every(h=>h.id.startsWith('R')));
  assert.ok(context.contacts.every(h=>h.id.startsWith('K')));
  const {bridge}=modelForBridge(false,()=>'{"orders":[],"question":"Which ship?"}');
  await bridge.inspect();assert.equal(bridge.supportsAudio,false);bridge.prepare(true);
  assert.deepEqual(await bridge.interpret(state,1,orders,{ship:'R1'},context.utterance,[],new AbortController().signal),{orders:[],question:'Which ship?'});
  bridge.release();
});

test('an exact clause survives a mixed transmission and a later clarification stages nothing',async()=>{
  const state=createGame(defaults()),orders=defaultOrders(state,0),address={ship:'K1'};
  orders.K1.duration=8;
  const {bridge}=modelForBridge(false,input=>{
    assert.equal(typeof input,'string');
    return /other one"$/i.test(String(input))?'{"orders":[],"question":"Which contact?"}':'{"orders":[{"action":"heading","value":30}]}';
  });
  await bridge.inspect();bridge.prepare(true);
  const signal=new AbortController().signal;
  const change=await bridge.interpret(state,0,orders,address,'Point the bow thirty degrees from zero and cut thrust',[],signal);
  const staged=applyInstructions(state,0,orders,address,change.orders);
  assert.equal(Math.round(staged.orders.K1.heading*180/Math.PI),30);assert.equal(staged.orders.K1.duration,0);
  const question=await bridge.interpret(state,0,orders,address,'Cut thrust and how about the other one',[],signal);
  assert.deepEqual(question,{orders:[],question:'Which contact?'});assert.equal(orders.K1.duration,8);
  bridge.release();
});

test('relative contacts use fleet ranges and conditional transmissions keep their meaning',async()=>{
  const state=createGame(defaults('dogfight')),orders=defaultOrders(state,0),address={ship:'K1'};
  const own=state.ships.find(h=>h.id==='K1')!,target=state.ships.find(h=>h.id==='R2')!;
  target.x=own.x+3;target.y=own.y+4;
  const nearest='Face the nearest contact',condition='If they get closer then cut thrust';
  assert.equal(exactChromeDirective(nearest,address),null);
  assert.deepEqual(exactChromeDirective('Face R2',address),[{action:'face',target:'r2'}]);
  const {bridge}=modelForBridge(false,input=>{
    const prompt=String(input);
    if(prompt.endsWith(JSON.stringify(condition)))return '{"orders":[],"question":"At what time should we cut thrust?"}';
    assert.ok(prompt.endsWith(JSON.stringify(nearest)));assert.ok(prompt.includes('"rangeFromSelectedMeters":5}'));
    return '{"orders":[{"action":"face","target":"R2"}]}';
  });
  await bridge.inspect();bridge.prepare(true);
  const signal=new AbortController().signal;
  const result=await bridge.interpret(state,0,orders,address,nearest,[],signal);
  assert.equal(applyInstructions(state,0,orders,address,result.orders).orders.K1.target,'R2');
  const answer=await bridge.interpret(state,0,orders,address,condition,[],signal);
  assert.equal(answer.orders.length,0);assert.match(answer.question??'',/what time/i);
  bridge.release();
});

test('malformed directives, invented contacts and partial orders cannot change or commit a turn',()=>{
  const state=createGame(defaults()),orders=defaultOrders(state,0),saved=structuredClone(orders);
  for(const value of [{orders:[{action:'commit'}]},{orders:[{action:'burn',value:'four'}]},{orders:Array(13).fill({action:'coast'})}]){
    assert.throws(()=>readBridgeReply(value));
  }
  const tentative=readBridgeReply({orders:[{action:'coast'}],question:'Which ship?'});
  assert.deepEqual(tentative.orders,[]);
  for(const action of [{action:'face',target:'unknown'},{action:'heading',ship:'R1',value:5},{action:'shields',value:999}]){
    const decoded=readBridgeReply({orders:[{action:'coast'},action]});
    assert.throws(()=>applyInstructions(state,0,orders,{ship:'K1'},decoded.orders));
  }
  assert.deepEqual(orders,saved);assert.equal(state.turn,1);
});
