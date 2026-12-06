import type {Event,Frame} from '../game/state.ts';

// Ship meshes and replay coordinates use one scale in both battle cameras.
export const metersPerSceneUnit=200;
export const battleHullScale=(size:number)=>(.83+size*.09)*.20;
export const battleFov=.69;

export function selectShot(frame:Frame,ship:string,selected?:Event,target?:string){
  const visible=frame.ships.filter(h=>h.status!=='away');
  const preferred=selected?.kind==='hit'||selected?.kind==='destroy'?selected.to:selected?.from;
  const subject=visible.find(h=>h.id===preferred)??visible.find(h=>h.id===ship)??visible[0]??frame.ships[0];
  const counterpart=selected?.from===subject.id?selected.to:selected?.from;
  const other=visible.find(h=>h.id!==subject.id&&h.id===counterpart)??visible.find(h=>h.id===target&&h.id!==subject.id)??visible.find(h=>h.side!==subject.side);
  return {subject:subject.id,other:other?.id,event:selected};
}

// Keep tactical north toward the top and frame both current poses, including
// their hulls, against the horizontal and vertical perspective limits.
export function fleetCamera(frame:Frame,t:number,ship:string,reduced:boolean,selected?:Event,
  view:{aspect?:number;pan?:number;tilt?:number;target?:string}={}){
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
  return {...shot,x:(lead.x+contact.x)/2,y:(lead.y+contact.y)/2,alpha,beta,radius};
}
