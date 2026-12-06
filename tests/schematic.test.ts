import test from 'node:test';
import assert from 'node:assert/strict';
import {standard} from '../game/catalog.ts';
import {makeShip} from '../game/state.ts';
import type {Event,Pose} from '../game/state.ts';
import {schematicReadings,bankReport,hardpointPosition} from '../ui/schematic-data.ts';

test('schematic damage uses the inspected frame and separates battery damage from charge spent',()=>{
  const ship=makeShip(standard(),0,0);
  ship.driveHealth=.4;ship.hp=1;
  const pose:Pose={...ship,hp:ship.maxHp,burn:false,systems:{drive:.7,reactor:1,warp:2,charges:[],limits:[8,12,12,12,12,12,12,12],shields:[3,0,12,12,12,12,12,12]}};
  const hit:Event={t:4,from:'R1',to:ship.id,kind:'hit',arc:0,text:'Phaser impact'};
  const reports=schematicReadings(ship,pose,true,true,[hit,{...hit,to:'R1'}]);
  assert.equal(reports.drive.value,'70% integrity');assert.equal(reports.hull.level,'nominal');
  assert.equal(reports.sector0.level,'damaged');assert.equal(reports.sector0.value,'3 charge · 8 / 12 capacity');
  assert.deepEqual(reports.sector0.history,[hit]);assert.equal(reports.sector1.level,'nominal');
  assert.equal(schematicReadings(ship,{...pose,systems:undefined},true,true,[]).drive.level,'unknown');
  assert.equal(schematicReadings(ship,pose,true,false,[]).reactor.level,'unknown');
});
test('schematic arcs preserve disjoint sector masks, full plasma coverage and paired hardpoint locations',()=>{
  assert.deepEqual(bankReport({type:'railgun',mask:133},0,8).sectors,[0,2,7]);
  assert.equal(bankReport({type:'plasma',mask:1},1,0).sectors.length,8);
  const sites=Array.from({length:12},(_,i)=>hardpointPosition(i,3));
  assert.equal(new Set(sites.map(p=>p.x+'/'+p.z)).size,12);
  assert.equal(sites[0].x,sites[1].x);assert.equal(sites[0].z,-sites[1].z);
});

test('every flight LOD carries the class frame and the deck fittings used by the schematics',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {hullProfile}=await import('../ui/schematic-data.ts');
  const features=['swept shoulders','sensor hammerhead','outrigger prow','deck web','citadel','drone magazine'];
  for(const side of [0,1] as const){
    for(const [size,feature] of features.entries()){
      const profile=hullProfile(size,side);
      for(const lod of ['','-lod1','-lod2']){
        const file=(side?'sable-':'kestrel-')+size+lod+'.glb';
        const data=await readFile(new URL('../public/hulls/'+file,import.meta.url));
        const model=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
        const mesh=(name:string)=>{
          const node=model.nodes.find((n:{name:string})=>n.name===name);
          assert.ok(node,file+' is missing '+name);
          return model.meshes[node.mesh];
        };
        mesh(feature);mesh('bridge');mesh('nozzle');mesh('service-hatch');
        if(size===5){mesh('bay launch collar');mesh('bay shutter');}
        if(!profile){assert.equal(size,3);continue;}
        const flange=mesh('hardpoint-flange').primitives[0];
        const bounds=model.accessors[flange.attributes.POSITION];
        assert.equal(profile.mounts.length,12);
        assert.equal(new Set(profile.mounts.map(p=>p.x+'/'+p.z)).size,12);
        for(let i=0;i<profile.mounts.length;i++){
          const p=hardpointPosition(i,size,side);
          assert.ok(p.x>=bounds.min[0]&&p.x<=bounds.max[0]&&p.z>=bounds.min[2]&&p.z<=bounds.max[2],file+' hardpoint '+i);
        }
        assert.ok(Math.abs(Math.max(...profile.mounts.map(p=>p.y))-bounds.max[1])<.01,file+' mounting height');
      }
    }
  }
});
