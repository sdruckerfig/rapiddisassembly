import test from 'node:test';
import assert from 'node:assert/strict';
import {clone,hulls,scenarios,standard,validBlueprint,volume} from '../game/catalog.ts';
import {active,adjudicate,createGame,defaultOrders,defaults,reportedResult,scores,validOrders} from '../game/state.ts';
import {computer,frameAt,predict,resolve,sector} from '../game/combat.ts';
for(const m of scenarios)test(m.name+' completes and is repeatable',()=>{
  let s=createGame(defaults(m.id));const start=clone(s);let turns=0;
  while(!s.result&&turns++<45){const l=computer(s,0,'captain'),r=computer(s,1,'captain');const a=resolve(s,l,r),b=resolve(s,l,r);assert.deepEqual(a,b);assert.equal(a.replay.frames.length,65);s=a.state;}
  assert.ok(s.result);assert.equal(start.turn,1);assert.ok(!start.result);assert.ok(s.ships.every(x=>x.fuel>=0));
});
test('tech six dreadnought hull and fighter bay arithmetic',()=>{
  const b=standard(4,6);Object.keys(b.units).forEach(k=>b.units[k as keyof typeof b.units]=0);b.mounts=[];b.shields.fill(0);
  assert.equal(volume(b).free,220);b.units.bay=1;assert.equal(volume(b).free,190);
});
test('catalog presets are legal across all classes and tech levels',()=>{for(let tech=1;tech<=6;tech++)for(let size=0;size<hulls.length;size++)assert.ok(validBlueprint(standard(size,tech)),size+'/'+tech);});
test('stock carrier fields twelve fighter groups and launches one into the replay',()=>{
  const carrier=standard(hulls.indexOf('Carrier'),5,'Argosy');
  const cfg=defaults('dogfight');
  cfg.fleets[0]=[carrier];
  const state=createGame(cfg), flagship=state.ships[0];
  assert.equal(flagship.fit.name,'Argosy');
  assert.equal(flagship.fighters,12);
  assert.ok(Number.isFinite(flagship.scoreValue));
  const orders=defaultOrders(state,0);
  orders.K1.special='fighters';
  assert.ok(validOrders(state,0,orders));
  const out=resolve(state,orders,defaultOrders(state,1));
  assert.equal(out.state.ships[0].fighters,11);
  assert.ok(out.replay.frames.some(frame=>frame.contacts.some(c=>c.kind==='fighters')));
});
test('rejects nonfinite, overbudget, enemy, missing, fractional-time and overrun orders',()=>{
  const s=createGame(defaults()),o=defaultOrders(s,0);for(const patch of [{drive:Infinity},{guns:100},{target:'K1'},{start:.1},{duration:17},{focus:8},{mount:100}]){
    assert.ok(!validOrders(s,0,{K1:{...o.K1,...patch}}));}assert.ok(!validOrders(s,0,{}));
});
test('flight preview matches resolved trajectory and replay interpolation',()=>{
  const s=createGame(defaults()),l=defaultOrders(s,0),r=defaultOrders(s,1);l.K1.duration=8;l.K1.heading=.8;l.K1.trigger=r.R1.trigger='hold';
  const preview=predict(s,s.ships[0],l.K1),out=resolve(s,l,r);for(const p of preview){const f=frameAt(out.replay,p.t).ships[0];assert.equal(f.x,p.x);assert.equal(f.y,p.y);assert.equal(f.a,p.a);}
});
test('both ships can be destroyed at the same instant',()=>{
  const s=createGame(defaults());s.rng=10;for(const h of s.ships){h.hp=1;h.shield.fill(0);h.fit.units.armor=0;h.fit.units.sensor=10;h.fit.units.jam=0;h.fit.mounts=[{type:'phaser',mask:255}];}
  const l=defaultOrders(s,0),r=defaultOrders(s,1);l.K1.shield=r.R1.shield=0;
  const out=resolve(s,l,r);assert.equal(active(out.state).length,0);assert.equal(out.state.result!.winner,null);
});
test('a surviving fraction of a point breaks a tie, including in reports for older replays',()=>{
  const duel=createGame(defaults()),[kestrel,vesper]=duel.ships;
  kestrel.status='wreck';kestrel.hp=0;
  vesper.hp=.2*vesper.maxHp/vesper.scoreValue;
  const old=clone(duel);
  adjudicate(old,4,2);
  assert.deepEqual(old.result?.score,[0,0]);assert.equal(old.result?.winner,null);
  adjudicate(duel,4);
  assert.equal(duel.result?.winner,1);assert.equal(duel.result.score[1].toFixed(1),'0.2');
  assert.deepEqual(reportedResult(old),duel.result);
  assert.equal(old.result?.winner,null);
  old.result={winner:0,reason:'Commander conceded.',score:[0,0]};
  assert.equal(reportedResult(old)?.winner,0);
});
test('survival points include cargo, station and in-zone battalions',()=>{
  const c=createGame(defaults('commerce')),before=scores(c)[1];c.ships[1].cargo-=3;assert.ok(Math.abs(before-scores(c)[1]-3*c.ships[1].scoreValue/16)<1);
  const i=createGame(defaults('invasion')),value=scores(i)[0];i.ships[0].troops=0;i.ships[1].troops=0;assert.ok(Math.abs(value-scores(i)[0]-1.25*i.ships[0].scoreValue)<1);
  const r=createGame(defaults('raid'));assert.ok(r.field);adjudicate(r,9);assert.equal(r.result,null);adjudicate(r,10);assert.ok(r.result);
});
test('EW, defensive belts, seekers and fighter groups generate resolved events',()=>{
  const s=createGame(defaults('surprise'));const l=defaultOrders(s,0),r=defaultOrders(s,1);l.K1.special='fighters';r.R1.special='seekers';
  const out=resolve(s,l,r);assert.ok(out.replay.events.some(e=>e.text==='Fighter group launched'));assert.ok(out.replay.events.some(e=>e.text==='Seeker away'));assert.ok(out.state.ships[0].fighters<s.ships[0].fighters);
});
test('boarding transfers a breached ship and preserves blueprint custody',()=>{
  const s=createGame(defaults());s.ships[1].x=s.ships[0].x+600;s.ships[1].y=s.ships[0].y;s.ships[1].shield.fill(0);s.ships[1].marines=0;
  const l=defaultOrders(s,0),r=defaultOrders(s,1);l.K1.special='board';l.K1.trigger=r.R1.trigger='hold';r.R1.shield=0;
  const out=resolve(s,l,r);assert.equal(out.state.ships[1].side,0);assert.equal(s.ships[1].side,1);assert.ok(out.state.result);
});
test('warp withdrawal unlocks on turn eleven',()=>{
  for(const t of [10,11]){const s=createGame(defaults());s.turn=t;const l=defaultOrders(s,0),r=defaultOrders(s,1);l.K1.special='withdraw';l.K1.trigger=r.R1.trigger='hold';assert.equal(resolve(s,l,r).state.ships[0].status,t===11?'away':'active');}
});
test('eight sectors straddle the bow and full rotation is invariant',()=>{
  assert.equal(sector(0,-.001),0);assert.equal(sector(0,.001),7);for(let i=0;i<8;i++)assert.equal(sector(1,1-(i+.5)*Math.PI/4),i);
});
test('second maneuver is propagated identically in preview and committed turn',()=>{
  const s=createGame(defaults()),l=defaultOrders(s,0),r=defaultOrders(s,1);l.K1.trigger=r.R1.trigger='hold';l.K1.duration=3;l.K1.next={start:7,duration:6,heading:1.2,throttle:.8};
  const preview=predict(s,s.ships[0],l.K1).at(-1)!;const out=resolve(s,l,r);assert.equal(out.state.ships[0].x,preview.x);assert.equal(out.state.ships[0].a,preview.a);
  l.K1.next.start=1;assert.ok(!validOrders(s,0,l));
});
test('individual banks can fire at different seconds on different contacts',()=>{
  const s=createGame(defaults('dogfight')),l=defaultOrders(s,0),r=defaultOrders(s,1);
  l.K1.banks={0:{target:'R1',trigger:'time',second:2,range:9000},1:{target:'R2',trigger:'time',second:7,range:9000}};
  const {replay}=resolve(s,l,r);assert.ok(replay.events.some(e=>e.from==='K1'&&e.to==='R1'&&e.t===2));assert.ok(replay.events.some(e=>e.from==='K1'&&e.to==='R2'&&e.t===7));
});
test('inertial frame boost preserves a deep-space firing pass',()=>{
  const a=createGame(defaults()),b=clone(a);b.ships.forEach(h=>{h.vx+=75;h.vy-=34;});
  const l=defaultOrders(a,0),r=defaultOrders(a,1),x=resolve(a,l,r),y=resolve(b,l,r);
  assert.deepEqual(x.replay.events,y.replay.events);for(let i=0;i<2;i++){assert.ok(Math.abs(y.state.ships[i].x-x.state.ships[i].x-1200)<1e-7);assert.ok(Math.abs(y.state.ships[i].y-x.state.ships[i].y+544)<1e-7);}
});
test('scenario roles match the reference fleet and victory table',()=>{
  const d=createGame(defaults());assert.deepEqual(scores(d),[125,125]);
  const raid=createGame(defaults('raid')),station=raid.ships.find(h=>h.station)!;assert.equal(station.fit.mounts.length,0);assert.equal(station.ammo,0);assert.equal(station.fighters,0);
  const invasion=createGame(defaults('invasion'));assert.deepEqual(active(invasion,0).map(h=>h.fit.size),[4,3,3,3]);assert.deepEqual(active(invasion,1).map(h=>h.fit.size),[4,2,2,2]);
});
