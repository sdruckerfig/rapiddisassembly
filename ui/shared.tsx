import {ScrollPanel} from './ScrollPanel.tsx';
import {useEffect,useRef,useState} from 'preact/hooks';
import type {ComponentChildren} from 'preact';
import {readSetting} from './session.ts';
import type {ViewData} from './space-types.ts';
export function Badge(){return <img class="insignia" width="40" height="40" src="/insignia.svg" alt=""/>;}
export function Arrow(){return <span aria-hidden="true">↗</span>;}
export function Field({name,shortName,children}:{name:string;shortName?:string;children:ComponentChildren}){
  return <label class="field">
    <span class={shortName?'field-long-label':undefined}>{name}</span>
    {shortName&&<span class="field-short-label" aria-hidden="true">{shortName}</span>}
    {children}
  </label>;
}
export function Meter({value,max,label}:{value:number;max:number;label:string}){return <span class="meter" role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}><i style={{width:Math.min(100,100*value/Math.max(1,max))+'%'}}/></span>;}
export function Sheet({title,close,children,footer,open=true,className,dismissText}:{title:string;close:()=>void;children:ComponentChildren;footer?:ComponentChildren;open?:boolean;className?:string;dismissText?:string}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(!open)return;const d=ref.current!;const old=document.activeElement as HTMLElement;d.showModal();return()=>{d.close();old?.focus();};},[open]);
  return <dialog ref={ref} class={className} onCancel={e=>{e.preventDefault();close();}} aria-label={title}>
    <div class="sheet-head"><h2>{title}</h2><button aria-label={dismissText??'Close dialog'} onClick={close}>{dismissText??'×'}</button></div>
    <ScrollPanel label={title}>{children}</ScrollPanel>
    {footer&&<footer class="sheet-footer">{footer}</footer>}
  </dialog>;
}
export function Viewport({data}:{data:ViewData}){
  const host=useRef<HTMLDivElement>(null),hud=useRef<HTMLCanvasElement>(null),latest=useRef(data);
  const backend=readSetting<string>('renderer','webgl'),quality=readSetting<'high'|'standard'>('quality','standard');latest.current={...data,quality};
  const [status,setStatus]=useState('');
  useEffect(()=>{let disposed=false,view:{dispose:()=>void}|undefined;
    async function build(){
      const {FlightView}=await import('./world.ts');if(disposed)return;
      const surface=host.current!,fresh=()=>{const c=document.createElement('canvas');c.setAttribute('aria-hidden','true');surface.replaceChildren(c);return c;};
      let canvas=fresh(),engine;
      if(backend==='webgpu'&&window.isSecureContext&&'gpu' in navigator){
        try{const {WebGPUEngine}=await import('@babylonjs/core/Engines/webgpuEngine');const gpu=new WebGPUEngine(canvas,{antialias:true});
          try{await gpu.initAsync({jsPath:new URL('/codecs/glslang/glslang.js',location.href).href,wasmPath:new URL('/codecs/glslang/glslang.wasm',location.href).href},{jsPath:new URL('/codecs/twgsl/twgsl.js',location.href).href,wasmPath:new URL('/codecs/twgsl/twgsl.wasm',location.href).href});engine=gpu;}catch(error){gpu.dispose();throw error;}
        }catch{if(disposed)return;canvas=fresh();setStatus('WebGL 2 active · WebGPU unavailable');}
      }else if(backend==='webgpu')setStatus('WebGL 2 active · WebGPU needs a supported secure origin');
      else setStatus('');
      if(disposed){engine?.dispose();return;}view=new FlightView(canvas,hud.current!,()=>latest.current,setStatus,engine);
    }
    void build().catch(()=>setStatus('Graphics failed to load. Reload to retry.'));
    return()=>{disposed=true;view?.dispose();};},[backend,quality]);
  return <div class="viewport"><div class="render-surface" ref={host}/><canvas ref={hud} role="img" aria-label={data.mode==='viewscreen'?'Live viewscreen aboard '+data.ship?.fit.name:data.mode==='yard'?'Interactive shipyard hull inspection':data.mode==='cinema'?'Cinematic battle replay':'Tactical plot with ship headings and predicted trajectories'}/>{status&&<small class="canvas-status" role="status">{status}</small>}</div>;
}
