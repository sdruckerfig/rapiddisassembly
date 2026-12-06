import type {Scene} from '@babylonjs/core/scene';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {VertexData} from '@babylonjs/core/Meshes/mesh.vertexData';
import {CreateBoxVertexData} from '@babylonjs/core/Meshes/Builders/boxBuilder';
import {CreateCylinderVertexData} from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import {Texture} from '@babylonjs/core/Materials/Textures/texture';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Color3} from '@babylonjs/core/Maths/math.color';
import {Quaternion,Vector3} from '@babylonjs/core/Maths/math.vector';
import {CreateSphere} from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import {FresnelParameters} from '@babylonjs/core/Materials/fresnelParameters';
import {DirectionalLight} from '@babylonjs/core/Lights/directionalLight';
import {SpotLight} from '@babylonjs/core/Lights/spotLight';

type Point=[number,number,number];
const finishes={
  ceramic:'#b2bab7', framing:'#606e76', graphite:'#29363e', copper:'#ac6437',
  glazing:'#173343', windows:'#ffe3a9', lamps:'#d0f3ff', beacon:'#ff7441'
};

// Keep the distant globe within the opening composition on narrow viewports.
export function frameEarth(position:Vector3,aspect:number){
  const shift=Math.max(0,112-70*aspect);
  position.set(-269+shift*.867,-91,248+shift*.498);
}
// One static mesh per finish keeps hundreds of structural members cheap to orbit.
export function buildDrydock(scene:Scene){
  const dock=new TransformNode('Orbital refit berth',scene);
  const cube=CreateBoxVertexData({size:1});
  const cylinder=CreateCylinderVertexData({height:1,diameter:1,tessellation:16});
  const batches=new Map<keyof typeof finishes,{positions:number[];normals:number[];uvs:number[];indices:number[]}>();
  function box(finish:keyof typeof finishes,center:Point,size:Point,rotation=Quaternion.Identity(),shape=cube){
    let batch=batches.get(finish);
    if(!batch){batch={positions:[],normals:[],uvs:[],indices:[]};batches.set(finish,batch);}
    const start=batch.positions.length/3,vertex=new Vector3(),normal=new Vector3();
    for(let i=0;i<shape.positions!.length;i+=3){
      Vector3.FromArrayToRef(shape.positions!,i,vertex);
      vertex.set(vertex.x*size[0],vertex.y*size[1],vertex.z*size[2]).rotateByQuaternionToRef(rotation,vertex);
      batch.positions.push(vertex.x+center[0],vertex.y+center[1],vertex.z+center[2]);
      Vector3.FromArrayToRef(shape.normals!,i,normal);normal.rotateByQuaternionToRef(rotation,normal);
      batch.normals.push(normal.x,normal.y,normal.z);
      const x=vertex.x+center[0],y=vertex.y+center[1],z=vertex.z+center[2];
      const ax=Math.abs(normal.x),ay=Math.abs(normal.y),az=Math.abs(normal.z);
      if(ay>=ax&&ay>=az)batch.uvs.push(x,z);
      else batch.uvs.push(ax>az?z:x,y);
    }
    for(const index of shape.indices!)batch.indices.push(start+index);
  }
  function strut(finish:keyof typeof finishes,start:Point,end:Point,width:number,depth=width){
    const line=Vector3.FromArray(end).subtractInPlace(Vector3.FromArray(start)),length=line.length();
    const rotation=Quaternion.Identity();
    Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly,line.scaleInPlace(1/length),rotation);
    box(finish,[(start[0]+end[0])/2,(start[1]+end[1])/2,(start[2]+end[2])/2],[width,length,depth],rotation);
  }
  // Pressurised access galleries flank an open keel. The lower near gallery leaves
  // a clear inspection sightline while the far side carries the crane runway.
  const ribs=[-5.4,-3.6,-1.8,0,1.8,3.6,5.4];
  for(const side of [-1,1]){
    const z=side*2.65,level=side>0?1.0:-1.4;
    box('framing',[0,-2.35,z],[11.5,.3,.48]);
    box('graphite',[0,level,z],[11.45,.46,.46]);
    box('ceramic',[0,level+.24,z],[11.55,.10,.55]);
    for(const x of ribs){
      box('ceramic',[x,level,z],[.37,.52,.58]);
      for(const rail of [-.17,.17])strut('framing',[x+rail,-2.36,z],[x+rail,level,z],.085);
      strut('framing',[x-.17,-2.32,z],[x+.17,level,z],.055);
      box('copper',[x,level+.31,z],[.32,.07,.42]);
      if(x===5.4)continue;
      for(let j=0;j<7;j++){
        const wx=x+.30+j*.20;
        for(const face of [-1,1])box(j===2?'glazing':'windows',[wx,level+.035,z+face*.233],[.12,.095,.012]);
      }
      strut('framing',[x,-2.34,z],[x+1.8,level-.18,z],.075);
      box('copper',[x+.9,-2.49,z+side*.18],[1.83,.07,.075]);
    }
  }
  for(const x of ribs){
    // Triangulated transverse frames and the segmented overhead crane rail.
    box('framing',[x,-2.4,0],[.17,.18,5.45]);
    strut('framing',[x,-2.42,-2.65],[x,-1.51,-1.7],.09);
    strut('framing',[x,-1.51,-1.7],[x,-2.42,-.75],.09);
    box('framing',[x,-1.51,-1.7],[.22,.12,1.95]);
    for(const dx of [-.14,.14]){
      strut('ceramic',[x+dx,1.21,2.65],[x+dx,2.62,2.14],.095);
      strut('framing',[x+dx,2.62,2.14],[x+dx,2.95,1.38],.10);
    }
    strut('framing',[x-.14,1.26,2.64],[x+.14,2.62,2.14],.045);
    box('graphite',[x,2.91,1.42],[.48,.18,.28]);
    box('lamps',[x,2.807,1.42],[.39,.035,.21]);
    box('beacon',[x,2.69,2.12],[.095,.075,.095]);
  }
  box('framing',[0,2.64,2.14],[11.15,.14,.19]);
  box('copper',[0,2.93,1.43],[11.15,.075,.09]);
  box('graphite',[0,-2.29,0],[11.36,.44,.65]);
  for(const x of [-1.8,0]){
    box('ceramic',[x,-1.92,0],[.64,.40,.63]);
    box('framing',[x,-1.21,0],[.28,1.1,.34]);
    box('copper',[x,-.71,0],[.34,.21,.41]);
    box('graphite',[x,-.46,0],[.42,.41,.56]);
  }
  // Open-ended portal frames carry the overhead tracks. Their paired chords
  // give the berth depth while leaving the top and broadside open to inspection.
  for(const x of [-5.4,5.4]){
    const profile:[number,number][]=[[-1.52,-2.65],[1.26,-2.89],[2.52,-2.20],[2.94,-1.4],[2.94,1.43]];
    for(let i=1;i<profile.length;i++){
      const [y0,z0]=profile[i-1],[y1,z1]=profile[i];
      for(const dx of [-.19,.19])strut('ceramic',[x+dx,y0,z0],[x+dx,y1,z1],.093);
      for(let j=0;j<4;j++){
        const a=j/4,b=(j+1)/4,dx=j%2?.19:-.19;
        strut('framing',[x+dx,y0+(y1-y0)*a,z0+(z1-z0)*a],[x-dx,y0+(y1-y0)*b,z0+(z1-z0)*b],.053);
      }
      box('framing',[x,y1,z1],[.51,.17,.18]);
    }
    box('graphite',[x,2.94,-1.4],[.49,.24,.39]);
    box('lamps',[x,2.808,-1.4],[.38,.03,.28]);
  }
  // Pressure vessels and piping share bulkheads with the access tunnel.
  const horizontal=Quaternion.RotationAxis(Vector3.Forward(),Math.PI/2);
  for(const x of [-3.6,0,3.6]){
    box('graphite',[x,.78,3.05],[2.95,.28,.55]);
    box('ceramic',[x,.71,3.38],[.60,2.74,.60],horizontal,cylinder);
    for(const dx of [-1.29,-.51,.51,1.29])box('framing',[x+dx,.71,3.38],[.65,.10,.65],horizontal,cylinder);
    box('copper',[x,.99,3.46],[2.89,.065,.065]);
  }
  // Two folded servicing arms stay on their tracks when the ship changes class.
  for(const x of [-2.7,2.7]){
    const shoulder:Point=[x,.76,2.44],elbow:Point=[x+.46,.30,2.11],wrist:Point=[x+.29,-.03,1.72];
    box('graphite',shoulder,[.52,.37,.48]);
    strut('copper',shoulder,elbow,.135);strut('ceramic',elbow,wrist,.11);
    for(const joint of [shoulder,elbow,wrist])box('framing',joint,[.22,.22,.23],horizontal,cylinder);
    box('graphite',wrist,[.24,.20,.22]);
  }
  for(const x of [-4.5,-2.7,-.9,.9,2.7,4.5]){
    box('graphite',[x,-1.37,-2.33],[1.56,.085,.47]);
    for(let j=0;j<10;j++)box('framing',[x-.71+j*.155,-1.314,-2.33],[.07,.028,.47]);
  }
  // Dock control projects out from the aft end of the far access gallery.
  box('ceramic',[-4.7,1.44,2.8],[1.69,.61,.93]);
  box('glazing',[-4.7,1.52,2.32],[1.52,.25,.05]);
  for(let i=0;i<8;i++)box(i%3?'windows':'glazing',[-5.36+i*.19,1.54,2.29],[.145,.16,.022]);
  box('framing',[-4.7,1.81,2.79],[1.82,.13,1.04]);
  const plating=new Texture('/hulls/ceramic.jpg',scene);
  for(const [finish,batch] of batches){
    const mesh=new Mesh('Berth · '+finish,scene),data=new VertexData();
    Object.assign(data,batch);data.applyToMesh(mesh);
    const mat=new StandardMaterial('Dock '+finish,scene);
    mat.diffuseColor=Color3.FromHexString(finishes[finish]).toLinearSpace();
    if(finish==='ceramic'||finish==='graphite')mat.diffuseTexture=plating;
    mat.specularColor=new Color3(.27,.32,.35);mat.specularPower=52;
    if(finish==='windows'||finish==='lamps'||finish==='beacon')mat.emissiveColor=mat.diffuseColor.scale(1.65);
    mesh.material=mat;mesh.parent=dock;mesh.isPickable=false;mesh.freezeWorldMatrix();
  }
  const flood=new SpotLight('Berth floodlights',new Vector3(-1.8,2.75,1.4),new Vector3(.35,-1,-.45).normalize(),1.72,2,scene);
  flood.diffuse=new Color3(.78,.89,1);flood.intensity=8;flood.range=8;flood.parent=dock;
  const earth=CreateSphere('Earth below refit berth',{diameter:61,segments:64},scene);
  earth.parent=dock;earth.position.set(-269,-91,248);earth.rotation.set(.03,-1.18,-.13);earth.isPickable=false;
  const ocean=new StandardMaterial('Earth daylight',scene);
  // The sphere's north pole uses V=0, the top row of the geographic map.
  ocean.diffuseTexture=new Texture('/art/earth-daylight.jpg',scene,false,false);
  for(const light of scene.lights)light.excludedMeshes.push(earth);
  const daylight=new DirectionalLight('Earth sunlight',new Vector3(-.77,-.41,-.25).normalize(),scene);
  daylight.includedOnlyMeshes=[earth];daylight.intensity=1.38;daylight.parent=dock;
  ocean.specularColor=Color3.Black();
  ocean.emissiveFresnelParameters=new FresnelParameters();
  ocean.emissiveFresnelParameters.leftColor=new Color3(.10,.29,.53);
  ocean.emissiveFresnelParameters.rightColor=Color3.Black();ocean.emissiveFresnelParameters.power=6;
  earth.material=ocean;
  return dock;
}
