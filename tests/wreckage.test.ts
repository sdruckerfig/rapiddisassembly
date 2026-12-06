import test from 'node:test';
import assert from 'node:assert/strict';
import {NullEngine} from '@babylonjs/core/Engines/nullEngine.js';
import {Scene} from '@babylonjs/core/scene.js';
import {Vector3} from '@babylonjs/core/Maths/math.vector.js';
import {Mesh} from '@babylonjs/core/Meshes/mesh.js';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode.js';
import {VertexData} from '@babylonjs/core/Meshes/mesh.vertexData.js';
import {frameAt,resolve} from '../game/combat.ts';
import {createGame,defaultOrders,defaults} from '../game/state.ts';
import type {Event} from '../game/state.ts';
import {breakupDuration,fleetCamera,replayEndTime,wreckAge} from '../ui/director.ts';
import {HullWreckage} from '../ui/wreckage.ts';

test('a kill on the last tick gets a complete shot and seeks restore the correct hull',()=>{
  const state=createGame(defaults());
  state.rng=10;
  for(const ship of state.ships){
    ship.hp=1;ship.shield.fill(0);ship.fit.units.armor=0;ship.fit.units.sensor=10;
    ship.fit.units.jam=0;ship.fit.mounts=[{type:'phaser',mask:255}];
  }
  const left=defaultOrders(state,0),right=defaultOrders(state,1);
  for(const order of [left.K1,right.R1]){order.second=16;order.shield=0;}
  const {replay}=resolve(state,left,right);
  const losses=replay.events.filter(e=>e.kind==='destroy'),loss=losses[0];
  assert.deepEqual(losses.map(e=>[e.t,e.to]),[[16,'R1'],[16,'K1']]);
  const [ally,rival]=frameAt(replay,16).ships;
  const camera=(t:number,events:Event[],reduced=false)=>fleetCamera(frameAt(replay,t),t,ally.id,reduced,undefined,{aspect:1.8,losses:events});
  assert.equal(replayEndTime([loss],false),16+breakupDuration);
  assert.equal(replayEndTime([loss],true),16);
  assert.equal(replayEndTime([],false),16);
  assert.equal(wreckAge(rival,loss,15.99),undefined);
  const impact=camera(16,[loss]);
  assert.equal(impact.subject,rival.id);
  assert.equal(impact.x,rival.x);
  assert.ok(impact.radius<camera(16,[]).radius);
  assert.deepEqual(camera(14,[loss]),camera(14,[]));
  assert.deepEqual(camera(16,[loss],true),camera(16,[],true));
  assert.deepEqual(camera(16+breakupDuration,[loss]),camera(16+breakupDuration,[]));
  assert.equal(wreckAge(rival,loss,16.5),.5);
  assert.equal(wreckAge({...rival,status:'wreck'},undefined,0),breakupDuration);
  const both=camera(16,losses);
  assert.equal(both.x,(rival.x+ally.x)/2);
  assert.ok(both.radius>impact.radius);
});

test('a painted single-mesh hull separates and scrubs back together without changing its source',()=>{
  const engine=new NullEngine(),scene=new Scene(engine);
  try{
    const root=new TransformNode('ship',scene),hull=new Mesh('photo hull',scene);
    hull.parent=root;root.position.set(12,4,19);root.scaling.setAll(.22);root.rotation.y=.6;
    hull.position.set(.1,.2,-.15);
    const data=new VertexData();
    data.positions=[-3,0,-1,-2,0,-1,-2,0,1, 1,0,-1,3,0,1,2,0,1];
    data.indices=[0,1,2,3,4,5];
    data.colors=[1,0,0,1,1,0,0,1,1,0,0,1,0,1,0,1,0,1,0,1,0,1,0,1];
    data.applyToMesh(hull);
    const original=Vector3.TransformCoordinates(Vector3.FromArray(data.positions),hull.computeWorldMatrix(true));
    const wreck=new HullWreckage(root,'K1');
    assert.ok(wreck.hasFragments);
    assert.ok(hull.isEnabled());
    wreck.pose(0);
    const pieces=root.getChildMeshes().filter(m=>m!==hull&&m.isEnabled());
    assert.equal(pieces.length,2);
    assert.equal(pieces.reduce((n,p)=>n+p.subMeshes[0].indexCount,0),data.indices.length);
    assert.deepEqual(Array.from(pieces[0].getVerticesData('color')!),data.colors);
    const position=()=>Vector3.TransformCoordinates(Vector3.FromArray(pieces[0].getVerticesData('position')!),pieces[0].computeWorldMatrix(true));
    assert.ok(Vector3.Distance(original,position())<.00001);
    wreck.pose(.9);const moving=position();
    assert.ok(Vector3.Distance(original,moving)>.08);
    wreck.pose(breakupDuration);assert.equal(hull.isEnabled(),false);
    wreck.pose(undefined);assert.ok(hull.isEnabled());assert.ok(pieces.every(p=>!p.isEnabled()));
    wreck.pose(.9);assert.ok(Vector3.Distance(moving,position())<.00001);
    assert.deepEqual(Array.from(hull.getIndices()!),data.indices);
    root.dispose();assert.ok(pieces.every(p=>p.isDisposed()));
  }finally{scene.dispose();engine.dispose();}
});
