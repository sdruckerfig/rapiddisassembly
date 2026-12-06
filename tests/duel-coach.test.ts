import assert from 'node:assert/strict';
import test from 'node:test';
import {unpackFlight} from '../game/archive.ts';
import {computer,resolve} from '../game/combat.ts';
import {defensiveFacing,describeMoment,replayHighlights} from '../game/duel-coach.ts';
import {createGame,defaultOrders,defaults} from '../game/state.ts';
import type {Config,Event} from '../game/state.ts';

test('shield exercise previews a facing that takes the incoming shot in the actual replay',()=>{
  const config:Config={...defaults(),exercise:'shield'};
  const state=createGame(config);
  const [ship,target]=state.ships;
  const facing=defensiveFacing(ship,target);
  assert.ok(facing);
  const right=computer(state,1,'captain');
  const face=defaultOrders(state,0);
  const attack=resolve(state,face,right);
  const defend=defaultOrders(state,0);
  Object.assign(defend[ship.id],{heading:facing.heading,focus:facing.index});
  const defense=resolve(state,defend,right);
  const firstHit=defense.replay.events.find(e=>e.kind==='hit'&&e.to===ship.id);
  assert.ok(firstHit);
  assert.equal(firstHit.arc,facing.index);
  assert.match(describeMoment(firstHit,state.ships),/sector 2 absorbed 12/);
  assert.ok(defense.state.ships[0].hp>attack.state.ships[0].hp);
  assert.deepEqual(unpackFlight({version:2,config,mode:'solo',turns:[{orders:[defend,right],replay:defense.replay}],
    checkpoint:{state:defense.state,side:0,drafts:null,first:null,hidden:false}}).checkpoint.state,defense.state);
  const standard=createGame(defaults());
  assert.equal(defensiveFacing(standard.ships[0],standard.ships[1]),null);
});

test('the impactful shield hit wins the caption at a shared timestamp',()=>{
  const [ship,target]=createGame(defaults()).ships;
  const events:Event[]=[
    {t:0,kind:'launch',from:ship.id,to:target.id,text:'Seeker away'},
    {t:6,kind:'intercept',from:target.id,to:ship.id,text:'Defensive belt intercepted seekers'},
    {t:9,kind:'hit',from:target.id,to:ship.id,text:'Phaser · sector 2 absorbed 12 · hull −3',arc:1},
    {t:9,kind:'system',from:target.id,to:ship.id,text:'Maneuver drive damaged'},
    {t:9,kind:'hit',from:target.id,to:ship.id,text:'Photon bank · sector 2 absorbed 0 · hull −18',arc:1}
  ];
  assert.deepEqual(replayHighlights(events,ship.id),[0,1,2]);
  assert.match(describeMoment(events[1],[ship,target]),/Vesper intercepted Kestrel/);
  assert.match(describeMoment(events[2],[ship,target]),/Kestrel’s sector 2 absorbed 12 damage from Vesper/);
});
