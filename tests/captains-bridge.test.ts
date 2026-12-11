import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hulls,standard} from '../game/catalog.ts';
import {addressFleetOrder,bridgeBriefing,crewInstrumentReading,crewQuestion,crewReply,powerReading} from '../game/bridge-crew.ts';
import type {CrewStation} from '../game/bridge-crew.ts';
import {applyInstructions,directInstruction} from '../game/bridge.ts';
import {createGame,defaultOrders,defaults} from '../game/state.ts';
import type {Frame,Replay} from '../game/state.ts';
import {bridgeLayout} from '../ui/bridge-layouts.ts';
import {bridgeCamera,bridgeProjection} from '../ui/director.ts';

test('every hull and the station has a distinct interior with four working station anchors',()=>{
  const ship=createGame(defaults()).ships[0],layouts=hulls.map((_,i)=>bridgeLayout({...ship,fit:standard(i)}));
  layouts.push(bridgeLayout({...ship,station:true}));
  assert.equal(new Set(layouts.map(d=>d.art)).size,7);
  assert.equal(new Set(layouts.map(d=>JSON.stringify(d.stations))).size,7);
  for(const deck of layouts){
    const [x,y,w,h]=deck.screen;
    assert.ok(x>0&&y>0&&w>50&&h>25&&x+w<100&&y+h<100);
    assert.deepEqual(Object.keys(deck.stations).sort(),['comms','navigator','power','weapons']);
    for(const [left,top] of Object.values(deck.stations))assert.ok(left>=0&&left<=100&&top>y+h*.9&&top<100);
    const image=readFileSync(new URL('../public/art/bridges/'+deck.art+'.webp',import.meta.url));
    assert.equal(image.toString('ascii',8,12),'WEBP');
  }
});

test('a fleet radio address edits the named friendly draft and preserves the ship at the helm',()=>{
  const state=createGame(defaults('dogfight')),draft=defaultOrders(state,0),aboard=state.ships[0];
  for(const text of ['Tell Lark to burn for four seconds','K2, burn for four seconds']){
    const routed=addressFleetOrder(text,state,0);
    assert.equal(routed.ship,'K2');
    const actions=directInstruction(routed.text,{ship:routed.ship!})!;
    const result=applyInstructions(state,0,draft,{ship:routed.ship!},actions);
    assert.equal(result.orders.K2.duration,4);assert.deepEqual(result.orders.K1,draft.K1);assert.equal(aboard.id,'K1');
  }
  assert.equal(addressFleetOrder('All ships, hold fire',state,0).ship,'fleet');
  assert.throws(()=>addressFleetOrder('Tell Vesper to hold fire',state,0),/unavailable/);
  state.ships[1].fit.name=aboard.fit.name;
  assert.throws(()=>addressFleetOrder('Kestrel, coast',state,0),/call sign/);
});

test('a crew report uses only the frame on screen, even for older replays and a changed fleet',()=>{
  const state=createGame(defaults()),vessel=state.ships[0],orders=defaultOrders(state,0);
  const frame:Frame={t:1,contacts:[],ships:state.ships.map(h=>({...h,burn:false}))};
  const record:Replay={turn:1,frames:[frame],events:[{t:11,kind:'hit',from:'R1',to:'K1',text:'Future damage'}],checksum:'test'};
  vessel.hp=0;vessel.status='wreck';state.turn=2;
  const facts=bridgeBriefing(state,0,vessel,orders,frame,record,{turn:2,from:'R1',text:'Future hail'});
  assert.equal(facts.hullPercent,100);assert.equal(facts.status,'active');assert.equal(facts.turn,1);
  assert.equal(facts.lastEvent,undefined);assert.equal(facts.hail,undefined);assert.equal(facts.draft,undefined);
  assert.equal(facts.reactorPower,undefined);assert.equal(facts.banks[0].chargePercent,undefined);
  assert.ok(!JSON.stringify(facts).includes('Future'));
  for(const station of ['navigator','power','weapons','comms'] as CrewStation[]){
    assert.ok(crewReply(station,crewQuestion(station),facts).length>10);
  }
  const unchanged=structuredClone(orders);
  assert.match(crewReply('navigator','Range to Vesper?',facts),/Vesper.*km/);
  assert.match(crewReply('navigator','Tell me more',facts,'Range to Vesper?'),/Vesper/);
  crewReply('power','Commit all orders',facts);
  assert.deepEqual(orders,unchanged);
});

test('engineering answers power questions and follow-ups from the current funded allocation',()=>{
  const state=createGame(defaults('dogfight')),vessel=state.ships[0],orders=defaultOrders(state,0);
  const facts=()=>bridgeBriefing(state,0,vessel,orders);
  Object.assign(orders[vessel.id],{drive:6,guns:18,shield:8});
  assert.match(powerReading('power','How much power did you say we put into weapons, and do we have any left over?',facts())!,/18 on weapons, 8 on shields and 0 unallocated/);
  orders[vessel.id].guns-=3;
  assert.match(powerReading('power','Any left over?',facts(),'What is the reactor output?')!,/15 on weapons, 8 on shields and 3 unallocated/);
  assert.equal(powerReading('navigator','How far to the nearest contact?',facts()),undefined);
});

test('the intercom takes roster and readiness from instruments and leaves open questions to the officer',()=>{
  const state=createGame(defaults('dogfight')),facts=bridgeBriefing(state,0,state.ships[1],defaultOrders(state,0));
  const roster=crewInstrumentReading('comms',crewQuestion('comms'),facts)!;
  assert.match(roster,/Kestrel \(K1, active\).*Lark \(K2, active\)/);assert.doesNotMatch(roster,/Vesper|Morrow/);
  for(const role of ['navigator','weapons','power'] as CrewStation[])assert.ok(crewInstrumentReading(role,crewQuestion(role),facts));
  assert.equal(crewInstrumentReading('power','How would you explain the reactor’s job to a new captain?',facts),undefined);
});

test('the forward view stays on the boarded ship and contact optics follow the replay target',()=>{
  const state=createGame(defaults('dogfight')),frame:Frame={t:4,ships:state.ships.map(h=>({...h,burn:false})),contacts:[]};
  const eye=frame.ships[0],target=frame.ships[2];eye.a=Math.PI/2;
  const forward=bridgeCamera(frame,'K1',target.id,false)!,tracked=bridgeCamera(frame,'K1',target.id,true)!;
  assert.equal(forward.eye.id,'K1');assert.equal(forward.bearing,eye.a);
  const center=bridgeProjection(tracked,target,800,300)!;
  assert.ok(Math.abs(center.x-400)<.001&&Math.abs(center.y-150)<.001);
  assert.equal(bridgeProjection(forward,{x:eye.x,y:eye.y-1000},800,300),undefined);
  target.status='away';assert.notEqual(bridgeCamera(frame,'K1',target.id,true)!.contact?.id,target.id);
});
