import {hullGlb} from '../game/hull-file.ts';
import type {Blueprint} from '../game/catalog.ts';
import type {Material} from '@babylonjs/core/Materials/material';
import './codecs.ts';
import type {AbstractEngine} from '@babylonjs/core/Engines/abstractEngine';
import {Engine} from '@babylonjs/core/Engines/engine';
import {Scene} from '@babylonjs/core/scene';
import {ArcRotateCamera} from '@babylonjs/core/Cameras/arcRotateCamera';
import {Camera} from '@babylonjs/core/Cameras/camera';
import {Vector3,Matrix} from '@babylonjs/core/Maths/math.vector';
import {Color3,Color4} from '@babylonjs/core/Maths/math.color';
import {HemisphericLight} from '@babylonjs/core/Lights/hemisphericLight';
import {DirectionalLight} from '@babylonjs/core/Lights/directionalLight';
import {PointLight} from '@babylonjs/core/Lights/pointLight';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {CubeTexture} from '@babylonjs/core/Materials/Textures/cubeTexture';
import '@babylonjs/core/Materials/Textures/Loaders/envTextureLoader';
import {Texture} from '@babylonjs/core/Materials/Textures/texture';
import {ImageProcessingConfiguration} from '@babylonjs/core/Materials/imageProcessingConfiguration';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import {CreateSphere} from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import {ImportMeshAsync} from '@babylonjs/core/Loading/sceneLoader';
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import '@babylonjs/loaders/glTF/glTFFileLoader';
import type {ViewData} from './space-types.ts';
import type {Frame,Pose} from '../game/state.ts';
import {coastTrack,frameAt,predict} from '../game/combat.ts';
import {equipMounts} from './hardpoints.ts';
import {battleFov,battleHullScale,breakupDuration,breakupLead,bridgeCamera,bridgeProjection,fleetCamera,metersPerSceneUnit,wreckAge} from './director.ts';
import {drawRupture,drawWreckContact,HullWreckage} from './wreckage.ts';
import {environment} from './environment.ts';
type V={x:number;y:number};
const GOLD='#efb778',BLUE='#64e1e0',WHITE='#f7ecd6';
function starMap(seed:number,n:number){
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  return Array.from({length:n},()=>[rand(),rand(),.2+rand()*.8,rand()<.04?1.25:.65]);
}
const stars=starMap(3442,530);
export function initialFrame(d:ViewData):Frame{
  return d.frame??{t:0,ships:d.state?.ships.map(h=>({id:h.id,x:h.x,y:h.y,a:h.a,hp:h.hp,fuel:h.fuel,vx:h.vx,vy:h.vy,side:h.side,status:h.status,burn:false}))??[],contacts:d.state?.contacts??[]};
}
export class FlightView{
  private onboard?:ReturnType<typeof bridgeCamera>;
  private readonly wreckage=new WeakMap<TransformNode,HullWreckage>();
  private blastLight?:PointLight;
  private readonly labelFamily:string;
  private readonly readoutFont:string;
  canvas:HTMLCanvasElement; hud:HTMLCanvasElement;ctx:CanvasRenderingContext2D;
  engine?:AbstractEngine;scene?:Scene;cam?:ArcRotateCamera;nodes=new Map<string,TransformNode>();sources=new Map<string,{url:string;hull?:Blueprint['photoHull'];materials:Set<Material>}>();dead=false;
  decor?:ReturnType<typeof environment>;
  planet?:ReturnType<typeof CreateSphere>;animation=0;origin:V={x:0,y:0};scale=8;pan=0;tilt=0;viewReset=0;pointers=new Map<number,V>();
  lastFit='';ref?:ViewData; cachedPlan:{t:number;x:number;y:number;a:number}[]=[];coast:typeof this.cachedPlan=[];contactTrack:typeof this.cachedPlan=[];key='';
  width=0;height=0;dpr=1;feedback:(message:string)=>void;lastMode='';observer:ResizeObserver;
  constructor(canvas:HTMLCanvasElement,hud:HTMLCanvasElement,privateData:()=>ViewData,feedback:(message:string)=>void,existing?:AbstractEngine){
    const hudStyle=getComputedStyle(hud);
    this.labelFamily=hudStyle.fontFamily;
    this.readoutFont='500 13px '+hudStyle.getPropertyValue('--font-mono').trim();
    this.canvas=canvas;this.hud=hud;this.ctx=hud.getContext('2d')!;this.feedback=feedback;this.ref=privateData();
    try{
      const engine=existing??new Engine(canvas,true,{stencil:true,preserveDrawingBuffer:false,powerPreference:'high-performance'},false);
      if(engine instanceof Engine&&engine.webGLVersion<2){engine.dispose();throw Error('WebGL 2 unavailable');}
      this.engine=engine;const scene=this.scene=new Scene(engine);scene.useRightHandedSystem=true;scene.clearColor=new Color4(.018,.03,.044,1);
      const cam=this.cam=new ArcRotateCamera('observer',-1.2,1.2,11,Vector3.Zero(),scene);
      cam.minZ=.05;cam.maxZ=2000;scene.activeCamera=cam;
      scene.environmentTexture=CubeTexture.CreateFromPrefilteredData('/hulls/orbital-light.env',scene);
      scene.environmentIntensity=.95;
      const ambient=new HemisphericLight('skylight',new Vector3(0,1,0),scene);
      ambient.intensity=.45;ambient.diffuse=new Color3(.77,.86,1);ambient.groundColor=new Color3(.27,.22,.20);
      const sun=new DirectionalLight('primary',new Vector3(-.45,-.78,-.5),scene);sun.intensity=1.85;sun.diffuse=new Color3(1,.86,.69);
      const rim=new DirectionalLight('reflected light',new Vector3(.55,-.13,.75),scene);rim.intensity=.90;rim.diffuse=new Color3(.42,.68,1);
      scene.imageProcessingConfiguration.toneMappingEnabled=true;scene.imageProcessingConfiguration.toneMappingType=ImageProcessingConfiguration.TONEMAPPING_ACES;scene.imageProcessingConfiguration.contrast=1.04;
      this.decor=environment(scene,sun);
      const globe=this.planet=CreateSphere('terminator',{diameter:164,segments:96},scene);
      const material=new StandardMaterial('ochre regolith',scene);
      const tex=new Texture('/art/regolith.jpg',scene);material.diffuseTexture=tex;material.diffuseColor=new Color3(.88,.76,.76);material.specularColor=Color3.Black();globe.material=material;
      engine.onContextLostObservable.add(()=>feedback('Graphics paused. Restoring the scene…'));
      engine.onContextRestoredObservable.add(()=>feedback(''));
    }catch{feedback('Tactical display active · 3D graphics unavailable');}
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(hud.parentElement!);this.resize();
    this.hud.addEventListener('pointerdown',this.down);this.hud.addEventListener('pointermove',this.move);this.hud.addEventListener('pointerup',this.up);this.hud.addEventListener('lostpointercapture',this.up);this.hud.addEventListener('pointercancel',this.up);this.hud.addEventListener('wheel',this.wheel,{passive:false});
    const draw=()=>{if(this.dead)return;this.ref=privateData();this.draw(this.ref);};
    if(this.engine&&this.scene)this.engine.runRenderLoop(draw);
    else {const tick=()=>{draw();if(!this.dead)this.animation=requestAnimationFrame(tick);};tick();}
  }
  down=(e:PointerEvent)=>{
    if(this.ref?.mode==='plot'||e.button!==0)return;
    this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});this.hud.setPointerCapture(e.pointerId);
  };
  move=(e:PointerEvent)=>{
    const last=this.pointers.get(e.pointerId);if(!last)return;
    const x=e.clientX,y=e.clientY;
    this.pointers.set(e.pointerId,{x,y});
    if(this.pointers.size===1){
      this.pan-=(x-last.x)*.008;this.tilt=Math.max(-.5,Math.min(.5,this.tilt+(y-last.y)*.006));
    }else if(this.pointers.size===2&&this.ref?.zoomBy){
      const [,other]=[...this.pointers].find(([id])=>id!==e.pointerId)!;
      const before=Math.hypot(last.x-other.x,last.y-other.y),after=Math.hypot(x-other.x,y-other.y);
      if(before>2&&after>2)this.ref.zoomBy(after/before);
    }
  };
  up=(e:PointerEvent)=>{this.pointers.delete(e.pointerId);};
  wheel=(e:WheelEvent)=>{
    if(!this.ref?.zoomBy)return;
    e.preventDefault();
    const unit=e.deltaMode===1?16:e.deltaMode===2?this.height:1;
    this.ref.zoomBy(Math.exp(-Math.max(-200,Math.min(200,e.deltaY*unit))*(e.ctrlKey?.012:.002)));
  };
  resize(){const {width,height}=this.hud.getBoundingClientRect();this.width=width;this.height=height;this.dpr=Math.min(devicePixelRatio||1,this.ref?.quality==='standard'?1:1.65);
    this.hud.width=Math.max(1,Math.round(width*this.dpr));this.hud.height=Math.max(1,Math.round(height*this.dpr));this.engine?.setHardwareScalingLevel(1/this.dpr);this.engine?.resize();}
  async model(id:string,url:string,fit?:Blueprint){
    const scene=this.scene;if(!scene)return;
    const hull=fit?.photoHull,previous=this.sources.get(id);
    if(previous?.url===url&&(previous.hull===hull||(previous.hull?.solid===hull?.solid&&previous.hull?.paint===hull?.paint&&previous.hull?.height===hull?.height&&previous.hull?.beam===hull?.beam)))return;
    this.nodes.get(id)?.dispose();
    this.nodes.delete(id);
    for(const material of previous?.materials??[])material.dispose(false,true);
    const request={url,hull,materials:new Set<Material>()};
    this.sources.set(id,request);
    try{
      const source=hull&&fit?hullGlb(fit):'/hulls/'+url+'.glb?v=class5';
      const result=await ImportMeshAsync(source,scene,{pluginExtension:'.glb'});
      if(this.dead)return;
      for(const mesh of result.meshes)if(mesh.material)request.materials.add(mesh.material);
      if(this.sources.get(id)!==request){
        for(const mesh of result.meshes)if(!mesh.parent)mesh.dispose();
        for(const material of request.materials)material.dispose(false,true);
        return;
      }
      const root=new TransformNode(id,scene);
      for(const node of result.meshes)if(!node.parent)node.parent=root;
      this.nodes.set(id,root);this.lastFit='';
    }catch{if(!this.dead&&this.sources.get(id)===request)this.feedback('Hull art unavailable · contact symbols active');}
  }
  getPlan(d:ViewData){if(!d.state||!d.ship||!d.order)return;
    const targetId=d.order.banks?.[d.plotMount??0]?.target??d.order.target;
    const key=JSON.stringify([d.state.turn,d.ship.id,d.order,d.state.seed,targetId]);if(key===this.key)return;this.key=key;
    this.cachedPlan=d.plotForecast?.own??predict(d.state,d.ship,d.order,1);this.coast=coastTrack(d.state,d.ship);
    const target=d.state.ships.find(h=>h.id===targetId);this.contactTrack=d.plotForecast?.contact??(target?coastTrack(d.state,target,1):[]);
  }
  grid(d:ViewData,poses:Pose[]){
    const visible=poses.filter(p=>p.status!=='away');if(!visible.length)return;
    const xs=visible.map(p=>p.x),ys=visible.map(p=>p.y);
    this.origin={x:(Math.max(...xs)+Math.min(...xs))/2,y:(Math.max(...ys)+Math.min(...ys))/2};
    const spanX=Math.max(...xs)-Math.min(...xs),spanY=Math.max(...ys)-Math.min(...ys);
    this.scale=Math.max(2000,spanX/.77,spanY/.65*this.width/Math.max(1,this.height))/d.zoom;
  }
  xy(v:V):V{return {x:this.width/2+(v.x-this.origin.x)*this.width/this.scale,y:this.height/2-(v.y-this.origin.y)*this.width/this.scale};}
  point(v:V){return new Vector3((v.x-this.origin.x)/metersPerSceneUnit,0,-(v.y-this.origin.y)/metersPerSceneUnit);}
  path(points:V[],color:string,dash:number[]=[],width=1){
    if(!points.length)return;const c=this.ctx;c.beginPath();c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;
    points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.stroke();c.setLineDash([]);
  }
  circle(p:V,r:number,color:string,fill=false){const c=this.ctx;c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);if(fill){c.fillStyle=color;c.fill();}else{c.strokeStyle=color;c.stroke();}}
  coords(p:V,d:ViewData):V{
    if(this.onboard)return bridgeProjection(this.onboard,p,this.width,this.height)??{x:-2000,y:this.height*2};
    if(d.mode==='plot'||!this.cam||!this.scene||!this.engine)return this.xy(p);
    const point=Vector3.Project(this.point(p),Matrix.IdentityReadOnly,this.scene.getTransformMatrix(),this.cam.viewport.toGlobal(this.engine.getRenderWidth(),this.engine.getRenderHeight()));
    return {x:point.x*this.width/this.engine.getRenderWidth(),y:point.y*this.height/this.engine.getRenderHeight()};
  }
  draw(d:ViewData){
    if(!this.width||!this.height)return;
    const c=this.ctx,w=this.width,h=this.height,scene=this.scene,cam=this.cam;
    if(d.replay&&d.readReplayTime){
      const time=d.readReplayTime();
      d={...d,time,frame:frameAt(d.replay,time)};
    }
    const fr=initialFrame(d);this.grid(d,fr.ships);
    if(d.mode==='plot'&&!d.replay)this.getPlan(d);
    const yard=d.mode==='yard',plot=d.mode==='plot';
    if(this.lastMode!==d.mode||this.viewReset!==(d.viewReset??0)){this.viewReset=d.viewReset??0;this.pan=0;this.tilt=0;this.lastMode=d.mode;}
    const currentHull=yard?(d.fit!.photoHull?'yard-custom':'yard-'+d.fit!.size):'';
    let inspectedHardpoint:TransformNode|undefined;
    const now=d.time??0,losses=d.losses??[];
    const wrecks=new Map<string,number>(),renderedWrecks=new Set<string>();
    const onboard=this.onboard=d.mode==='viewscreen'&&d.ship?bridgeCamera(fr,d.ship.id,d.screenTarget,d.screenFeed==='contact'):undefined;
    const shot=!onboard&&!yard&&!plot&&fr.ships.length?fleetCamera(fr,now,d.ship?.id??fr.ships[0].id,d.reduced,d.event,
      {aspect:w/h,pan:this.pan,tilt:this.tilt,target:d.order?.target,losses}):undefined;
    if(shot&&!scene&&d.mode==='cinema'&&losses.length&&!d.reduced){
      this.origin={x:shot.x,y:shot.y};
      this.scale=2*Math.tan(battleFov/2)*shot.radius*metersPerSceneUnit*w/h/d.zoom;
    }
    const visibleNodes=new Set<string>(yard?[currentHull]:[]);
    if(yard)void this.model(currentHull,'kestrel-'+d.fit!.size,d.fit);
    for(const p of fr.ships){
      if(onboard?.eye.id===p.id)continue;
      const ship=d.state!.ships.find(s=>s.id===p.id)!;
      const loss=losses.find(e=>e.to===p.id);
      const age=wreckAge(p,loss,now);
      if(age!==undefined)wrecks.set(p.id,d.reduced?breakupDuration:age);
      const level=ship.fit.photoHull?0:plot?(fr.ships.length>4?2:1):p.id===d.ship?.id||fr.ships.length<=4?0:1;
      const modelKey=p.id+'@'+level;
      void this.model(modelKey,(ship.station?'station':(ship.original?'sable-':'kestrel-')+ship.fit.size)+(level?'-lod'+level:''),ship.station?undefined:ship.fit);
      const n=this.nodes.get(modelKey)??(ship.fit.photoHull?undefined:this.nodes.get(p.id+'@1')??this.nodes.get(p.id+'@2'));if(!n)continue;if(!ship.station&&n.name===modelKey){const banks=equipMounts(n,ship.fit,scene!,ship.original);
        if(age===undefined&&p.id===d.ship?.id)inspectedHardpoint=banks.getChildTransformNodes(true)[d.plotMount??0];}
      if(p.status!=='away')visibleNodes.add(n.name);n.position.copyFrom(this.point(p));n.rotation.y=p.a;
      const factor=battleHullScale(ship.fit.size);
      n.scaling.setAll(factor);
      if(n.metadata!==p.burn){for(const k of n.getChildMeshes())if(k.name.startsWith('exhaust'))k.setEnabled(p.burn);n.metadata=p.burn;}
      let fragments=this.wreckage.get(n);
      if(!fragments&&(age!==undefined||loss&&now>=loss.t-breakupLead)){
        fragments=new HullWreckage(n,p.id);this.wreckage.set(n,fragments);
      }
      fragments?.pose(wrecks.get(p.id));
      if(age!==undefined&&fragments?.hasFragments)renderedWrecks.add(p.id);
    }
    for(const [key,node] of this.nodes)if(node.isEnabled(false)!==visibleNodes.has(key))node.setEnabled(visibleNodes.has(key));
    if(scene&&cam){
      if(losses.length&&!plot&&!d.reduced&&!this.blastLight){
        const light=this.blastLight=new PointLight('Hull rupture',Vector3.Zero(),scene);
        light.diffuse=new Color3(1,.37,.09);light.range=3.5;light.radius=.14;
      }
      if(this.blastLight){
        this.blastLight.intensity=0;
        for(const [id,age] of wrecks){
          if(plot||d.reduced||age>1.8)continue;
          const intensity=2.8*Math.exp(-2.4*age);
          if(intensity<=this.blastLight.intensity)continue;
          this.blastLight.position.copyFrom(this.point(fr.ships.find(p=>p.id===id)!));
          this.blastLight.position.y+=.14;
          this.blastLight.intensity=intensity;
        }
      }
      this.decor?.showDock(yard,w/h);
      if(yard){
        const node=this.nodes.get(currentHull),fit=d.fit!;
        if(node){const banks=equipMounts(node,fit,scene);const k=JSON.stringify([currentHull,d.cutaway,fit.units.rack,fit.units.bay,banks.metadata]);if(k!==this.lastFit){this.lastFit=k;
          for(const m of node.getChildMeshes()){
            if(m.name.startsWith('service-hatch'))m.setEnabled(!d.cutaway);
            if(m.name.startsWith('rack'))m.setEnabled(fit.units.rack>0);
            if(m.name.startsWith('bay'))m.setEnabled(fit.units.bay>0);
            if(m.name.startsWith('turrets')||m.name.startsWith('exhaust'))m.setEnabled(false);
          }
          this.decor?.updateDockShadows(node);
        }}
        cam.mode=Camera.PERSPECTIVE_CAMERA;cam.setTarget(new Vector3(0,.12,0),false,false,true);cam.alpha=-1.05+this.pan;cam.beta=1.13+this.tilt;cam.radius=Math.max(9.8,12.8*h/w)/d.zoom;cam.fov=.66;
      }else if(plot){
        cam.mode=Camera.ORTHOGRAPHIC_CAMERA;cam.setTarget(Vector3.Zero());cam.alpha=Math.PI/2;cam.beta=.0001;cam.radius=80;
        const half=this.scale/metersPerSceneUnit/2;cam.orthoLeft=-half;cam.orthoRight=half;cam.orthoTop=half*h/w;cam.orthoBottom=-half*h/w;
      }else if(onboard){
        const eye=this.point(onboard.eye),aim=this.point(onboard.aim);
        eye.y=onboard.height/metersPerSceneUnit;
        if(!onboard.pitch)aim.y=eye.y;
        cam.mode=Camera.PERSPECTIVE_CAMERA;cam.fov=onboard.fov;
        cam.setTarget(aim,false,false,true);cam.setPosition(eye);
      }else if(shot){
        cam.mode=Camera.PERSPECTIVE_CAMERA;cam.fov=battleFov;
        cam.setTarget(this.point(shot),false,false,true);
        cam.alpha=shot.alpha;cam.beta=shot.beta;cam.radius=shot.radius/d.zoom;
      }
      if(this.planet){
        this.planet.setEnabled(!plot&&!yard);
        if(!plot&&!yard)this.planet.position.set(cam.target.x-160,-360,cam.target.z-200);
      }
      if(this.decor){
        const {sky,shield,surface}=this.decor;sky.setEnabled(!plot);sky.position.copyFrom(cam.target);
        shield.setEnabled(false);
        const hit=d.event?(d.event.kind==='hit'?d.event:undefined):d.replay?.events.filter(e=>e.kind==='hit'&&(d.time??0)>=e.t&&(d.time??0)-e.t<.8).at(-1);
        if(!plot&&!yard&&hit&&!d.reduced&&!wrecks.has(hit.to)){const victim=fr.ships.find(p=>p.id===hit.to),source=fr.ships.find(p=>p.id===hit.from);
          if(victim&&source){const scale=battleHullScale(d.state!.ships.find(h=>h.id===victim.id)!.fit.size);const bearing=Math.atan2(source.y-victim.y,source.x-victim.x);shield.position.copyFrom(this.point(victim)).addInPlace(new Vector3(Math.cos(bearing)*1.2*scale,.12*scale,-Math.sin(bearing)*1.2*scale));
            shield.rotation.y=bearing;shield.scaling.set(.52*scale,2.4*scale,3.55*scale);surface.alpha=.36*(1-((d.time??0)-hit.t)/.8);shield.setEnabled(true);}}}
      scene.render();
    }
    c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,w,h);
    const labelFont='500 13px '+this.labelFamily;
    c.font=labelFont;
    const labelX=(text:string,x:number)=>Math.max(4,Math.min(w-c.measureText(text).width-4,x));
    if(!scene||plot){for(const [x,y,lum,r] of stars){c.fillStyle='rgba(201,221,235,'+lum*.65+')';c.fillRect(x*w,y*h,r,r);}}
    if(yard){
      const part=d.inspection?this.nodes.get(currentHull)?.getChildMeshes().find(m=>m.isEnabled()&&m.name.startsWith(d.inspection!)):undefined;
      const vertices=part?.getVerticesData('position');
      if(part&&vertices&&scene&&cam&&this.engine){
        const anchor=Vector3.TransformCoordinates(Vector3.FromArray(vertices),part.getWorldMatrix());
        const px=Vector3.Project(anchor,Matrix.IdentityReadOnly,scene.getTransformMatrix(),cam.viewport.toGlobal(w,h));
        if(px.z>0&&px.z<1){const label=d.inspectionLabel??'';const start={x:px.x,y:px.y},end={x:labelX(label,px.x+35),y:Math.max(22,px.y-36)};
          this.circle(start,5,GOLD);this.path([start,end],GOLD);c.fillStyle=GOLD;c.fillText(label,end.x,end.y-4);}
      }
      if(!this.nodes.get(currentHull)&&!scene){c.fillStyle=WHITE;c.font='500 16px '+this.labelFamily;c.fillText(d.fit!.name+' · schematic',20,h/2);}
      return;
    }
    if(plot){
      const step=Math.max(45,w*1000/this.scale);const offX=w/2%step,offY=h/2%step;
      for(let x=offX;x<w;x+=step)this.path([{x,y:0},{x,y:h}],'#7395a51e');
      for(let y=offY;y<h;y+=step)this.path([{x:0,y},{x:w,y}],'#7395a51e');
      if(d.order&&d.ship&&!d.frame){
        const ship=d.ship,ref=(v:{x:number;y:number;t:number})=>this.xy({x:v.x-(d.state?.field?ship.vx*v.t:0),y:v.y-(d.state?.field?ship.vy*v.t:0)});
        if(d.order.waypoint){
          const mark=this.xy(d.order.waypoint);
          if(mark.x>=0&&mark.x<=w&&mark.y>=0&&mark.y<=h){
            this.path([this.xy(ship),mark],'#a9dacf70',[3,6],1);
            this.circle(mark,6,BLUE);
            c.fillStyle=BLUE;c.fillText('WAYPOINT',labelX('WAYPOINT',mark.x+9),Math.max(12,mark.y-6));
          }
        }
        const k=this.coast.at(-1)!;const cp=ref(k),ctr=this.xy(ship);let ux=cp.x-ctr.x,uy=cp.y-ctr.y;const len=Math.hypot(ux,uy);if(len>1){
          ux/=len;uy/=len;const vp={x:ctr.x+ux*Math.max(48,len),y:ctr.y+uy*Math.max(48,len)};
          this.path([ctr,vp],'#e3daca99',[2,4],1.2);this.path([{x:vp.x-ux*6-uy*3,y:vp.y-uy*6+ux*3},vp,{x:vp.x-ux*6+uy*3,y:vp.y-uy*6-ux*3}],'#e3daca99');
        }
        this.path(this.contactTrack.map(ref),GOLD,[2,5],1);this.path(this.coast.map(ref),'#c7c9c4aa',[2,5],1.5);this.path(this.cachedPlan.map(ref),BLUE,[6,4],2);
        for(const ghost of this.cachedPlan.filter(g=>g.t>0&&g.t%4===0)){const q=ref(ghost);c.save();c.translate(q.x,q.y);c.rotate(-ghost.a);this.path([{x:5,y:0},{x:-3,y:-3},{x:-2,y:0},{x:-3,y:3},{x:5,y:0}],'#95dddaaa');c.restore();}
        const tip=this.cachedPlan.at(-1)!;const tipXY=ref(tip);this.circle(tipXY,4,BLUE);
        c.font=this.readoutFont;c.fillStyle=BLUE;c.fillText('+16 s',labelX('+16 s',tipXY.x+8),Math.max(13,Math.min(h-4,tipXY.y-5)));
        c.font=labelFont;
        const focus=this.cachedPlan[Math.round((d.plotTime??0)*4)]??this.cachedPlan[0];
        const bank=d.plotMount??(d.order.mount<0?0:d.order.mount);
        const center=ref(focus),mount=ship.fit.mounts[bank],mask=mount?.type==='plasma'?255:mount?.mask??0,r=Math.min(w,h)*.24;
        const contact=this.contactTrack[Math.round((d.plotTime??0)*4)];
        if(contact&&mount){
          const aim=ref(contact),override=d.order.banks?.[bank],fire=override??d.order;
          const scheduled=(d.order.mount<0||d.order.mount===bank)&&fire.trigger==='time'&&fire.second===focus.t;
          const label=(scheduled?(override?'Bank '+String.fromCharCode(65+bank):'Salvo'):'Preview')+' +'+focus.t+' s';
          this.path([center,aim],'#dfc28c78',[3,5],1);
          this.circle(aim,5,GOLD);this.circle(center,4,BLUE);
          c.fillStyle=WHITE;c.fillText(label,labelX(label,aim.x+8),Math.max(15,Math.min(h-4,aim.y-14)));
        }
        if(d.shieldPreview!==undefined){
          const start=-focus.a+d.shieldPreview*Math.PI/4;
          c.beginPath();c.arc(center.x,center.y,Math.min(r,44),start,start+Math.PI/4);
          c.strokeStyle=BLUE;c.lineWidth=4;c.stroke();c.lineWidth=1;
        }
        for(let i=0;i<8;i++)if(mask&(1<<i)){const a=-focus.a+i*Math.PI/4;c.beginPath();c.moveTo(center.x,center.y);c.arc(center.x,center.y,r,a,a+Math.PI/4,false);c.closePath();c.fillStyle='#d8954716';c.fill();c.strokeStyle='#e7aa6140';c.stroke();}
      }
    }
    for(const p of fr.ships){
      const age=wrecks.get(p.id);
      if(age===undefined||p.status==='away')continue;
      if(renderedWrecks.has(p.id)&&(d.reduced||age>2.2))continue;
      const center=this.coords(p,d),ship=d.state!.ships.find(h=>h.id===p.id)!;
      const length=3*battleHullScale(ship.fit.size)*metersPerSceneUnit;
      const bow=this.coords({x:p.x+Math.cos(p.a)*length,y:p.y+Math.sin(p.a)*length},d);
      const dx=bow.x-center.x,dy=bow.y-center.y;
      const radius=Math.max(10,Math.min(h*.42,Math.hypot(dx,dy))),heading=Math.atan2(dy,dx);
      if(!renderedWrecks.has(p.id))drawWreckContact(c,center,radius,heading,age);
      if(!d.reduced)drawRupture(c,center,radius,heading,age);
    }
    if(plot||d.mode==='cinema'||onboard||wrecks.size){
      const labels:{left:number;right:number;y:number}[]=[];
      for(const p of fr.ships.filter(k=>k.status!=='away')){
        if(onboard?.eye.id===p.id)continue;
        const wreck=wrecks.has(p.id);
        if(d.mode==='bridge'&&!wreck)continue;
        if(d.mode==='cinema'&&!d.reduced&&wreck&&(wrecks.get(p.id)??breakupDuration)<1.85)continue;
        const ship=d.state!.ships.find(v=>v.id===p.id)!,xy=this.coords(p,d),color=wreck?'#c1b3a7':p.side===d.side?BLUE:GOLD;
        if(!plot&&(xy.x<0||xy.x>w||xy.y<0||xy.y>h))continue;
        if(!wreck&&![0,1,2].some(l=>visibleNodes.has(p.id+'@'+l))){
          const bow=this.coords({x:p.x+Math.cos(p.a),y:p.y+Math.sin(p.a)},d);
          c.save();c.translate(xy.x,xy.y);c.rotate(Math.atan2(bow.y-xy.y,bow.x-xy.x));c.fillStyle=color;c.beginPath();c.moveTo(13,0);c.lineTo(-10,-6);c.lineTo(-6,0);c.lineTo(-10,6);c.closePath();c.fill();c.restore();}
        const selected=p.id===d.ship?.id,r=selected?21:15;if(plot)this.circle(xy,r,selected?'#72d9d480':'#a2b4b62a');
        c.fillStyle=color;const label=wreck?'× '+ship.fit.name.toUpperCase()+' · WRECK':(p.side===d.side?'● ':'◇ ')+ship.fit.name.toUpperCase();
        const width=c.measureText(label).width,lx=Math.max(5,Math.min(w-width-4,xy.x+8));
        let ly=Math.max(12,Math.min(h-4,xy.y+r+(ship.station?27:14)));
        for(let i=0;i<labels.length;i++){
          if(!labels.some(a=>lx<a.right+4&&lx+width>a.left-4&&Math.abs(ly-a.y)<13))break;
          ly=ly+15<h-3?ly+15:Math.max(12,xy.y-r-15*(i+1));
        }
        labels.push({left:lx,right:lx+width,y:ly});if(!plot){c.lineWidth=3;c.strokeStyle='#080d10';c.strokeText(label,lx,ly);}c.fillText(label,lx,ly);
      }
    }
    if(plot&&d.event&&d.event.from!==d.event.to){
      const a=fr.ships.find(h=>h.id===d.event!.from),b=fr.ships.find(h=>h.id===d.event!.to);
      if(a&&b){const start=this.xy(a),end=this.xy(b);this.path([start,end],GOLD,[4,4]);this.circle(end,19,GOLD);}
    }
    for(const contact of fr.contacts){
      const p=this.coords(contact,d);
      if(contact.kind==='buster'){
        this.circle(p,5,'#647584',true);this.circle(p,5,'#d4e0e9');this.circle({x:p.x-1,y:p.y-2},1,'#fff',true);
      }else if(contact.kind==='missile'){
        this.path([{x:p.x-4,y:p.y},{x:p.x,y:p.y-4},{x:p.x+4,y:p.y},{x:p.x,y:p.y+4},{x:p.x-4,y:p.y}],'#ff9769');
      }else this.circle(p,3,contact.kind==='plasma'?'#f18cff':GOLD,true);
    }
    if(d.mode==='bridge'&&inspectedHardpoint&&cam&&scene){
      const screen=Vector3.Project(inspectedHardpoint.getAbsolutePosition(),Matrix.IdentityReadOnly,scene.getTransformMatrix(),cam.viewport.toGlobal(w,h));
      if(screen.z>0&&screen.z<1&&screen.x>5&&screen.x<w-5&&screen.y>8&&screen.y<h-8){
        const label='MOUNT '+String.fromCharCode(65+(d.plotMount??0));
        const end={x:labelX(label,screen.x+30),y:Math.max(40,screen.y-31)};
        this.circle(screen,4,GOLD);this.path([screen,end],GOLD);c.fillStyle=GOLD;c.fillText(label,end.x,end.y-3);
      }
    }
    if(!plot&&!yard&&d.ship){
      const selected=fr.ships.find(p=>p.id===(shot?.subject??d.ship!.id));
      const contact=fr.ships.find(p=>p.id===(shot?.other??d.order?.target));
      if(!onboard&&selected&&contact){c.font=this.readoutFont;c.fillStyle=WHITE;c.fillText(selected.id+'  /  '+contact.id+'    '+(Math.hypot(selected.x-contact.x,selected.y-contact.y)/1000).toFixed(2)+' km',16,24);}
      if(d.replay&&!d.reduced){
        for(const e of d.replay.events){
          const age=now-e.t;if(age<0||age>1.25||e.kind!=='launch'&&(e.kind!=='hit'||wrecks.has(e.to)))continue;
          const pose=fr.ships.find(unit=>unit.id===(e.kind==='launch'?e.from:e.to));if(!pose)continue;
          const p=this.coords(pose,d),size=25,alpha=1-age/1.25;
          if(p.x<0||p.x>w||p.y<0||p.y>h)continue;
          c.save();c.globalCompositeOperation='lighter';c.globalAlpha=alpha*.7;
          const glow=c.createRadialGradient(p.x,p.y,0,p.x,p.y,size*(.3+age));glow.addColorStop(0,'#fff0b5');glow.addColorStop(.24,'#ef802255');glow.addColorStop(1,'#f8770000');
          c.fillStyle=glow;c.fillRect(p.x-size*1.6,p.y-size*1.6,size*3.2,size*3.2);
          for(let k=0;k<7;k++){const angle=k*2.399+e.t*2.1,dist=(10+(k%7)*5)*age;
            const dx=Math.cos(angle),dy=Math.sin(angle);this.path([{x:p.x+dx*dist,y:p.y+dy*dist},{x:p.x+dx*(dist+3),y:p.y+dy*(dist+3)}],GOLD);}
          c.restore();
        }
      }
    }
    for(const e of d.replay?.events??[]){
      const age=now-e.t;if(d.event&&e!==d.event)continue;
      const rupture=!plot&&wrecks.has(e.to);
      const duration=rupture?.16:d.reduced?.2:.8;
      if(age<0||age>duration||e.kind!=='hit')continue;
      const a=fr.ships.find(p=>p.id===e.from),b=fr.ships.find(p=>p.id===e.to);if(!a||!b)continue;
      let p=this.coords(e.impactFrom??a,d);const q=this.coords(b,d);
      if(onboard?.eye.id===a.id)p={x:w*.5,y:h};
      if(onboard?.eye.id===b.id){q.x=w*.5;q.y=h;}
      if(!plot&&onboard?.eye.id!==a.id&&e.mount!==undefined&&scene&&cam){const root=this.nodes.get(a.id+'@0'),group=root?.getChildTransformNodes(true).find(n=>n.name==='Mounted banks'),socket=group?.getChildTransformNodes(true)[e.mount];
        if(socket)p=Vector3.Project(socket.getAbsolutePosition(),Matrix.IdentityReadOnly,scene.getTransformMatrix(),cam.viewport.toGlobal(w,h));}c.globalAlpha=Math.max(.08,1-age/duration);
      if(!d.reduced){c.shadowBlur=11;c.shadowColor='#ffb86c';}const rail=e.weapon==='railgun';
      this.path([p,q],rail?'#c4eaff':'#ffe1a0',rail?[8,5]:[],rail?1:2);if(!rupture)this.circle(q,6+age*28,GOLD);c.shadowBlur=0;c.globalAlpha=1;
    }
  }
  dispose(){this.dead=true;this.engine?.stopRenderLoop();cancelAnimationFrame(this.animation);this.observer.disconnect();this.hud.removeEventListener('pointerdown',this.down);this.hud.removeEventListener('pointermove',this.move);this.hud.removeEventListener('pointerup',this.up);this.hud.removeEventListener('lostpointercapture',this.up);this.hud.removeEventListener('pointercancel',this.up);this.hud.removeEventListener('wheel',this.wheel);this.scene?.dispose();this.engine?.dispose();}
}
function clamp01(n:number){return Math.min(1,Math.max(0,n));}
