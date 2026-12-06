import {HullStudio} from './HullStudio.tsx';
import {ScrollPanel} from './ScrollPanel.tsx';
import {useState} from 'preact/hooks';
import {clone,hulls,keys,modules,specs,standard,validBlueprint,volume,weapons} from '../game/catalog.ts';
import type {Blueprint,Module,Weapon} from '../game/catalog.ts';
import {SectorDial} from './SectorDial.tsx';
import {Field,Viewport} from './shared.tsx';
export function Yard({library,save,initial,back,reduced,testRefit,refitSize}:{testRefit?:(b:Blueprint)=>void;refitSize?:number;library:Blueprint[];save:(b:Blueprint)=>void;initial:Blueprint;back:()=>void;reduced:boolean}){
  const [b,set]=useState(clone(initial)),[tab,tabTo]=useState('Systems'),[cut,toggle]=useState(false),[message,note]=useState(''),[zoom,setZoom]=useState(1);
  const [studio,showStudio]=useState(false);
  const [viewReset,resetView]=useState(0);
  const zoomBy=(factor:number)=>setZoom(current=>Math.max(.65,Math.min(3,current*factor)));
  const [pane,setPane]=useState('Hull');
  const [system,inspect]=useState<Module>('drive'),[sector,chooseSector]=useState(0);
  const hardpoint:Partial<Record<Module,string>>={drive:'nozzle',reactor:'engineering',rack:'rack',bay:'bay',armor:'armor-panel',tank:'spine',crew:'bridge'};
  const [base,setBase]=useState(clone(initial));const s=specs(b),prev=specs(base),v=volume(b),legal=validBlueprint(b);
  const edit=(fn:(draft:Blueprint)=>void)=>{const copy=clone(b);fn(copy);set(copy);note('');};
  function changeModule(k:Module,delta:number){inspect(k);edit(x=>{x.units[k]=Math.max(0,Math.min(120,x.units[k]+delta));if(k==='rack'&&x.heavySeekers)x.heavySeekers=Math.min(x.heavySeekers,x.units.rack*2);});}
  const reset=(fit:Blueprint)=>{set(clone(fit));setBase(clone(fit));note('');};
  const stat=(name:string,value:number,prior:number,units:string,digits=0)=><div class="stat"><small>{name}</small><strong>{value.toFixed(digits)} <em>{units}</em></strong>{Math.abs(value-prior)>.001&&<span class="delta">{value>prior?'+':''}{(value-prior).toFixed(digits)}</span>}</div>;
  return <main class="workpage" data-pane={pane}><div class="page-title"><div><small class="eyebrow">Fleet engineering</small><h1>Shipyard</h1></div><button class="ghost" onClick={back}>Return to operations ↗</button></div>
    <div class="pane-switch" aria-label="Shipyard view">{['Hull','Specifications','Blueprint'].map(x=><button aria-pressed={pane===x} onClick={()=>setPane(x)}>{x}</button>)}</div>
    <div class="yard-grid"><section class="visual-card"><div class="visual-head"><span class="live-dot"/>Orbital drydock <span class="right mono">Berth 03 / {hulls[b.size]}</span></div>
      <div class="yard-view"><Viewport data={{mode:'yard',fit:b,inspection:tab==='Systems'?hardpoint[system]:tab==='Mounts'?'Turret ring':undefined,inspectionLabel:tab==='Mounts'?'Weapon mounts':modules[system].label,cutaway:cut,side:0,reduced,zoom,zoomBy,viewReset,quality:'high'}}/><div class="view-tools">{!b.photoHull&&<button onClick={()=>toggle(!cut)} aria-pressed={cut}>Hull cutaway {cut?'on':'off'}</button>}<button aria-label="Zoom out" disabled={zoom<=.65} onClick={()=>zoomBy(1/1.25)}>−</button><button aria-label="Reset inspection view" title="Reset zoom and orbit" onClick={()=>{setZoom(1);resetView(n=>n+1);}}>{Math.round(zoom*100)}%</button><button aria-label="Zoom in" disabled={zoom>=3} onClick={()=>zoomBy(1.25)}>+</button></div></div>
      <ScrollPanel label="Hull details"><div class="ship-caption"><small class="eyebrow">{hulls[b.size]} / Tech {b.tech}</small><h2>{b.name||'Unnamed hull'}</h2></div>
      <div class="stats">{stat('Installed thrust',s.thrust/1000,prev.thrust/1000,'kN')}{stat('Acceleration',s.accel,prev.accel,'m/s²',2)}{stat('Delta-v',s.dv,prev.dv,'m/s')}{stat('Power',s.power,prev.power,'PU')}{stat('Wet mass',(s.dry+s.fuel)/1000,(prev.dry+prev.fuel)/1000,'t',1)}{stat('Propellant',s.fuel/1000,prev.fuel/1000,'t',1)}{stat('Dry mass',s.dry/1000,prev.dry/1000,'t',1)}{stat('Free volume',v.free,volume(base).free,'sectors',2)}</div>
      {tab==='Systems'&&<div class="fitting-detail"><strong>{modules[system].label}</strong><p>{b.units[system]} installed · {b.units[system]*modules[system].cost} sectors · {(b.units[system]*modules[system].cost*1.65).toFixed(1)} t installed dry mass</p>{system==='drive'&&<small>Full thrust requires {2*b.units.drive} maneuver power.</small>}{system==='rack'&&<Field name="Heavy seekers in magazine"><input type="number" min={0} max={2*b.units.rack} value={b.heavySeekers??0} onInput={e=>edit(x=>x.heavySeekers=Math.max(0,Math.min(x.units.rack*2,Math.floor(+e.currentTarget.value))))}/><small>{4*b.units.rack-2*(b.heavySeekers??0)} light seekers · each heavy occupies two slots</small></Field>}{system==='tank'&&<small>{s.fuel.toLocaleString()} kg usable propellant.</small>}</div>}</ScrollPanel></section>
      <section class="panel editor"><ScrollPanel label="Blueprint editor"><div class="field-pair"><Field name="Blueprint name"><input maxLength={32} value={b.name} onInput={e=>edit(x=>x.name=e.currentTarget.value)}/></Field><Field name="Load design"><select value="" onChange={e=>{const n=Number(e.currentTarget.value);if(library[n])reset(library[n]);}}><option value="">Saved designs</option>{library.map((x,i)=><option value={i}>{x.name}</option>)}</select></Field></div>
      <div class="field-pair"><Field name="Hull class"><select value={b.size} onChange={e=>reset({...standard(+e.currentTarget.value,b.tech,b.name),...(b.photoHull?{photoHull:b.photoHull}:{})})}>{hulls.map((h,i)=><option value={i}>{h}</option>)}</select></Field><Field name="Technology"><select value={b.tech} onChange={e=>edit(x=>x.tech=+e.currentTarget.value)}>{[1,2,3,4,5,6].map(v=><option>{v}</option>)}</select></Field></div>
      <button class="model-studio-button" onClick={()=>showStudio(true)}>{b.photoHull?'Edit custom model':'Create or import ship model'}</button>
      <HullStudio open={studio} fit={b} apply={h=>{edit(x=>{if(h)x.photoHull=h;else delete x.photoHull;});note('Hull updated. Save blueprint to keep it.');}}
        load={fit=>{reset(fit);note('Model imported. Save blueprint to keep it.');}} close={()=>showStudio(false)}/>
      <div class={'volume '+(v.free<0?'invalid':'')}><span>Internal volume</span><strong>{v.free.toFixed(2)} / {v.capacity} free</strong></div>
      <div class="tabs">{['Systems','Mounts','Shields'].map(t=><button class={t===tab?'active':''} onClick={()=>tabTo(t)}>{t}</button>)}</div>
      <div class="editor-body">{tab==='Systems'?keys.map(k=><div class="unit-row"><button class="inspect-system" aria-pressed={system===k} onClick={()=>inspect(k)}>{modules[k].label}<small>{modules[k].cost} sectors each</small></button><div class="stepper"><button aria-label={'Remove '+modules[k].label} disabled={!b.units[k]} onClick={()=>changeModule(k,-1)}>−</button><output>{b.units[k]}</output><button aria-label={'Install '+modules[k].label} onClick={()=>changeModule(k,1)}>+</button></div></div>):
       tab==='Shields'?<><SectorDial label="Shield facing" value={i=>String(b.shields[i])} selected={i=>i===sector} choose={chooseSector}/>
       <div class="unit-row"><span>Sector {sector+1}<small>{45*sector}–{45*(sector+1)}° clockwise from bow</small></span><div class="stepper"><button aria-label="Reduce selected shield" disabled={!b.shields[sector]} onClick={()=>edit(x=>x.shields[sector]--)}>−</button><output>{b.shields[sector]}</output><button aria-label="Increase selected shield" disabled={b.shields[sector]>=64} onClick={()=>edit(x=>x.shields[sector]++)}>+</button></div></div></>:
       <>{Array.from({length:Math.ceil(b.mounts.length/2)},(_,row)=><div class="mount-pair" key={row}>
         {b.mounts.slice(row*2,row*2+2).map((m,column)=>{
           const i=row*2+column,name='Mount '+String.fromCharCode(65+i);
           return <section class="mount" key={i} aria-label={name}>
             <div class="inline"><Field name={name}><select value={m.type} onChange={e=>edit(x=>x.mounts[i].type=e.currentTarget.value as Weapon)}>{Object.entries(weapons).map(([k,w])=><option value={k}>{w.label}</option>)}</select></Field>
               <button aria-label={'Remove '+name} onClick={()=>edit(x=>x.mounts.splice(i,1))}>Remove</button></div>
             <SectorDial label={name} selected={a=>m.type==='plasma'||!!(m.mask&(1<<a))} disabled={m.type==='plasma'} value={a=>m.type==='plasma'||m.mask&(1<<a)?'ON':'OFF'} choose={a=>edit(x=>x.mounts[i].mask^=1<<a)}/>
             {m.type==='plasma'&&<small>Plasma launchers cover every facing.</small>}
           </section>;
         })}
       </div>)}<button disabled={b.mounts.length>=12} onClick={()=>edit(x=>x.mounts.push({type:'phaser',mask:129}))}>+ Install mount</button></>}</div>
      </ScrollPanel><div class="save-bar"><button class="primary" disabled={!legal} onClick={()=>{try{save(clone(b));setBase(clone(b));note('Blueprint saved to your fleet.');}catch{note('Could not save to local storage. Export the GLB to keep this model.');}}}>Save blueprint ↗</button>{testRefit&&<button disabled={!legal||b.size!==refitSize} onClick={()=>{try{testRefit(clone(b));}catch{note('Could not save this refit to local storage.');}}}>Fight same-seed rematch ↗</button>}<span role="status">{message||(testRefit&&b.size!==refitSize?'This mission slot requires the original hull class.':'')||(!legal?'Check volume, reactor, name, and firing sectors.':'')}</span></div>
      </section></div></main>;
}
