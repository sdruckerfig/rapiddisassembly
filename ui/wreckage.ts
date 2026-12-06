import type {Node} from '@babylonjs/core/node.js';
import {Matrix,Vector3} from '@babylonjs/core/Maths/math.vector.js';
import {Geometry} from '@babylonjs/core/Meshes/geometry.js';
import {Mesh} from '@babylonjs/core/Meshes/mesh.js';
import {SubMesh} from '@babylonjs/core/Meshes/subMesh.js';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode.js';
import {VertexData} from '@babylonjs/core/Meshes/mesh.vertexData.js';
import {breakupDuration} from './director.ts';

function randomSequence(id:string){
  let seed=2166136261;
  for(const char of id)seed=Math.imul(seed^char.charCodeAt(0),16777619);
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

interface HullSection {
  pivot:TransformNode;center:Vector3;velocity:Vector3;spin:Vector3;delay:number;triangles:number;
}

// Hulls use the same shipyard coordinates, with +X toward the bow. Slant the
// breaks across the keel so the nose, nacelles and armor tear off unevenly.
function sectionAt(x:number,y:number,z:number){
  const band=Math.max(0,Math.min(4,Math.floor((x+3.5+.35*z+.45*y)/1.4)));
  const lateral=z+.23*Math.sin(x*1.9)+.2*y;
  return band*3+(lateral<-.45?0:lateral>.45?2:1);
}

export class HullWreckage {
  private readonly debris:TransformNode;
  private readonly intact:TransformNode[];
  private readonly sections=new Map<number,HullSection>();
  private lastAge:number|undefined;
  get hasFragments(){return this.sections.size>0;}

  constructor(hull:TransformNode,id:string){
    const scene=hull.getScene();
    this.intact=hull.getChildTransformNodes(true).filter(n=>n.isEnabled(false));
    const sources=hull.getChildMeshes();
    this.debris=new TransformNode('Separated hull',scene);
    this.debris.parent=hull;
    this.debris.setEnabled(false);
    const inverseHull=Matrix.Invert(hull.computeWorldMatrix(true));
    for(const source of sources){
      if(!(source instanceof Mesh)||!source.getTotalIndices()||source.name.startsWith('exhaust')||!source.isVisible)continue;
      let branch:Node|null=source;
      while(branch&&branch!==hull&&branch.isEnabled(false))branch=branch.parent;
      if(branch!==hull)continue;
      const data=VertexData.ExtractFromMesh(source,true,true);
      data.transform(source.computeWorldMatrix(true).multiply(inverseHull));
      const positions=data.positions,indices=data.indices;
      if(!positions||!indices)continue;
      const sorted:number[]=[];
      const slices=[];
      for(const surface of source.subMeshes){
        const groups=new Map<number,number[]>();
        for(let i=surface.indexStart;i<surface.indexStart+surface.indexCount;i+=3){
          const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
          const x=(positions[a]+positions[b]+positions[c])/3;
          const y=(positions[a+1]+positions[b+1]+positions[c+1])/3;
          const z=(positions[a+2]+positions[b+2]+positions[c+2])/3;
          const cell=sectionAt(x,y,z);
          let section=this.sections.get(cell);
          if(!section){
            const pivot=new TransformNode('Hull section '+cell,scene);
            pivot.parent=this.debris;
            section={pivot,center:Vector3.Zero(),velocity:Vector3.Zero(),spin:Vector3.Zero(),delay:0,triangles:0};
            this.sections.set(cell,section);
          }
          section.center.addInPlaceFromFloats(x,y,z);
          section.triangles++;
          let group=groups.get(cell);
          if(!group){group=[];groups.set(cell,group);}
          group.push(indices[i],indices[i+1],indices[i+2]);
        }
        for(const [cell,group] of groups){
          slices.push({cell,material:surface.getMaterial(),start:sorted.length,count:group.length});
          for(const index of group)sorted.push(index);
        }
      }
      if(!slices.length)continue;
      // One copy of the painted surface; the moving pieces share its vertex buffers.
      data.indices=sorted;
      const geometry=new Geometry(Geometry.RandomId(),scene,data);
      for(const slice of slices){
        const panel=new Mesh(source.name+' fragment',scene);
        panel.parent=this.sections.get(slice.cell)!.pivot;
        panel.material=slice.material;
        panel.sideOrientation=source.sideOrientation;
        panel.isPickable=false;
        geometry.applyToMesh(panel);
        panel.releaseSubMeshes();
        new SubMesh(0,0,positions.length/3,slice.start,slice.count,panel);
      }
    }
    for(const [cell,s] of this.sections){
      const random=randomSequence(id+'/'+cell);
      s.center.scaleInPlace(1/s.triangles);
      for(const panel of s.pivot.getChildMeshes())panel.position.copyFrom(s.center).negateInPlace();
      s.velocity.set(s.center.x*.68+random()-.5,s.center.y+(random()-.5)*2,s.center.z+(random()-.5)*.9)
        .normalize().scaleInPlace(2.2+random()*3.6);
      s.spin.set(random()-.5,random()-.5,random()-.5).scaleInPlace(7);
      s.delay=.02+random()*.12+Math.max(0,s.center.x+3)*.026;
    }
  }

  pose(age:number|undefined){
    if(age===this.lastAge)return;
    if((age===undefined)!==(this.lastAge===undefined)){
      for(const branch of this.intact)branch.setEnabled(age===undefined);
      this.debris.setEnabled(age!==undefined);
    }
    this.lastAge=age;
    if(age===undefined)return;
    for(const section of this.sections.values()){
      const elapsed=Math.max(0,Math.min(age,breakupDuration)-section.delay);
      const travel=1-Math.exp(-1.25*elapsed);
      section.velocity.scaleToRef(travel,section.pivot.position).addInPlace(section.center);
      section.spin.scaleToRef(travel,section.pivot.rotation);
    }
  }
}

type Point={x:number;y:number};
const scatter=randomSequence('hull ejecta');
const sparks=Array.from({length:46},()=>({
  angle:scatter()*Math.PI*2,depth:.35+scatter()*.65,speed:1.4+scatter()*3.5,
  delay:scatter()*.16,life:.4+scatter()*1.15,size:.55+scatter()*1.25
}));
const plumes=Array.from({length:9},()=>({
  x:(scatter()-.5)*1.45,y:(scatter()-.5)*.65,r:.26+scatter()*.42,delay:scatter()*.24,
  roll:scatter()*Math.PI*2,spin:scatter()-.5
}));
const silhouette=sparks.slice(0,10);
let plumeAtlas:HTMLCanvasElement|undefined;
function makePlumeAtlas(){
  // Paint hot gas and cooling vapor from the same density field so their
  // turbulent edges match as a plume cools. Both sprites are reused per frame.
  const size=128,atlas=document.createElement('canvas');
  atlas.width=size*2;atlas.height=size;
  const ctx=atlas.getContext('2d')!,pixels=ctx.createImageData(atlas.width,size);
  const rand=randomSequence('expanding vapor'),noise=Float32Array.from({length:1024},rand);
  const sample=(x:number,y:number)=>noise[(x&31)+(y&31)*32];
  const field=(x:number,y:number)=>{
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
    const sx=u*u*(3-2*u),sy=v*v*(3-2*v);
    const top=sample(i,j)*(1-sx)+sample(i+1,j)*sx;
    const bottom=sample(i,j+1)*(1-sx)+sample(i+1,j+1)*sx;
    return top*(1-sy)+bottom*sy;
  };
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size*2-1,v=(y+.5)/size*2-1;
    const a=u*3+field(u*2+7,v*2)*1.6,b=v*3+field(u*2,v*2+9)*1.6;
    const eddy=field(a,b)*.54+field(a*2.4+6,b*2.4)*.30+field(a*6.5,b*6.5+5)*.16;
    const density=.88-Math.hypot(u,v)+(eddy-.5)*.74;
    const alpha=Math.max(0,Math.min(1,density*4.8));
    const heat=Math.max(0,Math.min(1,density*.58+(eddy-.32)*1.6));
    const i=(y*atlas.width+x)*4,j=i+size*4;
    pixels.data[i]=140+Math.min(1,heat*2.4)*115;
    pixels.data[i+1]=24+218*heat**1.25;pixels.data[i+2]=8+183*heat**2.8;
    pixels.data[i+3]=255*alpha;
    const ash=34+eddy*67;
    pixels.data[j]=ash*1.14;pixels.data[j+1]=ash;pixels.data[j+2]=ash*.94;
    pixels.data[j+3]=220*alpha;
  }
  ctx.putImageData(pixels,0,0);
  return atlas;
}

// The glow and ejecta are composited in screen space over the moving 3D hull.
// All their phases sample the replay time, including when the player scrubs.
export function drawRupture(ctx:CanvasRenderingContext2D,p:Point,radius:number,heading:number,age:number){
  if(age<0||age>2.2)return;
  ctx.save();
  ctx.translate(p.x,p.y);
  ctx.rotate(heading);
  ctx.scale(radius,radius);
  ctx.globalCompositeOperation='lighter';
  const atlas=plumeAtlas??=makePlumeAtlas(),tile=atlas.height;
  for(const plume of plumes){
    const t=age-plume.delay;
    if(t<0||t>2.2)continue;
    const r=plume.r*(.32+1.5*(1-Math.exp(-3.8*t)));
    const drift=1+.68*t;
    ctx.save();ctx.translate(plume.x*drift,plume.y*drift);ctx.rotate(plume.roll+t*plume.spin);
    ctx.globalCompositeOperation='source-over';
    ctx.globalAlpha=.28*Math.sin(Math.PI*t/2.2);
    ctx.drawImage(atlas,tile,0,tile,tile,-r,-r,r*2,r*2);
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=Math.min(1,t*18)*Math.max(0,1-t/1.45)**2.15*.93;
    ctx.drawImage(atlas,0,0,tile,tile,-r,-r,r*2,r*2);
    ctx.restore();
  }
  if(age<.95){
    ctx.save();
    ctx.rotate(-heading-.12);
    const front=.12+2.85*(1-Math.exp(-2.8*age));
    ctx.globalAlpha=.69*(1-age/.95)**2;
    ctx.beginPath();ctx.ellipse(0,0,front,front*.36,0,0,Math.PI*2);
    ctx.lineWidth=.014+.017*(1-age/.95);ctx.strokeStyle='#ffd49b';ctx.stroke();
    ctx.scale(1,.075);
    const flare=ctx.createRadialGradient(0,0,0,0,0,2.9);
    flare.addColorStop(0,'#ffefd0');flare.addColorStop(.24,'#ffc388a8');flare.addColorStop(1,'#ff9a3700');
    ctx.globalAlpha=.8*Math.exp(-5*age);ctx.fillStyle=flare;ctx.fillRect(-2.9,-2.9,5.8,5.8);
    ctx.restore();
  }
  for(const spark of sparks){
    const t=age-spark.delay;
    if(t<=0||t>=spark.life)continue;
    const dx=Math.cos(spark.angle),dy=Math.sin(spark.angle)*spark.depth;
    const distance=.08+spark.speed*t;
    const tail=Math.min(distance,.04+spark.speed*.065)*(1-t/spark.life);
    ctx.globalAlpha=Math.min(1,t*28)*(1-t/spark.life);
    ctx.strokeStyle=spark.depth>.7?'#ffe7ad':'#ff8c43';ctx.lineWidth=spark.size/radius;
    ctx.beginPath();ctx.moveTo(dx*(distance-tail),dy*(distance-tail));ctx.lineTo(dx*distance,dy*distance);ctx.stroke();
  }
  ctx.restore();
}

export function drawWreckContact(ctx:CanvasRenderingContext2D,p:Point,radius:number,heading:number,age:number){
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(heading);
  const spread=1-Math.exp(-1.25*age);
  ctx.fillStyle='#8d999e';ctx.strokeStyle='#526269';ctx.lineWidth=1;
  for(const shard of silhouette){
    const distance=radius*(.18+spread*shard.speed*.43);
    ctx.save();ctx.translate(Math.cos(shard.angle)*distance,Math.sin(shard.angle)*distance*shard.depth);
    ctx.rotate(shard.angle+spread*shard.speed);const size=radius*(.12+shard.size*.07);
    ctx.beginPath();ctx.moveTo(-size,-size*.4);ctx.lineTo(size*.6,-size*.3);ctx.lineTo(size,.25*size);
    ctx.lineTo(-size*.25,size*.6);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  }
  ctx.restore();
}
