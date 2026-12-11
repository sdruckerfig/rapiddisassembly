import {TURN,wrap} from '../game/flight.ts';
import type {Event,Frame,Pose} from '../game/state.ts';

// Ship meshes and replay coordinates use one scale in both battle cameras.
export const metersPerSceneUnit=200;
export const battleHullScale=(size:number)=>(.83+size*.09)*.20;
export const battleFov=.69;
export const breakupLead=.85;
export const breakupDuration=3.25;

export function formatTurnSecond(second:number){
  const quarter=Number.isInteger(second*4)&&!Number.isInteger(second*2);
  return second.toFixed(quarter?2:1);
}

export function bridgeCamera(frame:Frame,shipId:string,targetId:string|undefined,track:boolean){
  const eye=frame.ships.find(h=>h.id===shipId);
  if(!eye)return;
  const contact=frame.ships.find(h=>h.id===targetId&&h.id!==eye.id&&h.status!=='away')??
    frame.ships.find(h=>h.side!==eye.side&&h.status==='active');
  const tracking=track&&!!contact;
  const range=tracking?Math.max(20,Math.hypot(contact!.x-eye.x,contact!.y-eye.y)):1200;
  const bearing=tracking?Math.atan2(contact!.y-eye.y,contact!.x-eye.x):eye.a;
  const height=28;
  return {eye,contact,bearing,height,aim:{x:eye.x+range*Math.cos(bearing),y:eye.y+range*Math.sin(bearing)},
    pitch:tracking?Math.atan2(height,range):0,fov:tracking?Math.max(.045,Math.min(.82,2*Math.atan2(220,range))):.82};
}
export function bridgeProjection(view:NonNullable<ReturnType<typeof bridgeCamera>>,point:{x:number;y:number},width:number,height:number){
  const dx=point.x-view.eye.x,dy=point.y-view.eye.y,cos=Math.cos(view.bearing),sin=Math.sin(view.bearing);
  const ahead=dx*cos+dy*sin,up=ahead*Math.sin(view.pitch)-view.height*Math.cos(view.pitch);
  const depth=ahead*Math.cos(view.pitch)+view.height*Math.sin(view.pitch);
  if(depth<2)return;
  const scale=height/(2*depth*Math.tan(view.fov/2));
  return {x:width/2+(dx*sin-dy*cos)*scale,y:height/2-up*scale};
}

export function replayEndTime(losses:readonly Event[],reduced:boolean){
  return reduced?TURN:losses.reduce((end,loss)=>Math.max(end,loss.t+breakupDuration),TURN);
}

export function wreckAge(pose:Pose,loss:Event|undefined,time:number){
  if(loss)return time<loss.t?undefined:Math.min(time-loss.t,breakupDuration);
  return pose.status==='wreck'?breakupDuration:undefined;
}

function smooth(from:number,to:number,value:number){
  const u=Math.max(0,Math.min(1,(value-from)/(to-from)));
  return u*u*(3-2*u);
}

export function replayEventSubject(event:Event){
  switch(event.kind){
    case 'hit': case 'destroy': case 'system': case 'board': case 'capture': return event.to;
    default: return event.from;
  }
}

export function selectShot(frame:Frame,ship:string,selected?:Event,target?:string){
  const visible=frame.ships.filter(h=>h.status!=='away');
  const preferred=selected&&replayEventSubject(selected);
  const subject=visible.find(h=>h.id===preferred)??visible.find(h=>h.id===ship)??visible[0]??frame.ships[0];
  const counterpart=selected?.from===subject.id?selected.to:selected?.from;
  const other=visible.find(h=>h.id!==subject.id&&h.id===counterpart)??visible.find(h=>h.id===target&&h.id!==subject.id)??visible.find(h=>h.side!==subject.side);
  return {subject:subject.id,other:other?.id,event:selected};
}

// Keep tactical north toward the top and frame both current poses, including
// their hulls, against the horizontal and vertical perspective limits.
export function fleetCamera(frame:Frame,t:number,ship:string,reduced:boolean,selected?:Event,
  view:{aspect?:number;pan?:number;tilt?:number;target?:string;losses?:readonly Event[]}={}){
  const shot=selectShot(frame,ship,selected,view.target);
  const lead=frame.ships.find(h=>h.id===shot.subject)!;
  const contact=frame.ships.find(h=>h.id===shot.other)??lead;
  const dx=(contact.x-lead.x)/(2*metersPerSceneUnit),dz=(lead.y-contact.y)/(2*metersPerSceneUnit);
  const progress=reduced||selected?0:Math.min(1,Math.max(0,t/16));
  const ease=progress*progress*(3-2*progress);
  const alpha=Math.PI/2+(view.pan??0),beta=.69+.12*ease+(view.tilt??0);
  const along=dx*Math.cos(alpha)+dz*Math.sin(alpha);
  const across=dx*Math.sin(alpha)-dz*Math.cos(alpha);
  const slope=Math.tan(battleFov/2),aspect=Math.max(.1,view.aspect??1);
  const hullMargin=1.05; // Bounds the largest fitted hull in scene units.
  const fit=Math.max((Math.abs(across)+hullMargin)/aspect,Math.abs(along*Math.cos(beta))+hullMargin);
  const radius=Math.abs(along*Math.sin(beta))+hullMargin+fit/(slope*.88);
  const wide={...shot,x:(lead.x+contact.x)/2,y:(lead.y+contact.y)/2,alpha,beta,radius};
  if(reduced||!view.losses?.length)return wide;

  // Ease into the casualty before impact. Overlapping losses share the frame.
  const subjects=[];
  for(const loss of view.losses){
    const age=t-loss.t;
    if(age<=-breakupLead||age>=breakupDuration||selected&&selected.to!==loss.to)continue;
    const pose=frame.ships.find(h=>h.id===loss.to);
    if(pose)subjects.push({pose,age,weight:smooth(-breakupLead,0,age)*(1-smooth(2.2,breakupDuration,age))});
  }
  if(!subjects.length)return wide;
  const primary=subjects.reduce((a,b)=>b.weight>a.weight?b:a);
  const {age,weight}=primary;
  const total=subjects.reduce((s,h)=>s+h.weight,0);
  const x=subjects.reduce((s,h)=>s+h.pose.x*h.weight,0)/total;
  const y=subjects.reduce((s,h)=>s+h.pose.y*h.weight,0)/total;
  const spread=Math.max(...subjects.map(h=>Math.hypot(h.pose.x-x,h.pose.y-y)*h.weight/weight))/metersPerSceneUnit;
  const pullback=smooth(.08,2.2,age);
  const closeRadius=(2.65+1.65*pullback+spread/slope)/Math.min(1,aspect);
  const recoil=age>0?Math.sin(age*19)*Math.exp(-age*5)*.038:0;
  const closeAlpha=Math.PI/2-primary.pose.a+.36+.24*pullback+(view.pan??0);
  return {...wide,subject:primary.pose.id,other:frame.ships.find(h=>h.side!==primary.pose.side&&h.status!=='away')?.id,
    x:wide.x+(x-wide.x)*weight,y:wide.y+(y-wide.y)*weight,
    radius:radius+(closeRadius-radius)*weight,alpha:alpha+wrap(closeAlpha-alpha)*weight,
    beta:beta+(1.16+.12*pullback+recoil+(view.tilt??0)-beta)*weight};
}
