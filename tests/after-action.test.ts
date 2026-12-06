import assert from 'node:assert/strict';
import test from 'node:test';
import {officerReview} from '../game/after-action.ts';
import {computer,resolve} from '../game/combat.ts';
import {createGame,defaultOrders,defaults} from '../game/state.ts';
import type {Event,Replay} from '../game/state.ts';

test('officers cite recorded turns and attribute intercepted launches to the correct fleet',()=>{
  const state=createGame(defaults()),[own,rival]=state.ships;
  const {replay}=resolve(state,defaultOrders(state,0),computer(state,1,'captain'));
  const entry=(turn:number,events:Event[]):Replay=>({...replay,turn,events});
  const records=[
    entry(1,[{t:4,kind:'intercept',from:rival.id,to:own.id,text:'Defensive belt intercepted seekers'}]),
    entry(2,[{t:6,kind:'hit',from:rival.id,to:own.id,arc:4,text:'Phaser hit'},
      {t:8,kind:'miss',from:own.id,to:rival.id,text:'Phaser · outside mount sector'}])];
  const reports=officerReview(records,0,state.ships);
  assert.deepEqual(reports.map(r=>r.station),['power','navigator','weapons','comms']);
  assert.match(reports[3].text,/No rival hail was recorded/);
  assert.match(reports[0].text,/Turn 2 .*Kestrel took 1 hit on sector 5/);
  assert.match(reports[1].text,/Turn 2 .*outside its mount sector/);
  assert.match(reports[2].text,/Turn 1 .*Kestrel had a launch intercepted/);
  assert.doesNotMatch(officerReview(records,1,state.ships)[2].text,/launch intercepted/);
});

test('a concession before combat has no invented telemetry',()=>{
  assert.ok(officerReview([],0,[]).every(r=>r.text.includes('No usable station telemetry')));
});
