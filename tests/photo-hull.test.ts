import test from 'node:test';
import assert from 'node:assert/strict';
import {standard,validBlueprint} from '../game/catalog.ts';
import {buildHullMesh,fromBase64,isolateReference,photoProfile,reconstructHull,validPhotoHull} from '../game/photo-hull.ts';
import {exportHull,importHull} from '../game/hull-file.ts';
import {unpackFlight} from '../game/archive.ts';
import {createGame,defaults,defaultOrders} from '../game/state.ts';
import {resolve} from '../game/combat.ts';
import {storeDesign,loadDesigns} from '../ui/design-library.ts';

function reference(plan:boolean,reverse:boolean,color:number[]){
  const width=72,height=plan?38:21,rgba=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,row=reverse?height-1-y:y;
    const wing=plan&&x>15&&x<40&&row>3&&row<height-4;
    const body=x>3&&x<65&&Math.abs(row-height/2)<(65-x)*.09+2;
    rgba.set(wing||body?[...color,255]:[255,255,255,255],i);
  }
  return isolateReference({width,height,rgba},25);
}
function fixture(){
  return reconstructHull({left:reference(false,false,[200,40,30]),right:reference(false,false,[40,200,80]),
    top:reference(true,false,[50,100,230]),bottom:reference(true,true,[210,155,40])});
}

test('four references produce a closed colored hull with a narrow bow and fitted hardpoints',()=>{
  const h=fixture();assert.ok(validPhotoHull(h));
  assert.ok(h.beam>h.height);
  const m=buildHullMesh(h),volume=fromBase64(h.solid);
  const beamAt=(x:number)=>{let n=0;for(let z=0;z<h.beam;z++)for(let y=0;y<h.height;y++){
    const i=(z*h.height+y)*64+x;if(volume[i>>3]&(1<<(i%8))){n++;break;}
  }return n;};
  assert.ok(beamAt(26)>2*beamAt(60));
  const edges=new Map<string,number>();let signedVolume=0;
  for(let i=0;i<m.indices.length;i+=3){
    const v=m.indices.slice(i,i+3);
    for(let k=0;k<3;k++){
      const a=v[k],b=v[(k+1)%3],key=Math.min(a,b)+'/'+Math.max(a,b);
      edges.set(key,(edges.get(key)??0)+1);
    }
    const [a,b,c]=v.map(j=>m.positions.slice(j*3,j*3+3));
    for(let k=0;k<3;k++)signedVolume+=a[k]*(b[(k+1)%3]*c[(k+2)%3]-b[(k+2)%3]*c[(k+1)%3])/6;
  }
  assert.ok([...edges.values()].every(n=>n===2));assert.ok(signedVolume>0);
  assert.equal(m.colors.length,m.positions.length);assert.ok(m.normals.every(Number.isFinite));
  for(const [axis,sign,color] of [[1,1,2],[1,-1,0],[2,1,1],[2,-1,0]]){
    const v=m.normals.findIndex((n,i)=>i%3===axis&&sign*n>.99);
    assert.ok(v>=0);const c=m.colors.slice(v-axis,v-axis+3);assert.equal(c.indexOf(Math.max(...c)),color);
  }
  const profile=photoProfile(h);assert.equal(profile.mounts.length,12);assert.ok(profile.overhead.hull.length>50);
});

test('shipyard GLB contains standard geometry, survives local storage and flies in a recorded match',()=>{
  const b=standard(3,5,'Photographic cruiser');b.photoHull=fixture();
  const bytes=exportHull(b),copy=importHull(bytes.buffer);
  assert.deepEqual(copy,b);const json=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+new DataView(bytes.buffer).getUint32(12,true))));
  const mesh=buildHullMesh(b.photoHull);
  assert.equal(json.accessors[0].count,mesh.positions.length/3);
  assert.equal(json.accessors[3].count,mesh.indices.length);
  const items=new Map<string,string>();
  const storage={getItem:(key:string)=>items.get(key)??null,setItem:(key:string,value:string)=>items.set(key,value)};
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  try{
    storeDesign(copy);assert.deepEqual(loadDesigns()[0],b);
    const cfg=defaults('dogfight');cfg.fleets[0]=[loadDesigns()[0]];
    const start=createGame(cfg),left=defaultOrders(start,0),right=defaultOrders(start,1),out=resolve(start,left,right);
    const game=unpackFlight({version:2,mode:'solo',config:cfg,turns:[{orders:[left,right],replay:out.replay}],
      checkpoint:{state:out.state,drafts:null,first:null,hidden:false,side:0}});
    assert.deepEqual(game.checkpoint.state.ships[0].fit.photoHull,b.photoHull);
    storage.setItem=()=>{throw Error('Quota exceeded');};assert.throws(()=>storeDesign({...b,name:'Too large'}));assert.deepEqual(loadDesigns()[0],b);
  }finally{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else Reflect.deleteProperty(globalThis,'localStorage');}
});

test('invalid references and malformed shipyard exports cannot enter a fleet',()=>{
  assert.throws(()=>isolateReference({width:8,height:8,rgba:new Uint8ClampedArray(256)},40));
  assert.throws(()=>importHull(new ArrayBuffer(40)));
  const b=standard();b.photoHull=fixture();
  const bytes=exportHull(b);assert.throws(()=>importHull(bytes.buffer.slice(0,-1)));
  assert.equal(validBlueprint({...b,photoHull:{...b.photoHull,paint:'bad'}}),false);
  assert.equal(validBlueprint({...b,photoHull:{...b.photoHull,solid:b.photoHull.solid.replace(/[A-Za-z0-9+/]/g,'A')}}),false);
});

test('Babylon imports the exported ship as an indexed colored mesh in the game coordinate system',async()=>{
  const {NullEngine}=await import('@babylonjs/core/Engines/nullEngine.js');
  const {Scene}=await import('@babylonjs/core/scene.js');
  const {ImportMeshAsync}=await import('@babylonjs/core/Loading/sceneLoader.js');
  await import('@babylonjs/loaders/glTF/2.0/glTFLoader.js');
  await import('@babylonjs/loaders/glTF/glTFFileLoader.js');
  const engine=new NullEngine(),scene=new Scene(engine);scene.useRightHandedSystem=true;
  try{
    const b=standard();b.photoHull=fixture();const mesh=buildHullMesh(b.photoHull);
    const result=await ImportMeshAsync(exportHull(b),scene,{pluginExtension:'.glb'});
    const body=result.meshes.find(m=>m.getTotalVertices()>0)!;
    assert.ok(body);assert.equal(body.getTotalVertices(),mesh.positions.length/3);
    assert.equal(body.getIndices()?.length,mesh.indices.length);assert.ok(body.isVerticesDataPresent('color'));
  }finally{scene.dispose();engine.dispose();}
});
