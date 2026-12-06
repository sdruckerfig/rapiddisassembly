import test from 'node:test';
import assert from 'node:assert/strict';
import {standard,validBlueprint} from '../game/catalog.ts';
import type {Weapon} from '../game/catalog.ts';
import {createGame,defaultOrders,defaults} from '../game/state.ts';
import {applyInstructions,directInstruction} from '../game/bridge.ts';
import {resolve} from '../game/combat.ts';
import {unpackFlight} from '../game/archive.ts';
import type {RecordedTurn} from '../game/archive.ts';

function duel(type:Weapon){
  const config=defaults(),attacker=standard(),defender=standard(3,5,'Vesper');
  attacker.mounts=[{type,mask:255}];defender.units.belt=0;
  assert.ok(validBlueprint(attacker));
  config.fleets=[[attacker],[defender]];
  return {config,state:createGame(config)};
}
test('named bridge orders select installed kinetic and missile banks',()=>{
  for(const [type,phrase,time] of [
    ['railgun','fire the railgun at second six',6],['missile','launch missiles at Vesper at three seconds',3],
    ['buster','launch a buster at Vesper',9]
  ] as const){
    const {state}=duel(type),ctx={ship:'K1'},cmd=directInstruction(phrase,ctx)!;
    const answer=applyInstructions(state,0,defaultOrders(state,0),ctx,cmd);
    assert.deepEqual(answer.orders.K1.banks?.[0],{target:'R1',trigger:'time',second:time,range:6000});
  }
});
test('railgun resolves a direct kinetic hit on the firing tick',()=>{
  const {state}=duel('railgun'),left=defaultOrders(state,0),right=defaultOrders(state,1);
  right.R1.trigger='hold';left.K1.second=2;
  const {replay}=resolve(state,left,right);
  assert.ok(replay.events.some(e=>e.t===2&&e.weapon==='railgun'&&e.kind==='hit'&&e.mount===0));
  assert.ok(replay.frames.every(f=>!f.contacts.length));
});
for(const type of ['missile','buster'] as const)test(type+' charges, crosses the turn boundary and hits on contact in an archived match',()=>{
  const setup=duel(type),turns:RecordedTurn[]=[];
  let state=setup.state;
  for(let turn=1;turn<=(type==='buster'?4:2);turn++){
    const left=defaultOrders(state,0),right=defaultOrders(state,1);
    right.R1.trigger='hold';left.K1.second=16;
    if(turn===(type==='buster'?4:2))left.K1.trigger='hold';
    const out=resolve(state,left,right);
    turns.push({orders:[left,right],replay:out.replay});state=out.state;
  }
  const launchTurn=turns.at(-2)!.replay,impactTurn=turns.at(-1)!.replay;
  assert.ok(launchTurn.events.some(e=>e.kind==='launch'&&e.t===16&&e.mount===0));
  assert.ok(!launchTurn.events.some(e=>e.kind==='hit'));
  assert.equal(launchTurn.frames.at(-1)!.contacts[0]?.kind,type);
  assert.ok(impactTurn.frames.some(f=>f.contacts[0]?.kind===type));
  const impact=impactTurn.events.find(e=>e.kind==='hit')!;
  assert.ok(impact.impactFrom);assert.ok(impactTurn.frames.at(-1)!.ships[1].hp<impactTurn.frames[0].ships[1].hp);
  if(type==='buster'){
    assert.ok(turns.slice(0,2).every(turn=>turn.replay.events.some(e=>e.text==='Buster launcher · charging')));
    assert.equal(impact.t,4);assert.match(impact.text,/relativistic impact/);
  }
  const record={version:2,config:setup.config,mode:'solo',turns,checkpoint:{state,side:0,first:null,drafts:null,hidden:false}};
  assert.deepEqual(unpackFlight(JSON.parse(JSON.stringify(record))).checkpoint.state,state);
});
for(const type of ['missile','buster'] as const)test('powered defensive belts can intercept a '+type,()=>{
  const {state}=duel(type),left=defaultOrders(state,0),right=defaultOrders(state,1);
  state.ships[1].fit.units.belt=3;state.ships[0].charges[0]=type==='buster'?36:6;
  right.R1.trigger='hold';left.K1.second=1;
  const {replay}=resolve(state,left,right);
  assert.ok(replay.events.some(e=>e.kind==='intercept'&&e.text.includes(type)));
  assert.ok(!replay.events.some(e=>e.kind==='hit'));
});
