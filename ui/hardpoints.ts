import {Vector3} from '@babylonjs/core/Maths/math.vector';
import {Color3} from '@babylonjs/core/Maths/math.color';
import {PBRMaterial} from '@babylonjs/core/Materials/PBR/pbrMaterial';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import {CreateCylinder} from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type {Scene} from '@babylonjs/core/scene';
import type {Blueprint,Side} from '../game/catalog.ts';

import {hardpointPosition} from './schematic-data.ts';

export function equipMounts(root:TransformNode,fit:Blueprint,scene:Scene,side:Side=0){
  const key=fit.mounts.map(m=>m.type+'/'+m.mask).join(',');
  const old=root.getChildTransformNodes(true).find(n=>n.name==='Mounted banks');
  if(old?.metadata===key)return old;
  old?.dispose();
  const group=new TransformNode('Mounted banks',scene);group.parent=root;group.metadata=key;
  function finish(name:string,color:string,metal:number,roughness:number){
    const existing=scene.getMaterialByName(name);
    if(existing)return existing;
    const material=new PBRMaterial(name,scene);material.albedoColor=Color3.FromHexString(color).toLinearSpace();
    material.metallic=metal;material.roughness=roughness;return material;
  }
  const armor=finish('Bank fairing','#a8b2b4',.55,.36),steel=finish('Bank mechanisms','#646c73',.83,.31);
  const aperture=finish('Emitter optics','#243641',.38,.18);
  for(const mesh of root.getChildMeshes())if(mesh.name.startsWith('turrets'))mesh.setEnabled(false);
  fit.mounts.forEach((m,i)=>{
    const socket=new TransformNode('Mount '+String.fromCharCode(65+i),scene);socket.parent=group;
    const position=hardpointPosition(i,fit.size,side,fit.photoHull);socket.position=new Vector3(position.x,position.y,position.z);
    const aim=Array.from({length:8},(_,s)=>s).find(s=>(m.mask&(1<<s))!==0)??0;
    socket.rotation.y=(m.mask&129)?0:-(aim+.5)*Math.PI/4;
    const heavy=m.type==='plasma'||m.type==='disruptor'||m.type==='buster';
    const groups=new Map<typeof armor,Mesh[]>();
    function turned(material:typeof armor,x:number,y:number,z:number,height:number,top:number,bottom:number,axial=false,segments=24){
      const piece=CreateCylinder('Bank component',{height,diameterTop:top,diameterBottom:bottom,tessellation:segments},scene);
      piece.position.set(x,y,z);
      if(axial)piece.rotation.z=-Math.PI/2;
      const parts=groups.get(material)??[];parts.push(piece);groups.set(material,parts);
    }
    const width=heavy?.40:.33;
    turned(steel,0,-.045,0,.105,width,width);
    turned(armor,-.025,.048,0,.13,width*.78,width*1.06,false,8);
    turned(steel,-.055,.12,0,.024,width*.6,width*.68,false,8);
    if(m.type==='railgun'){
      for(const z of [-.045,.045])turned(steel,.28,.08,z,.56,.049,.078,true,4);
    }else if(m.type==='missile'||m.type==='buster'){
      const ports=m.type==='buster'?[0]:[-.065,.065],bore=m.type==='buster'?.23:.115;
      for(const z of ports){
        turned(armor,.09,.10,z,.28,bore,bore*1.15,true,12);
        turned(aperture,.234,.10,z,.012,bore*.79,bore*.79,true);
      }
    }else for(const z of (heavy?[-.079,.079]:[0])){
      turned(armor,.125,.065,z,.19,.105,.138,true);
      turned(steel,.285,.065,z,.24,.060,.082,true);
      turned(armor,.385,.065,z,.068,.083,.087,true);
      turned(aperture,.421,.065,z,.005,.053,.053,true);
    }
    for(const [material,parts] of groups){
      const assembly=Mesh.MergeMeshes(parts,true)!;
      assembly.name=material===armor?'Turret ring':'Bank fittings';assembly.material=material;assembly.parent=socket;
    }
  });
  return group;
}
