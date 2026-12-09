import test from 'node:test';
import assert from 'node:assert/strict';
import {unpackFlight} from '../game/archive.ts';
import type {FlightRecord} from '../game/archive.ts';
import {officerReview} from '../game/after-action.ts';
import {radioQuery} from '../game/bridge.ts';
import {budgets,captainPrompt,classicSettings,cleanTransmission,efforts,fleetCandidates,recordedHail} from '../game/captain.ts';
import type {CaptainSettings,SealedTurn} from '../game/captain.ts';
import {scenarios} from '../game/catalog.ts';
import {resolve} from '../game/combat.ts';
import {stateHash} from '../game/record.ts';
import {createGame,defaultOrders,defaults,validOrders} from '../game/state.ts';
import {ChromeCaptain} from '../ui/chrome-captain.ts';
import type {LanguageModelAPI} from '../ui/chrome-model.ts';

const settings:CaptainSettings={...classicSettings,enabled:true};
type Session=Awaited<ReturnType<LanguageModelAPI['create']>>;
function fakeModel(reply='{"plan":"press","transmission":"Nice paint. Shame about the pilot."}'){
  const calls={create:0,clones:0,destroyed:0,baseDestroyed:0,prompt:'',schema:{} as Record<string,unknown>};
  const session:Session={
    async clone(){calls.clones++;return {...session,destroy(){calls.destroyed++;}};},
    async prompt(input,options){assert.equal(typeof input,'string');calls.prompt=String(input);calls.schema=options.responseConstraint as Record<string,unknown>;return reply;},
    destroy(){calls.baseDestroyed++;}
  };
  const api:LanguageModelAPI={
    async availability(){return 'available';},async create(){calls.create++;return session;}
  };
  return {api,calls,session,runtime:new ChromeCaptain(api,()=>{})};
}

test('every skill and effort produces distinct, legal whole-fleet options in all six solo missions',()=>{
  for(const scenario of scenarios){
    let s=createGame({...defaults(scenario.id),count:4});
    for(let turn=0;turn<3&&!s.result;turn++){
      const before=structuredClone(s);
      for(const skill of ['cadet','captain','admiral'] as const){
        for(const effort of efforts){
          const cards=fleetCandidates(s,skill,effort);
          assert.ok(cards.length>=2&&cards.length<=budgets[effort].choices);
          assert.equal(new Set(cards.map(c=>JSON.stringify(c.orders))).size,cards.length);
          assert.ok(cards.every(c=>c.weight>0&&validOrders(s,1,c.orders)));
          if(effort==='thorough')assert.match(cards[0].brief,/charged-bank windows/);
        }
      }
      assert.deepEqual(s,before);
      s=resolve(s,defaultOrders(s,0),fleetCandidates(s,'admiral','balanced')[1].orders).state;
    }
  }
});

test('skill changes the orders and higher effort compares more options and forecasts',()=>{
  const s=createGame(defaults());
  const cadet=fleetCandidates(s,'cadet','quick'),admiral=fleetCandidates(s,'admiral','thorough');
  assert.equal(cadet.length,3);assert.equal(fleetCandidates(s,'captain','balanced').length,5);assert.equal(admiral.length,7);
  assert.notDeepEqual(cadet[0].orders,admiral[0].orders);
  assert.doesNotMatch(cadet[0].brief,/projected range|charged-bank/);
});

test('the captain sees game-owned identifiers, visible observations and only public events',()=>{
  const s=createGame(defaults()),last=resolve(s,defaultOrders(s,0),defaultOrders(s,1)).replay;
  s.ships[0].fit.name='PRIVATE BLUEPRINT';s.ships[0].fuel=6612345;s.rng=123456789;
  last.events[0].text='PRIVATE EVENT TEXT';
  const text=captainPrompt(s,'captain',fleetCandidates(s,'captain','balanced'),true,last);
  assert.doesNotMatch(text,/PRIVATE|6612345|123456789|731160/);
  assert.match(text,/K1/);assert.match(text,/open-channel/);
});

test('Chrome chooses a validated option from fresh sessions and the radio can be silenced independently',async()=>{
  const s=createGame(defaults()),{runtime,calls}=fakeModel();
  await runtime.inspect();assert.equal(calls.create,0);
  runtime.prepare(true);
  const choice=await runtime.choose(s,'admiral',settings);
  assert.equal(choice.captain.source,'chrome');assert.equal(choice.captain.plan,'press');
  assert.equal(choice.captain.radio?.text,'Nice paint. Shame about the pilot.');
  assert.deepEqual(choice.orders,fleetCandidates(s,'admiral','balanced').find(c=>c.id==='press')!.orders);
  assert.deepEqual(calls.schema.required,['plan','transmission']);
  const quiet=await runtime.choose(s,'cadet',{...settings,radio:false});
  assert.equal(quiet.captain.radio,undefined);
  assert.deepEqual(calls.schema.required,['plan']);assert.match(calls.prompt,/radio silence/);
  runtime.release();assert.equal(calls.create,1);assert.equal(calls.clones,2);assert.equal(calls.destroyed,2);assert.equal(calls.baseDestroyed,1);
});

test('repeat positions can offer different tie breakers without changing the combat seed',async()=>{
  const s=createGame(defaults()),seed=s.rng,{runtime,calls}=fakeModel();
  await runtime.inspect();runtime.prepare(true);
  await runtime.choose(s,'admiral',settings,undefined,()=>0);
  assert.match(calls.prompt,/preference this turn is standard/);
  await runtime.choose(s,'admiral',settings,undefined,()=>.999);
  assert.match(calls.prompt,/preference this turn is objective/);
  assert.equal(s.rng,seed);runtime.release();
});

test('rejected, malformed or unknown choices and absent models use valid local orders',async()=>{
  const s=createGame(defaults());
  for(const reply of ['unparseable','{"plan":"launch-everything"}','null']){
    const {runtime}=fakeModel(reply);await runtime.inspect();runtime.prepare(true);
    const c=await runtime.choose(s,'captain',settings);
    assert.equal(c.captain.source,'reserve');assert.ok(validOrders(s,1,c.orders));runtime.release();
  }
  const missing=new ChromeCaptain(undefined,()=>{});await missing.inspect();missing.prepare(true);
  assert.equal(missing.status.phase,'unavailable');
  const c=await missing.choose(s,'captain',settings);
  assert.equal(c.captain.source,'reserve');assert.ok(c.captain.radio?.text);
  const {runtime}=fakeModel('{"plan":"guard","transmission":"<img>"}');await runtime.inspect();runtime.prepare(true);
  const safe=await runtime.choose(s,'captain',settings);assert.equal(safe.captain.source,'chrome');assert.doesNotMatch(safe.captain.radio!.text,/img/);
});

test('download requires a gesture, warmup is shared, and an aborted creation releases its eventual session',async()=>{
  const {runtime,api,session,calls}=fakeModel();
  api.availability=async()=>'downloadable';
  let finish!:(session:Session)=>void;
  api.create=options=>{calls.create++;options.monitor({addEventListener:(_,callback)=>callback({loaded:.4,total:1} as ProgressEvent)});
    return new Promise(resolve=>{finish=resolve;});};
  await runtime.inspect();runtime.prepare(false);assert.equal(calls.create,0);
  runtime.prepare(true);runtime.prepare(true);assert.equal(calls.create,1);assert.equal(runtime.status.progress,40);
  runtime.release();finish(session);await Promise.resolve();
  assert.equal(calls.baseDestroyed,1);assert.equal(runtime.status.phase,'downloadable');
});

test('a native clone that outlives the deadline cannot hold the turn or overwrite the reserve plan',async()=>{
  const {runtime,session,calls}=fakeModel();let finish!:(value:Session)=>void;
  session.clone=()=>new Promise(resolve=>{finish=resolve;});
  await runtime.inspect();runtime.prepare(true);
  const s=createGame(defaults()),out=await runtime.choose(s,'captain',settings,undefined,()=>.5,8);
  assert.equal(out.captain.source,'reserve');assert.ok(validOrders(s,1,out.orders));
  finish({...session,destroy(){calls.destroyed++;}});await Promise.resolve();
  assert.equal(calls.destroyed,1);assert.equal(calls.prompt,'');runtime.release();
});

test('sealed and completed radio turns round-trip exactly without a model; the officer cites the recording',async()=>{
  const config=defaults(),start=createGame(config),left=defaultOrders(start,0),{runtime}=fakeModel();await runtime.inspect();runtime.prepare(true);
  const {orders:right,captain}=await runtime.choose(start,config.skill,settings);runtime.release();
  const pending:SealedTurn={checksum:stateHash(start),turn:1,orders:[left,right],captain};
  const raw:FlightRecord={version:2,mode:'solo',config,captain:settings,turns:[],
    checkpoint:{state:start,side:0,hidden:false,drafts:null,first:null,pending}};
  const recovered=unpackFlight(JSON.parse(JSON.stringify(raw))).checkpoint.pending!;
  assert.deepEqual(recovered,pending);
  const {replay,state}=resolve(start,...recovered.orders);replay.captain=recovered.captain;
  const finished={...raw,turns:[{orders:pending.orders,replay}],checkpoint:{...raw.checkpoint,state,pending:undefined}};
  const loaded=unpackFlight(JSON.parse(JSON.stringify(finished)));
  assert.deepEqual(loaded.turns[0],JSON.parse(JSON.stringify(finished.turns[0])));assert.deepEqual(loaded.captain,settings);
  assert.equal(loaded.turns[0].replay.checksum,resolve(start,left,right).replay.checksum);
  assert.match(officerReview([replay],0,state.ships).find(r=>r.station==='comms')!.text,/Turn 1 .*R1/);
  assert.ok(radioQuery('repeat last transmission'));
  assert.throws(()=>unpackFlight({...raw,mode:'local'}),/opponent settings/);
  assert.throws(()=>unpackFlight({...raw,checkpoint:{...raw.checkpoint,pending:{...pending,checksum:'stale'}}}),/sealed/);
  const altered=structuredClone(finished);altered.turns[0].replay.captain!.radio!.from='K1';
  assert.throws(()=>unpackFlight(altered),/captain recording/);
  const quoted=structuredClone(finished);
  quoted.turns[0].replay.captain!.radio!.text='My grandma flies better. "';
  const saved=unpackFlight(quoted).turns[0].replay;
  assert.equal(recordedHail(saved)?.text,'My grandma flies better.');
  assert.equal(saved.captain!.radio!.text,quoted.turns[0].replay.captain!.radio!.text);
});

test('radio dialogue sheds stray quotes and preserves quoted words inside a hail',()=>{
  assert.equal(cleanTransmission('My grandma flies better. "'),'My grandma flies better.');
  assert.equal(cleanTransmission('“Nice paint.”'),'Nice paint.');
  assert.equal(cleanTransmission('You call that "flying"'),'You call that "flying"');
  assert.equal(cleanTransmission('They called it “art”'),'They called it “art”');
  assert.equal(cleanTransmission('"<script>"'),undefined);
});
