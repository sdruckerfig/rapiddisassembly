import {validBlueprint} from './catalog.ts';
import type {Blueprint} from './catalog.ts';
import {buildHullMesh} from './photo-hull.ts';

const format='rapid-disassembly.ship.v1',magic=0x46546c67;
export const maxHullFileBytes=8*1024*1024;
const align=(n:number)=>Math.ceil(n/4)*4;

// Standard indexed, vertex-colored glTF. Extras retain the editable fleet blueprint.
export function exportHull(fit:Blueprint){
  if(!validBlueprint(fit)||!fit.photoHull)throw Error('A valid blueprint with a custom hull is required.');
  return hullGlb(fit,true);
}

export function hullGlb(fit:Blueprint,editable=false){
  const m=buildHullMesh(fit.photoHull!);
  const rgba=new Uint8Array(m.colors.length/3*4);
  for(let i=0;i<rgba.length/4;i++){
    for(let k=0;k<3;k++)rgba[4*i+k]=Math.round(m.colors[3*i+k]*255);
    rgba[4*i+3]=255;
  }
  const buffers=[new Float32Array(m.positions),new Float32Array(m.normals),rgba,new Uint32Array(m.indices)];
  let size=0;
  const bufferViews=buffers.map((b,i)=>{const byteOffset=size;size+=align(b.byteLength);return {buffer:0,byteOffset,byteLength:b.byteLength,target:i===3?34963:34962};});
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  m.positions.forEach((n,i)=>{min[i%3]=Math.min(min[i%3],n);max[i%3]=Math.max(max[i%3],n);});
  const count=m.positions.length/3;
  const doc={
    asset:{version:'2.0',generator:'Rapid Disassembly Shipyard',extras:editable?{format,blueprint:fit}:undefined},scene:0,
    scenes:[{name:fit.name,nodes:[0]}],nodes:[{name:'Custom hull',mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,COLOR_0:2},indices:3,material:0}]}],
    materials:[{pbrMetallicRoughness:{metallicFactor:.18,roughnessFactor:.67}}],
    buffers:[{byteLength:size}],bufferViews,accessors:[
      {bufferView:0,componentType:5126,count,type:'VEC3',min,max},{bufferView:1,componentType:5126,count,type:'VEC3'},
      {bufferView:2,componentType:5121,count,type:'VEC4',normalized:true},{bufferView:3,componentType:5125,count:m.indices.length,type:'SCALAR'}
    ]
  };
  const json=new TextEncoder().encode(JSON.stringify(doc)),j=align(json.length),bytes=new Uint8Array(28+j+size),head=new DataView(bytes.buffer);
  head.setUint32(0,magic,true);head.setUint32(4,2,true);head.setUint32(8,bytes.length,true);
  head.setUint32(12,j,true);head.setUint32(16,0x4e4f534a,true);
  bytes.fill(32,20,20+j);bytes.set(json,20);
  head.setUint32(20+j,size,true);head.setUint32(24+j,0x004e4942,true);
  buffers.forEach((b,i)=>bytes.set(new Uint8Array(b.buffer),28+j+bufferViews[i].byteOffset));
  return bytes;
}

// Read the shipyard's editable representation. External scene resources are never loaded.
export function importHull(buffer:ArrayBuffer):Blueprint{
  const view=new DataView(buffer),len=view.byteLength;
  if(len<28||len>maxHullFileBytes||view.getUint32(0,true)!==magic||view.getUint32(4,true)!==2||view.getUint32(8,true)!==len)throw Error('Choose a shipyard GLB export.');
  const j=view.getUint32(12,true);
  if(j>256*1024||j%4||28+j>len||view.getUint32(16,true)!==0x4e4f534a||
     view.getUint32(24+j,true)!==0x004e4942||view.getUint32(20+j,true)!==len-28-j)throw Error('Incomplete ship model file.');
  let extras;
  try{extras=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,j))).asset?.extras;}catch{throw Error('Invalid ship model metadata.');}
  if(extras?.format!==format||!validBlueprint(extras.blueprint)||!extras.blueprint.photoHull)throw Error('This GLB lacks a valid shipyard blueprint.');
  return extras.blueprint;
}
