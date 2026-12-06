import {Scene} from '@babylonjs/core/scene';
import {Vector3} from '@babylonjs/core/Maths/math.vector';
import {Color3,Color4} from '@babylonjs/core/Maths/math.color';
import type {DirectionalLight} from '@babylonjs/core/Lights/directionalLight';
import type {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import {ShadowGenerator} from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import {buildDrydock,frameEarth} from './drydock.ts';
import {CreateSphere} from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import {CreateLineSystem} from '@babylonjs/core/Meshes/Builders/linesBuilder';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {FresnelParameters} from '@babylonjs/core/Materials/fresnelParameters';
export function environment(scene:Scene,sun:DirectionalLight){
  const stars:Vector3[][]=[],colors:Color4[][]=[];let seed=1753;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<2200;i++){const y=rand()*2-1,a=rand()*2*Math.PI,r=Math.sqrt(1-y*y),p=new Vector3(650*r*Math.cos(a),650*y,650*r*Math.sin(a));
    const power=.25+rand()*.74;stars.push([p,p.add(new Vector3(.15+rand()*.57,.18,0))]);colors.push([new Color4(power,power*.91,power*.86,1),new Color4(power*.7,power*.85,power,1)]);}
  const sky=CreateLineSystem('Star field',{lines:stars,colors},scene);sky.alwaysSelectAsActiveMesh=true;sky.isPickable=false;
  let dock:ReturnType<typeof buildDrydock>|undefined;
  let shadows:ShadowGenerator|undefined;
  let berthAspect=0;
  function showDock(visible:boolean,aspect:number){
    if(visible&&!dock)dock=buildDrydock(scene);
    if(visible&&dock&&aspect!==berthAspect){
      frameEarth(scene.getMeshByName('Earth below refit berth')!.position,aspect);berthAspect=aspect;
    }
    if(dock&&dock.isEnabled()!==visible)dock.setEnabled(visible);
    if(shadows&&sun.shadowEnabled!==visible)sun.shadowEnabled=visible;
  }
  function updateDockShadows(hull:TransformNode){
    if(!dock)return;
    if(!shadows){
      sun.position.copyFrom(sun.direction).scaleInPlace(-16);
      sun.shadowFrustumSize=14;sun.shadowMinZ=2;sun.shadowMaxZ=31;
      shadows=new ShadowGenerator(1024,sun);
      shadows.usePercentageCloserFiltering=true;shadows.filteringQuality=ShadowGenerator.QUALITY_LOW;
      shadows.bias=.0003;shadows.normalBias=.009;shadows.darkness=.28;
    }
    const map=shadows.getShadowMap();
    if(map){
      map.renderList=[...dock.getChildMeshes().filter(m=>m.name.startsWith('Berth ·')),...hull.getChildMeshes()].filter(m=>m.isEnabled()&&m.getTotalVertices()>0);
      for(const mesh of map.renderList)mesh.receiveShadows=true;
      map.refreshRate=0;map.resetRefreshCounter();
    }
  }
  const shield=CreateSphere('local shield impact',{diameter:1,segments:28},scene);
  const surface=new StandardMaterial('shield interference',scene);surface.diffuseColor=new Color3(1,.48,.1);surface.emissiveColor=new Color3(.9,.23,.038);
  surface.alpha=.28;surface.backFaceCulling=false;surface.opacityFresnelParameters=new FresnelParameters();surface.opacityFresnelParameters.leftColor=Color3.White();surface.opacityFresnelParameters.rightColor=new Color3(.002,.002,.002);surface.opacityFresnelParameters.power=2;
  shield.material=surface;shield.setEnabled(false);return {sky,showDock,updateDockShadows,shield,surface};
}
