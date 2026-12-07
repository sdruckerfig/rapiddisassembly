import test from 'node:test';
import assert from 'node:assert/strict';
import {applyInstructions,directInstruction,weaponsReport} from '../game/bridge.ts';
import {armedCharges,coastTrack,frameAt,encounterForecast,resolve} from '../game/combat.ts';
import {createGame,defaultOrders,defaults,power,shieldLimit,validOrders} from '../game/state.ts';
import {unpackFlight} from '../game/archive.ts';
import {fleetCamera,selectShot} from '../ui/director.ts';
import {standard} from '../game/catalog.ts';
const ctx={ship:'K1'};
test('bridge handles a compound command, follows up and leaves the manual orders untouched',()=>{
  const state=createGame(defaults()),orders=defaultOrders(state,0);
  const cmd=directInstruction('Face Vesper and burn for four seconds.',ctx)!;
  const first=applyInstructions(state,0,orders,ctx,cmd);
  assert.equal(first.orders.K1.duration,4);assert.equal(orders.K1.duration,0);
  const second=applyInstructions(state,0,first.orders,first.context,directInstruction('Make that six seconds',first.context)!);
  assert.equal(second.orders.K1.duration,6);
  const chained=applyInstructions(state,0,orders,ctx,directInstruction('Turn toward Vesper and burn for four seconds at half throttle',ctx)!);
  assert.equal(chained.orders.K1.duration,4);assert.equal(chained.orders.K1.throttle,.5);
  const close=applyInstructions(state,0,orders,ctx,directInstruction('Bring Kestrel closer to Vesper but hold our fire',ctx)!);
  assert.equal(close.orders.K1.duration,4);assert.equal(close.orders.K1.trigger,'hold');
  assert.throws(()=>applyInstructions(state,0,orders,ctx,[{action:'burn',value:5},{action:'face',target:'bogus'}]));
  assert.equal(orders.K1.duration,0);
});
test('bridge fleet scope, per-bank fire, illegal power and friendly target validation',()=>{
  const state=createGame(defaults('dogfight')),orders=defaultOrders(state,0);
  const out=applyInstructions(state,0,orders,ctx,[{action:'hold',ship:'fleet'},{action:'fire',ship:'K2',target:'R2',mount:'B',at:9}]);
  assert.equal(out.orders.K1.trigger,'hold');assert.equal(out.orders.K2.banks![1].target,'R2');
  assert.throws(()=>applyInstructions(state,0,orders,ctx,[{action:'target',target:'K2'}]));
  assert.throws(()=>applyInstructions(state,0,orders,ctx,[{action:'engines',value:900}]));
});
test('orbital contact forecast uses gravity and agrees with an actual unpowered turn',()=>{
  const state=createGame(defaults('raid')),ship=state.ships[0],target=state.ships[1];
  const l=defaultOrders(state,0),r=defaultOrders(state,1);
  for(const o of Object.values({...l,...r})){o.drive=0;o.duration=0;o.trigger='hold';}
  const f=encounterForecast(state,ship,target,l.K1),out=resolve(state,l,r);
  assert.equal(f.contact.at(-1)!.x,out.state.ships[1].x);
  assert.ok(Math.abs(f.contact.at(-1)!.x-(target.x+16*target.vx))>100);
  assert.equal(f.own[64].x,out.state.ships[0].x);
});
test('wrecks keep linear and angular momentum without spending propellant',()=>{
  const state=createGame(defaults('dogfight')),wreck=state.ships[1];wreck.status='wreck';wreck.hp=0;wreck.omega=.125;
  const forecast=coastTrack(state,wreck),out=resolve(state,defaultOrders(state,0),defaultOrders(state,1));
  assert.equal(out.state.ships[1].x,forecast.at(-1)!.x);assert.equal(out.state.ships[1].fuel,wreck.fuel);assert.notEqual(out.state.ships[1].a,wreck.a);
});
test('heavy seekers occupy two magazine slots, fly slower, and leave the rack once',()=>{
  const cfg=defaults();const b=standard();b.heavySeekers=1;cfg.fleets[0]=[b];const state=createGame(cfg);
  const l=defaultOrders(state,0),r=defaultOrders(state,1);l.K1.special='heavy';
  const out=resolve(state,l,r);assert.equal(state.ships[0].ammo,2);assert.equal(out.state.ships[0].heavy,0);
  assert.ok(out.replay.events.some(e=>e.text==='Heavy seeker away'));assert.equal(out.state.ships[0].ammo,2);
});
test('reactor drain trades four units for one and transfer cannot repair battery damage',()=>{
  const s=createGame(defaults()),h=s.ships[0],l=defaultOrders(s,0),r=defaultOrders(s,1);
  l.K1.trigger=r.R1.trigger='hold';l.K1.battery={from:1,units:8,to:'reactor'};l.K1.drive=power(h)+2;l.K1.shield=l.K1.guns=0;
  assert.equal(validOrders(s,0,l),true);l.K1.drive++;assert.equal(validOrders(s,0,l),false);l.K1.drive--;
  const out=resolve(s,l,r);assert.equal(out.state.ships[0].shield[1],h.shield[1]-8);
  h.batteryLimit=h.fit.shields.map(n=>n*3);h.batteryLimit[0]=2;h.shield[0]=0;l.K1.drive=0;l.K1.battery.to='focus';
  const moved=resolve(s,l,r);assert.equal(moved.state.ships[0].shield[0],2);assert.equal(shieldLimit(moved.state.ships[0],0),2);
});
test('portable archive preserves recorded frames and drafts, supports legacy logs, rejects corruption',()=>{
  const config=defaults(),state=createGame(config),orders=[defaultOrders(state,0),defaultOrders(state,1)] as const;
  const out=resolve(state,...orders);const drafts=defaultOrders(out.state,0);drafts.K1.duration=3;
  const file={version:2,config,mode:'solo',turns:[{orders,replay:out.replay}],checkpoint:{state:out.state,side:0,first:null,hidden:false,drafts}};
  assert.deepEqual(unpackFlight(file).turns[0].replay,out.replay);assert.equal(unpackFlight(file).checkpoint.drafts!.K1.duration,3);
  assert.equal(unpackFlight({version:1,config,mode:'solo',turns:[orders]}).turns[0].replay.rules,1);
  const invalid=structuredClone(file);invalid.turns[0].replay.checksum='incorrect';assert.throws(()=>unpackFlight(invalid));
});
test('camera follows a selected event when several ships fire simultaneously',()=>{
  const s=createGame(defaults()),out=resolve(s,defaultOrders(s,0),defaultOrders(s,1)),frame=out.replay.frames[36];
  const hit=out.replay.events.find(e=>e.kind==='hit')!;assert.ok(hit);
  const shot=selectShot(frame,'K1',hit);assert.equal(shot.subject,hit.to);assert.equal(shot.event,hit);
  assert.equal(selectShot(frame,'K1',{...hit,kind:'system'}).subject,hit.to);
  assert.equal(selectShot(frame,'K1',{...hit,kind:'miss'}).subject,hit.from);
});

test('a replay keeps a continuous camera path through salvoes and seeks',()=>{
  const state=createGame(defaults());
  const {replay}=resolve(state,defaultOrders(state,0),defaultOrders(state,1));
  const pose=(t:number)=>fleetCamera(frameAt(replay,t),t,'K1',false);
  const expected=pose(9.125);
  let previous=pose(0);
  for(let i=1;i<=16*120;i++){
    const current=pose(i/120);
    assert(Math.abs(current.alpha-previous.alpha)<.001);
    assert(Math.abs(current.beta-previous.beta)<.001);
    assert(Math.abs(current.radius-previous.radius)<.003);
    assert(Math.hypot(current.x-previous.x,current.y-previous.y)<2);
    previous=current;
  }
  assert.deepEqual(pose(9.125),expected);
  assert.equal(fleetCamera(frameAt(replay,14),14,'K1',true).alpha,pose(0).alpha);
});

test('replay contacts interpolate by identity between simulation ticks',()=>{
  const state=createGame(defaults()),{replay}=resolve(state,defaultOrders(state,0),defaultOrders(state,1));
  replay.frames[0].contacts=[{id:'a',kind:'plasma',x:10,y:30}];
  replay.frames[1].contacts=[{id:'b',kind:'fighters',x:0,y:0},{id:'a',kind:'plasma',x:18,y:26}];
  assert.deepEqual(frameAt(replay,.125).contacts,[{id:'a',kind:'plasma',x:14,y:28}]);
  assert.equal(frameAt(replay,.25).contacts.length,2);
});

test('gun readiness in the bridge matches the first frame of the resolved turn',()=>{
  const s=createGame(defaults()),orders=defaultOrders(s,0),h=s.ships[0];
  const before=structuredClone(h.charges);
  const shown=armedCharges(h,orders.K1);
  const resolved=resolve(s,orders,defaultOrders(s,1)).replay.frames[0].ships.find(x=>x.id===h.id)!;
  assert.deepEqual(shown,resolved.systems!.charges);
  assert.match(weaponsReport(h,orders.K1),/Bank A, Phaser, ready\. Bank B, Photon bank, ready/);
  assert.match(weaponsReport(h,{...orders.K1,guns:0}),/Bank A, Phaser, 0 percent charged/);
  assert.match(weaponsReport(h,{...orders.K1,mount:1}),/Bank A, Phaser, 0 percent charged\. Bank B, Photon bank, ready/);
  assert.match(weaponsReport(h),/Bank A, Phaser, 0 percent charged/);
  assert.deepEqual(h.charges,before);
});

test('a spoken timing correction keeps the addressed bank and contact',()=>{
  const s=createGame(defaults('dogfight')),orders=defaultOrders(s,0);
  const first=applyInstructions(s,0,orders,ctx,[{action:'fire',ship:'K2',mount:'B',target:'R2',at:8}]);
  const edit=directInstruction('Make that twelve seconds',first.context)!;
  const after=applyInstructions(s,0,first.orders,first.context,edit);
  assert.equal(after.orders.K2.banks![1].second,12);
  assert.equal(after.orders.K2.banks![1].target,'R2');
  assert.equal(after.orders.K2.second,first.orders.K2.second);
  assert.deepEqual(after.orders.K1,orders.K1);
});

test('X/Y courses take a bearing from each ship and preserve the burn and contact orders',()=>{
  const s=createGame(defaults('dogfight')),orders=defaultOrders(s,0);
  const run=(q:string)=>applyInstructions(s,0,orders,ctx,directInstruction(q,ctx)!);
  const written=run('set course to 112x23');
  const spoken=run('Set course to one hundred and twelve by twenty-three.');
  assert.deepEqual(written.orders,spoken.orders);
  const order=written.orders.K1,ship=s.ships.find(h=>h.id==='K1')!;
  assert.deepEqual(order.waypoint,{x:112,y:23});
  assert.equal(order.heading,Math.atan2(23-ship.y,112-ship.x));
  assert.equal(order.duration,orders.K1.duration);assert.equal(order.target,orders.K1.target);
  const compound=run('Set course to minus six point five by negative twenty-three and burn for four seconds.');
  assert.deepEqual(compound.orders.K1.waypoint,{x:-6.5,y:-23});
  assert.equal(compound.orders.K1.duration,4);
  assert(validOrders(s,0,compound.orders));
  const result=resolve(s,compound.orders,defaultOrders(s,1));
  const forecast=encounterForecast(s,ship,s.ships.find(h=>h.id===order.target)!,compound.orders.K1);
  assert.equal(result.state.ships[0].x,forecast.own[64].x);
  assert.equal(result.state.ships[0].y,forecast.own[64].y);
  const fleet=applyInstructions(s,0,orders,ctx,[{action:'course',ship:'fleet',x:112,y:23}]);
  assert.notEqual(fleet.orders.K1.heading,fleet.orders.K2.heading);
  const reset=applyInstructions(s,0,written.orders,ctx,[{action:'heading',value:30}]);
  assert.equal(reset.orders.K1.waypoint,undefined);
  const here=applyInstructions(s,0,orders,ctx,[{action:'course',x:ship.x,y:ship.y}]);
  assert.equal(here.orders.K1.heading,ship.a);
  assert.throws(()=>run('set course to 112x'));
  assert.throws(()=>run('set course to 112x23x4'));
  assert.throws(()=>applyInstructions(s,0,orders,ctx,[{action:'course',x:Infinity,y:0}]));
  assert(!validOrders(s,0,{...orders,K1:{...order,waypoint:{x:0}}}));
});

test('cinematic projection preserves the tactical formation at 1.14 km and fits both ships at default zoom',async()=>{
  const {Matrix,Vector3}=await import('@babylonjs/core/Maths/math.vector.js');
  const {battleHullScale,battleFov,metersPerSceneUnit}=await import('../ui/director.ts');
  const state=createGame(defaults());
  const {replay}=resolve(state,defaultOrders(state,0),defaultOrders(state,1));
  const frame=frameAt(replay,16),[ally,contact]=frame.ships;
  Object.assign(ally,{x:70,y:1140,a:Math.PI/2});
  Object.assign(contact,{x:0,y:0,a:Math.PI*.69});
  for(const aspect of [.56,1,2.1]){
    const camera=fleetCamera(frame,16,ally.id,false,undefined,{aspect});
    assert.equal(camera.x,35);assert.equal(camera.y,570);
    const target=new Vector3(camera.x/metersPerSceneUnit,0,-camera.y/metersPerSceneUnit);
    const {alpha,beta,radius}=camera;
    const eye=target.add(new Vector3(Math.cos(alpha)*Math.sin(beta),Math.cos(beta),Math.sin(alpha)*Math.sin(beta)).scale(radius));
    const transform=Matrix.LookAtRH(eye,target,Vector3.Up()).multiply(Matrix.PerspectiveFovRH(battleFov,aspect,.05,2000));
    const project=(x:number,y:number)=>Vector3.TransformCoordinates(new Vector3(x/metersPerSceneUnit,0,-y/metersPerSceneUnit),transform);
    const above=project(ally.x,ally.y),below=project(contact.x,contact.y);
    assert.ok(above.y>below.y&&above.x>below.x);
    for(const h of frame.ships){
      const length=3.8*battleHullScale(3)*metersPerSceneUnit;
      const bow=project(h.x+length*Math.cos(h.a),h.y+length*Math.sin(h.a));
      const stern=project(h.x-length*Math.cos(h.a),h.y-length*Math.sin(h.a));
      assert.ok(bow.y>stern.y);
      assert.ok(Math.abs(bow.x)<1&&Math.abs(bow.y)<1&&Math.abs(stern.x)<1&&Math.abs(stern.y)<1);
      assert.ok(above.y-below.y>2*Math.abs(bow.y-stern.y));
    }
  }
});
