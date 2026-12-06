import {useEffect,useMemo,useRef,useState} from 'preact/hooks';
import type {Blueprint} from '../game/catalog.ts';
import {reconstructHull,views} from '../game/photo-hull.ts';
import type {HullView,PhotoHull,Reference} from '../game/photo-hull.ts';
import {exportHull,importHull,maxHullFileBytes} from '../game/hull-file.ts';
import {maskedReference,orientImage,readShipImage} from './ship-image.ts';
import type {Point} from './ship-image.ts';
import {Sheet} from './shared.tsx';

function ReferenceSlot({view,ready}:{view:HullView;ready:(view:HullView,ref?:Reference)=>void}){
  const [source,setSource]=useState<HTMLCanvasElement>(),[turns,rotate]=useState(0),[mirror,flip]=useState(false);
  const [tolerance,setTolerance]=useState(42),[points,setPoints]=useState<Point[]>([]),[manual,outline]=useState(false);
  const [error,setError]=useState(''),generation=useRef(0),canvas=useRef<HTMLCanvasElement>(null);
  const oriented=useMemo(()=>source?orientImage(source,turns,mirror):undefined,[source,turns,mirror]);
  const result=useMemo(()=>{
    if(!oriented)return {};
    try{return {ref:maskedReference(oriented,tolerance,points)};}catch(e){return {error:(e as Error).message};}
  },[oriented,tolerance,points]);
  useEffect(()=>{ready(view,result.ref);},[result]);
  useEffect(()=>{
    const c=canvas.current;if(!c||!oriented)return;
    const ref=result.ref;
    c.width=manual||!ref?oriented.width:ref.width;c.height=manual||!ref?oriented.height:ref.height;
    const ctx=c.getContext('2d')!;
    if(!manual&&ref){
      const pixels=ctx.createImageData(ref.width,ref.height);pixels.data.set(ref.rgba);ctx.putImageData(pixels,0,0);
    }else{
      ctx.drawImage(oriented,0,0);
      if(points.length){
        ctx.strokeStyle='#62ebe1';ctx.fillStyle='#62ebe1';ctx.lineWidth=2;ctx.beginPath();
        points.forEach((p,i)=>i?ctx.lineTo(p.x*c.width,p.y*c.height):ctx.moveTo(p.x*c.width,p.y*c.height));
        ctx.closePath();ctx.stroke();points.forEach(p=>ctx.fillRect(p.x*c.width-2,p.y*c.height-2,4,4));
      }
    }
  },[oriented,result,manual,points]);
  async function load(file?:File){
    const n=++generation.current;setSource(undefined);setError('');setPoints([]);outline(false);rotate(0);flip(false);
    if(!file)return;
    try{const image=await readShipImage(file);if(n===generation.current)setSource(image);}
    catch(e){if(n===generation.current)setError((e as Error).message);}
  }
  return <fieldset class="ship-reference"><legend>{view[0].toUpperCase()+view.slice(1)}</legend>
    <input aria-label={view+' reference image'} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>void load(e.currentTarget.files?.[0])}/>
    {oriented&&<><div class="mask-preview"><canvas ref={canvas} aria-label={view+' silhouette preview'} onClick={e=>{
      if(!manual)return;const rect=e.currentTarget.getBoundingClientRect();setPoints(p=>[...p,{x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height}]);
    }}/></div><div class="model-actions">
      <button onClick={()=>{rotate((turns+1)%4);setPoints([]);}}>Rotate 90°</button><button onClick={()=>{flip(!mirror);setPoints([]);}}>Mirror</button>
      <button aria-pressed={manual} onClick={()=>outline(!manual)}>{manual?'Preview mask':'Trace outline'}</button></div>
      {manual?<><small>Click around the hull to exclude a busy background.</small><button disabled={!points.length} onClick={()=>setPoints(p=>p.slice(0,-1))}>Undo point</button></>:
      <label class="field">Background tolerance<input type="range" min="0" max="150" value={tolerance} disabled={!!points.length} onInput={e=>setTolerance(+e.currentTarget.value)}/></label>}</>}
    {(error||result.error)&&<small role="status">{error||result.error}</small>}
  </fieldset>;
}

export function HullStudio({fit,apply,load,close,open}:{open:boolean;fit:Blueprint;apply:(h?:PhotoHull)=>void;load:(b:Blueprint)=>void;close:()=>void}){
  const [refs,setRefs]=useState<Partial<Record<HullView,Reference>>>({}),[message,note]=useState('');
  function create(){
    try{apply(reconstructHull(refs as Record<HullView,Reference>));close();}catch(e){note((e as Error).message);}
  }
  function download(){
    try{
      const bytes=exportHull(fit),url=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
      const a=document.createElement('a');a.href=url;a.download=(fit.name.replace(/[^\w -]/g,'').trim()||'ship')+'.glb';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);note('Model exported.');
    }catch(e){note((e as Error).message);}
  }
  async function upload(file?:File){
    if(!file)return;
    try{
      if(file.size>maxHullFileBytes)throw Error('Shipyard GLB files must be under 8 MiB.');
      const b=importHull(await file.arrayBuffer());load(b);close();
    }catch(e){note((e as Error).message);}
  }
  return <Sheet open={open} title="Custom ship model" close={close}>
    <div class="model-actions"><label class="file-button">Import shipyard GLB<input class="model-file" type="file" accept=".glb" onChange={e=>{void upload(e.currentTarget.files?.[0]);e.currentTarget.value='';}}/></label>
    {fit.photoHull&&<><button onClick={download}>Export GLB</button><button onClick={()=>{apply(undefined);close();}}>Use class hull</button></>}</div>
    <p>Choose four straight-on views of the same ship. Point the bow right in every view. Keep the roof up on both sides, the port edge up in the top view, and the starboard edge up in the bottom view.</p>
    <p>Transparent or plain backgrounds work best. For a busy photo, trace the hull outline.</p>
    <div class="ship-references">{views.map(view=><ReferenceSlot key={view} view={view} ready={(v,ref)=>setRefs(prev=>({...prev,[v]:ref}))}/>)}</div>
    <button class="primary" disabled={!views.every(v=>refs[v])} onClick={create}>Generate model in drydock</button>
    <p>Inspect the hull, then save the blueprint to keep it on this device.</p><p role="status">{message}</p>
  </Sheet>;
}
