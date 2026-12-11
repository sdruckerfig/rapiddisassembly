import test from 'node:test';
import assert from 'node:assert/strict';
import {bankChargePercent} from '../game/catalog.ts';
import {bankReadiness,burnSummary,cargoOutcome,defaultPlan,liveObjective} from '../game/turn-plan.ts';
import {describeMoment,replayHighlights} from '../game/duel-coach.ts';
import {bridgeBriefing,crewReply} from '../game/bridge-crew.ts';
import {applyInstructions,directInstruction} from '../game/bridge.ts';
import {computer,firingEnvelope,resolve,sector} from '../game/combat.ts';
import {createGame,defaultOrders,defaults} from '../game/state.ts';
import type {Event,Replay} from '../game/state.ts';
import {turningPoint} from '../game/turning-point.ts';
import {openPractice} from '../game/practice.ts';

test('crew, orders and simulation agree on stored and allocated readiness',()=>{
  const state=createGame(defaults()),ship=state.ships[0],orders=defaultOrders(state,0);
  const order=orders[ship.id],facts=bridgeBriefing(state,0,ship,orders);
  const resolved=resolve(state,orders,computer(state,1,'captain'));
  assert.match(crewReply('weapons','Which banks are ready?',facts),/All banks empty now.*banks A and B will be ready/);
  assert.deepEqual(bankReadiness(ship,order).map(b=>b.projectedPercent),
    resolved.replay.frames[0].ships[0].systems!.charges.map((charge,i)=>bankChargePercent(ship.fit.mounts[i].type,charge)));
  const frame=resolved.replay.frames[0];
  assert.equal(bridgeBriefing(state,0,ship,orders,frame,resolved.replay).draft,undefined);
  assert.equal(burnSummary(ship,order),'Coasting · 0 s burn');
  assert.ok(defaultPlan(state,ship,order));
  assert.ok(!defaultPlan(state,ship,{...order,second:1}));
  assert.match(burnSummary(ship,{...order,duration:4}),/4 s burn/);
  assert.match(burnSummary(ship,{...order,next:{heading:0,start:6,duration:2,throttle:1}}),/2 s burn at \+6/);
});

test('named seeker directives use the correct magazine and target',()=>{
  const state=createGame(defaults('dogfight')),orders=defaultOrders(state,0),ctx={ship:'K1'};
  const target=state.ships.find(h=>h.id==='R2')!;
  const actions=directInstruction('Launch a seeker at '+target.fit.name,ctx)!;
  const out=applyInstructions(state,0,orders,ctx,actions);
  assert.equal(out.orders.K1.special,'seekers');assert.equal(out.orders.K1.target,'R2');
  assert.deepEqual(out.orders.K2,orders.K2);
});

test('bow-right sectors give the same arc and range decisions for standard and all-aspect banks',()=>{
  for(let i=0;i<8;i++){
    const s=sector(0,-(i+.5)*Math.PI/4);
    assert.equal(s,i);
    assert.equal(firingEnvelope({type:'phaser',mask:1<<i},s,10500),'Can bear');
    assert.equal(firingEnvelope({type:'phaser',mask:1<<i},(s+1)%8,10500),'Outside arc');
    assert.equal(firingEnvelope({type:'phaser',mask:255},s,10501),'Beyond range');
    assert.equal(firingEnvelope({type:'plasma',mask:0},s,14000),'Can bear');
  }
});

test('turning point links the actual projectile, open facing and lethal hit',()=>{
  const e=(t:number,kind:Event['kind'],text:string,extra:Partial<Event>={}):Event=>({t,kind,text,from:'K1',to:'R1',...extra});
  const events=[e(0,'launch','Seeker away',{contactId:'c1'}),e(.25,'launch','Seeker away',{contactId:'c2'}),
    e(1,'hit','Photon · sector 8 absorbed 12 · hull −10',{arc:7,shieldOpened:true}),
    e(1.25,'hit','Phaser · sector 3 absorbed 9 · hull −3',{arc:2,shieldOpened:true}),
    e(2,'hit','seekers · sector 8 absorbed 0 · hull −19',{arc:7,contactId:'c1'}),e(2,'system','Drive damaged'),e(2,'destroy','Vesper lost')];
  const replay:Replay={turn:1,checksum:'fixture',frames:[],events};
  assert.deepEqual(turningPoint(replay).map(b=>b.index),[0,2,4]);
  const old={...replay,events:events.map(({contactId,shieldOpened,...e})=>e)};
  assert.deepEqual(turningPoint(old).map(b=>b.index),[2,4]);
  assert.deepEqual(turningPoint({...replay,events:[]}),[]);
  assert.equal(turningPoint({...replay,events:[e(9,'withdraw','Wayfarer withdrew') ]})[0].label,'Wayfarer withdrew');
});

test('turn practice reconstructs the start and reuses sealed orders from either side without saving the branch',async()=>{
  const config=defaults(),start=createGame(config),a=defaultOrders(start,0),b=computer(start,1,'captain');
  const first=resolve(start,a,b),c=defaultOrders(first.state,0),d=computer(first.state,1,'admiral'),second=resolve(first.state,c,d);
  const entries=[{orders:[a,b] as [typeof a,typeof b],replay:first.replay},{orders:[c,d] as [typeof c,typeof d],replay:second.replay}];
  const before=structuredClone(entries);
  for(const side of [0,1] as const){
    const source=await openPractice(config,2,side,n=>entries[n-1]);
    assert.deepEqual(source.state,first.state);
    assert.equal((await source.simulate(source.orders)).checksum,second.replay.checksum);
    const id=Object.keys(source.orders)[0],changed={...source.orders,[id]:{...source.orders[id],start:0,duration:9,throttle:1}};
    const result=await source.simulate(changed),expected=resolve(first.state,side===0?changed:c,side===1?changed:d);
    assert.equal(result.checksum,expected.replay.checksum);
    assert.notEqual(result.checksum,second.replay.checksum);
  }
  assert.deepEqual(entries,before);
  await assert.rejects(openPractice(config,2,0,()=>undefined),/missing/);
  await assert.rejects(openPractice(config,1,0,()=>({...entries[0],replay:{...first.replay,checksum:'wrong'}})),/recorded result/);
});

test('commerce cues the first lost hold and distinguishes surviving, captured and destroyed cargo',()=>{
  const state=createGame(defaults('commerce'));
  const events:Event[]=[{t:2,kind:'hit',from:'K1',to:'R1',text:'Phaser · sector 8 absorbed 0 · hull −2'},
    {t:2,kind:'system',from:'K1',to:'R1',text:'Cargo hold lost · 6 intact'}];
  assert.deepEqual(replayHighlights(events,'K1'),[1]);
  assert.match(describeMoment(events[1],state.ships),/Wayfarer lost its first cargo hold. 6 of 7 remain/);
  state.ships[1].cargo=3;state.turn=10;
  assert.match(liveObjective(state,0),/3 of 7 holds intact · Final turn/);
  assert.equal(cargoOutcome(state),undefined);
  state.result={winner:1,score:[50,80],reason:'Commander conceded.'};
  assert.match(cargoOutcome(state)!,/ended the engagement with 3 of 7 cargo holds intact/);
  state.result.reason='The mission clock has expired.';
  assert.match(cargoOutcome(state)!,/cleared the route with 3 of 7 cargo holds intact/);
  state.ships[1].side=0;assert.match(cargoOutcome(state)!,/was captured/);
  state.ships[1].status='wreck';assert.match(cargoOutcome(state)!,/was lost with its cargo/);
});
