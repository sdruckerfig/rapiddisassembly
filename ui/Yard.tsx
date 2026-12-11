import {facings as shieldFacings,FiringRange} from './FiringRange.tsx';
import {HullStudio} from './HullStudio.tsx';
import {ScrollPanel} from './ScrollPanel.tsx';
import type {ComponentChildren} from 'preact';
import {useState} from 'preact/hooks';
import {clone,hulls,keys,modules,specs,standard,validBlueprint,volume,weapons} from '../game/catalog.ts';
import type {Blueprint,Module,Weapon} from '../game/catalog.ts';
import {SectorDial} from './SectorDial.tsx';
import {Field,Viewport} from './shared.tsx';

const fittingTabs = ['Systems','Mounts','Shields'] as const;
type FittingTab = typeof fittingTabs[number];


function FittingPanel({name,active,children}:{name:FittingTab;active:FittingTab;children:ComponentChildren}){
  return <section class="scroll-panel fitting-panel" id={`yard-panel-${name}`} role="tabpanel"
    aria-labelledby={`yard-tab-${name}`} tabIndex={0} hidden={name!==active}>{children}</section>;
}

export function Yard({library,save,initial,back,reduced,testRefit,refitSize}:{testRefit?:(b:Blueprint)=>void;refitSize?:number;library:Blueprint[];save:(b:Blueprint)=>void;initial:Blueprint;back:()=>void;reduced:boolean}){
  const [b,set]=useState(clone(initial)),[tab,tabTo]=useState<FittingTab>('Systems'),[cut,toggle]=useState(false),[message,note]=useState(''),[zoom,setZoom]=useState(1);
  const [studio,showStudio]=useState(false);
  const [rangeOpen,openRange]=useState(false);
  const modelAction=b.photoHull?'Edit custom model':'Create or import ship model';
  const [viewReset,resetView]=useState(0);
  const zoomBy=(factor:number)=>setZoom(current=>Math.max(.65,Math.min(3,current*factor)));
  const [pane,setPane]=useState('Hull');
  const [system,inspect]=useState<Module>('drive'),[sector,chooseSector]=useState(0);
  const hardpoint:Partial<Record<Module,string>>={drive:'nozzle',reactor:'engineering',rack:'rack',bay:'bay',armor:'armor-panel',tank:'spine',crew:'bridge'};
  const [base,setBase]=useState(clone(initial));const s=specs(b),prev=specs(base),v=volume(b),legal=validBlueprint(b);
  const edit=(fn:(draft:Blueprint)=>void)=>{const copy=clone(b);fn(copy);set(copy);note('');};
  function changeModule(k:Module,delta:number){inspect(k);edit(x=>{x.units[k]=Math.max(0,Math.min(120,x.units[k]+delta));if(k==='rack'&&x.heavySeekers)x.heavySeekers=Math.min(x.heavySeekers,x.units.rack*2);});}
  function moveTab(event:KeyboardEvent,index:number){
    const last=fittingTabs.length-1;
    let next:number;
    switch(event.key){
      case 'ArrowLeft': next=index===0?last:index-1; break;
      case 'ArrowRight': next=index===last?0:index+1; break;
      case 'Home': next=0; break;
      case 'End': next=last; break;
      default: return;
    }
    event.preventDefault();
    tabTo(fittingTabs[next]);
    document.getElementById(`yard-tab-${fittingTabs[next]}`)?.focus();
  }
  function inspectFacing(index:number){
    chooseSector(index);
    document.getElementById(`yard-facing-${index}`)?.focus();
  }
  function changeBattery(index:number,delta:number){
    chooseSector(index);
    edit(x=>{x.shields[index]=Math.max(0,Math.min(64,x.shields[index]+delta));});
  }
  const reset=(fit:Blueprint)=>{set(clone(fit));setBase(clone(fit));note('');};
  const stat=(name:string,value:number,prior:number,units:string,digits=0)=><div class="stat"><small>{name}</small><strong>{value.toFixed(digits)} <em>{units}</em></strong>{Math.abs(value-prior)>.001&&<span class="delta">{value>prior?'+':''}{(value-prior).toFixed(digits)}</span>}</div>;
  return <main class="workpage" data-pane={pane}><div class="page-title"><div><small class="eyebrow">Fleet engineering</small><h1>Shipyard</h1></div><button class="ghost" onClick={back}>Return to operations ↗</button></div>
    <div class="pane-switch" aria-label="Shipyard view">{['Hull','Specifications','Blueprint'].map(x=><button aria-pressed={pane===x} onClick={()=>setPane(x)}>{x}</button>)}</div>
    <div class="yard-grid"><section class="visual-card"><div class="visual-head"><span class="live-dot"/>{rangeOpen?'Practice range':'Orbital drydock'} <span class="right mono">Berth 03 / {hulls[b.size]}</span></div>
      <div class={'yard-view'+(rangeOpen?' range-open':'')}>{rangeOpen?<FiringRange fit={b} base={base} reduced={reduced} close={()=>openRange(false)}/>:<><Viewport data={{mode:'yard',fit:b,inspection:tab==='Systems'?hardpoint[system]:tab==='Mounts'?'Turret ring':undefined,inspectionLabel:tab==='Mounts'?'Weapon mounts':modules[system].label,cutaway:cut,side:0,reduced,zoom,zoomBy,viewReset,quality:'high'}}/><div class="view-tools"><button onClick={()=>openRange(true)}>Firing range</button>{!b.photoHull&&<button onClick={()=>toggle(!cut)} aria-pressed={cut}>Hull cutaway {cut?'on':'off'}</button>}<button aria-label="Zoom out" disabled={zoom<=.65} onClick={()=>zoomBy(1/1.25)}>−</button><button class="mono" aria-label="Reset inspection view" title="Reset zoom and orbit" onClick={()=>{setZoom(1);resetView(n=>n+1);}}>{Math.round(zoom*100)}%</button><button aria-label="Zoom in" disabled={zoom>=3} onClick={()=>zoomBy(1.25)}>+</button></div></>}</div>
      <ScrollPanel label="Hull details"><div class="ship-caption"><small class="eyebrow">{hulls[b.size]} / Tech {b.tech}</small><h2>{b.name||'Unnamed hull'}</h2></div>
      <div class="stats">{stat('Installed thrust',s.thrust/1000,prev.thrust/1000,'kN')}{stat('Acceleration',s.accel,prev.accel,'m/s²',2)}{stat('Delta-v',s.dv,prev.dv,'m/s')}{stat('Power',s.power,prev.power,'PU')}{stat('Wet mass',(s.dry+s.fuel)/1000,(prev.dry+prev.fuel)/1000,'t',1)}{stat('Propellant',s.fuel/1000,prev.fuel/1000,'t',1)}{stat('Dry mass',s.dry/1000,prev.dry/1000,'t',1)}{stat('Free volume',v.free,volume(base).free,'sectors',2)}</div>
      {tab==='Systems'&&<div class="fitting-detail"><strong>{modules[system].label}</strong><p>{b.units[system]} installed · {b.units[system]*modules[system].cost} sectors · {(b.units[system]*modules[system].cost*1.65).toFixed(1)} t installed dry mass</p>{system==='drive'&&<small>Full thrust requires {2*b.units.drive} maneuver power.</small>}{system==='rack'&&<Field name="Heavy seekers in magazine"><input type="number" min={0} max={2*b.units.rack} value={b.heavySeekers??0} onInput={e=>edit(x=>x.heavySeekers=Math.max(0,Math.min(x.units.rack*2,Math.floor(+e.currentTarget.value))))}/><small>{4*b.units.rack-2*(b.heavySeekers??0)} light seekers · each heavy occupies two slots</small></Field>}{system==='tank'&&<small>{s.fuel.toLocaleString()} kg usable propellant.</small>}</div>}</ScrollPanel></section>
      <section class="panel editor" aria-label="Blueprint editor">
        <div class="blueprint-setup">
          <div class="blueprint-fields">
            <Field name="Blueprint name" shortName="Name"><input maxLength={32} value={b.name} onInput={e=>edit(x=>x.name=e.currentTarget.value)}/></Field>
            <Field name="Load design" shortName="Designs"><select value="" onChange={e=>{const value=e.currentTarget.value;if(value!==''&&library[+value])reset(library[+value]);}}>
              <option value="">Open</option>{library.map((x,i)=><option key={i} value={i}>{x.name}</option>)}
            </select></Field>
            <Field name="Hull class"><select value={b.size} onChange={e=>reset({...standard(+e.currentTarget.value,b.tech,b.name),...(b.photoHull?{photoHull:b.photoHull}:{})})}>
              {hulls.map((h,i)=><option key={h} value={i}>{h}</option>)}
            </select></Field>
            <Field name="Technology" shortName="Tech"><select value={b.tech} onChange={e=>edit(x=>x.tech=+e.currentTarget.value)}>
              {[1,2,3,4,5,6].map(level=><option key={level}>{level}</option>)}
            </select></Field>
            <button type="button" class="model-studio-button" aria-haspopup="dialog" aria-label={modelAction}
              title={modelAction} onClick={()=>showStudio(true)}>
              <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
                stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
                <path d="m12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10"/>
              </svg>
            </button>
          </div>
          <div class={'volume '+(v.free<0?'invalid':'')}><span>Internal volume</span><strong>{v.free.toFixed(2)} / {v.capacity} free</strong></div>
        </div>
        <HullStudio open={studio} fit={b} apply={h=>{edit(x=>{if(h)x.photoHull=h;else delete x.photoHull;});note('Hull updated. Save blueprint to keep it.');}}
          load={fit=>{reset(fit);note('Model imported. Save blueprint to keep it.');}} close={()=>showStudio(false)}/>
        <div class="tabs" role="tablist" aria-label="Blueprint fittings">
          {fittingTabs.map((name,i)=><button key={name} id={`yard-tab-${name}`} role="tab" aria-selected={tab===name}
            aria-controls={`yard-panel-${name}`} tabIndex={tab===name?0:-1} class={tab===name?'active':''}
            onClick={()=>tabTo(name)} onKeyDown={e=>moveTab(e,i)}>{name}</button>)}
        </div>
        <FittingPanel name="Systems" active={tab}>
          {keys.map(k=>{
            const {label,cost,description}=modules[k];
            return <div class="unit-row fitting-unit" key={k}>
              <button class="inspect-system" aria-pressed={system===k} aria-describedby={`yard-help-${k}`} onClick={()=>inspect(k)}>{label}</button>
              <small class="unit-cost">{cost} {cost===1?'sector':'sectors'} each</small>
              <div class="stepper">
                <button aria-label={'Remove '+label} disabled={!b.units[k]} onClick={()=>changeModule(k,-1)}>−</button>
                <output>{b.units[k]}</output>
                <button aria-label={'Install '+label} disabled={b.units[k]>=120} onClick={()=>changeModule(k,1)}>+</button>
              </div>
              <p class="fitting-description" id={`yard-help-${k}`}>{description}</p>
            </div>;
          })}
        </FittingPanel>
        <FittingPanel name="Mounts" active={tab}><button class="text-button" onClick={()=>{openRange(true);setPane('Hull');}}>Test this loadout in the firing range ↗</button>
          {b.mounts.length>0&&<p class="fitting-description dial-guide">Switch sectors on to set where each weapon can fire.</p>}
          <div class="mount-grid">{b.mounts.map((m,i)=>{
            const name='Mount '+String.fromCharCode(65+i);
            return <section class="mount" key={i} aria-label={name}>
              <div class="inline"><Field name={name}><select value={m.type} aria-describedby={`yard-mount-help-${i}`} onChange={e=>edit(x=>x.mounts[i].type=e.currentTarget.value as Weapon)}>
                {Object.entries(weapons).map(([id,w])=><option key={id} value={id}>{w.label}</option>)}
              </select></Field><button aria-label={'Remove '+name} onClick={()=>edit(x=>x.mounts.splice(i,1))}>Remove</button></div>
              <p class="fitting-description" id={`yard-mount-help-${i}`}>{weapons[m.type].description}</p>
              <SectorDial label={name} selected={a=>m.type==='plasma'||!!(m.mask&(1<<a))} disabled={m.type==='plasma'}
                value={a=>m.type==='plasma'||m.mask&(1<<a)?'ON':'OFF'} choose={a=>edit(x=>x.mounts[i].mask^=1<<a)}/>
            </section>;
          })}</div>
          <div class="install-mount"><button aria-describedby="yard-install-help" disabled={b.mounts.length>=12}
            onClick={()=>edit(x=>x.mounts.push({type:'phaser',mask:129}))}>+ Install mount</button>
            <p class="fitting-description" id="yard-install-help">Adds a weapon with its own firing arc.</p></div>
        </FittingPanel>
        <FittingPanel name="Shields" active={tab}>
          <p class="fitting-description dial-guide">Sectors run clockwise from the bow. Each battery absorbs 3 damage.</p>
          <SectorDial label="Shield facing" value={i=>String(b.shields[i])} selected={i=>i===sector} choose={inspectFacing}/>
          {b.shields.map((count,i)=><div class="unit-row fitting-unit" key={i}>
            <button class="inspect-system" id={`yard-facing-${i}`} aria-pressed={sector===i} aria-describedby={`yard-shield-help-${i}`}
              onClick={()=>chooseSector(i)}>Sector {i+1}</button>
            <small class="unit-cost">{45*i}–{45*(i+1)}°</small>
            <div class="stepper">
              <button aria-label={`Remove sector ${i+1} battery`} disabled={!count} onClick={()=>changeBattery(i,-1)}>−</button>
              <output>{count}</output>
              <button aria-label={`Add sector ${i+1} battery`} disabled={count>=64} onClick={()=>changeBattery(i,1)}>+</button>
            </div>
            <p class="fitting-description" id={`yard-shield-help-${i}`}>Protects the {shieldFacings[i]}.</p>
          </div>)}
        </FittingPanel>
        <div class="save-bar">
          <button class="primary" disabled={!legal} onClick={()=>{
            try {
              save(clone(b));
              setBase(clone(b));
              note('Blueprint saved to your fleet.');
            } catch {
              note('Could not save to local storage. Export the GLB to keep this model.');
            }
          }}>Save blueprint ↗</button>
          {testRefit&&<button disabled={!legal||b.size!==refitSize} onClick={()=>{
            try { testRefit(clone(b)); }
            catch { note('Could not save this refit to local storage.'); }
          }}>Fight same-seed rematch ↗</button>}
          <span role="status">{message||(testRefit&&b.size!==refitSize?'This mission slot requires the original hull class.':'')
            ||(!legal?'Check volume, reactor, name, and firing sectors.':'')}</span>
        </div>
      </section></div></main>;
}
