import test from 'node:test';
import assert from 'node:assert/strict';
import {crewDamageReports} from '../game/damage-report.ts';
import {createGame,defaults} from '../game/state.ts';
import type {Pose,Replay} from '../game/state.ts';

function turn(){
  const roster=createGame(defaults()).ships;
  const fleet:Pose[]=roster.map(h=>({...h,burn:false,systems:{
    charges:h.charges,shields:h.shield,limits:h.shield.slice(),drive:1,reactor:1,warp:h.warp
  }}));
  const replay:Replay={turn:1,checksum:'test',events:[],frames:[
    {t:0,ships:fleet,contacts:[]},{t:16,ships:structuredClone(fleet),contacts:[]}
  ]};
  return {roster,replay,final:replay.frames[1].ships};
}

test('crew report new damage from replay telemetry for their own side',()=>{
  const {roster,replay,final}=turn();
  const h=final[0],systems=h.systems!;
  h.hp=h.hp/2;systems.reactor=.76;systems.drive=.85;systems.warp=0;
  systems.limits[2]--;systems.shields[5]=0;
  final[1].systems!.drive=.3;
  const report=crewDamageReports(replay,0,roster);
  assert.deepEqual(report.map(r=>r.station),['power','navigator','weapons']);
  assert.match(report[0].text,/50 percent integrity/);
  assert.match(report[0].text,/76 percent/);
  assert.match(report[1].text,/85 percent/);
  assert.match(report[1].text,/0 working warp drives/);
  assert.match(report[2].text,/sector 3\./);
  assert.doesNotMatch(report.map(r=>r.text).join(' '),/sector 6|Vesper|30 percent/);
  assert.match(crewDamageReports(replay,1,roster)[1].text,/30 percent/);
});

test('quiet turns distinguish persistent and newly sustained damage',()=>{
  const {roster,replay,final}=turn();
  replay.frames[0].ships[0].systems!.reactor=final[0].systems!.reactor=.6;
  final[0].systems!.shields[1]=0;
  assert.ok(crewDamageReports(replay,0,roster).every(r=>r.text.startsWith('No new')));
  final[0].status='wreck';
  const reports=crewDamageReports(replay,0,roster);
  assert.match(reports[0].text,/Kestrel was lost/);
  assert.match(reports[2].text,/fire control is no longer available/);
});

test('legacy recordings use recorded subsystem events without borrowing current ship health',()=>{
  const {roster,replay,final}=turn();
  delete final[0].systems;
  roster[0].reactorHealth=.2;
  replay.events.push({t:3,from:'R1',to:'K1',kind:'system',text:'Warp drive disabled · 1 working'});
  const reports=crewDamageReports(replay,0,roster);
  assert.match(reports[0].text,/No new hull or reactor damage/);
  assert.match(reports[1].text,/Warp drive disabled/);
});
