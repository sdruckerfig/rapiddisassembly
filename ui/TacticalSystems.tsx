import {createPortal} from 'preact/compat';
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'preact/hooks';
import type {ComponentChildren,JSX} from 'preact';
import {hulls,specs} from '../game/catalog.ts';
import {armedCharges} from '../game/combat.ts';
import type {Event,Order,Pose,Ship} from '../game/state.ts';
import {bankReport,hardpointPosition,hullProfile,schematicReadings} from './schematic-data.ts';
import type {Reading} from './schematic-data.ts';

const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
interface Props {navigation?:ComponentChildren;ship:Ship;markedSector?:number;relativeSpeed?:number;targetName?:string;pose?:Pose;orders?:Order;events:Event[];inReplay:boolean;visible:boolean;onMount:(i:number)=>void;selected:number}
type Tip={key:string;anchor:DOMRect};
function Tooltip({id,report,anchor}:{id:string;report:Reading;anchor:DOMRect}){
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const el=ref.current!;
    el.style.left=Math.max(6,Math.min(innerWidth-el.offsetWidth-6,anchor.left+anchor.width/2-el.offsetWidth/2))+'px';
    const below=anchor.bottom+6;
    el.style.top=Math.max(6,below+el.offsetHeight<=innerHeight-6?below:anchor.top-el.offsetHeight-6)+'px';
  },[anchor,report]);
  return createPortal(<div ref={ref} id={id} role="tooltip" class="damage-tip"><strong>{report.name}</strong><span>{report.value}</span>
    {report.history.map((e,i)=><small key={i}>+{e.t.toFixed(2)} s · {e.text}</small>)}</div>,document.body);
}
const center={x:160,y:83};
function point(angle:number,rx:number,ry=rx){
  return [Math.cos(angle)*rx,Math.sin(angle)*ry].join(' ');
}
function Hull({ship,side,region}:{ship:Ship;side:boolean;region:(key:string,shape:ComponentChildren)=>ComponentChildren}){
  const wide=20+ship.fit.size*2.5;
  if(ship.station)return <g>{region('hull',side?<path d="M-82 3h164v13H-82z M-26 0l8-9h36l8 9z"/>:
    <><circle r="55" fill="none" stroke-width="14"/><path d="M-56 -4h112v8H-56z M-4 -56h8v112h-8z"/></>)}
    {region('reactor',side?<path d="M-19 2l8-28h22l8 28z"/>:<circle r="17"/>)}</g>;
  const profile=hullProfile(ship.fit.size,ship.original,ship.fit.photoHull);
  if(profile){
    const outline=side?profile.side:profile.overhead;
    return <g>{region('hull',<path d={outline.hull}/>)}
      {ship.fit.units.drive>0&&region('drive',<path d={outline.drive}/>)}
      {region('reactor',<path d={outline.reactor}/>)}
      {ship.fit.units.warp>0&&outline.warp&&region('warp',<path d={outline.warp}/>)}
    </g>;
  }
  const boom=ship.original===0
    ?'M-82 -10L-60 -16 22 -11 101 -2 94 3 18 11 -64 14 -82 10Z'
    :'M-85 -15L-66 -25 -17 -14 60 -2 98 12 53 14 -18 9 -76 6Z';
  return <g>
    {region('hull',side?<><path d="M-88 7l9-18 30-5 30 3 17 5 60 2 45 8-44 9-126 5z"/><path d="M-53 -13l11-13 15-2 28 14z"/></>:
      <><path d={'M-86 -15L-57 -'+wide+' 52 -16 82 0 52 16 -57 '+wide+' -86 15Z'}/>
        {[-1,1].map(sign=><path key={sign} transform={'scale(1 '+sign+') translate(0 '+(-wide)+') rotate(5)'} d={boom}/>)}</>)}
    {ship.fit.units.drive>0&&region('drive',<>{(side?[0]:[-wide,0,wide]).map(y=><g key={y} transform={'translate(-85 '+y+')'}>
      <path d="M-14 -7l13 2 9-2v14l-9-2-13 2z"/><path d="M-9 -5v10m4-10v10"/></g>)}</>)}
    {region('reactor',<g transform="translate(-15 0)"><path d="M-11 -8l5-4H7l6 5v13l-6 5H-7l-4-5Z"/><circle r="5"/></g>)}
    {ship.fit.units.warp>0&&region('warp',<>{(side?[8]:[-wide,wide]).map(y=><g key={y} transform={'translate(-48 '+y+')'}><rect x="-12" y="-4" width="24" height="8" rx="2"/><path d="M-6 -4v8m6-8v8m6-8v8"/></g>)}</>)}
  </g>;
}

export function TacticalSystems({ship,navigation,markedSector,relativeSpeed,targetName,pose,orders,events,inReplay,visible,onMount,selected}:Props){
  const id=useId(),[tip,setTip]=useState<Tip|null>(null);
  const opened=!!tip;
  useEffect(()=>{
    if(!opened)return;
    const dismiss=()=>setTip(null);
    const outside=(e:PointerEvent)=>{if(!(e.target instanceof Element)||!e.target.closest('.schematic-region'))dismiss();};
    window.addEventListener('scroll',dismiss,true);
    window.addEventListener('resize',dismiss);
    document.addEventListener('pointerdown',outside);
    return ()=>{
      window.removeEventListener('scroll',dismiss,true);
      window.removeEventListener('resize',dismiss);
      document.removeEventListener('pointerdown',outside);
    };
  },[opened]);
  const reports=schematicReadings(ship,pose,inReplay,visible,events);
  const fuel=pose?.fuel??ship.fuel;
  const design=specs(ship.fit);
  const deltaV=design.isp*9.80665*Math.log1p(fuel/design.dry);
  const charges=orders?armedCharges(ship,orders):inReplay?pose?.systems?.charges:ship.charges;
  const banks=ship.fit.mounts.map((m,i)=>bankReport(m,i,charges?.[i]));
  for(const [i,b] of banks.entries())reports['mount'+i]={name:b.name,value:b.summary,level:'nominal',history:[]};
  function region(key:string,shape:ComponentChildren,activate?:()=>void){
    const r=reports[key];
    const show=(el:Element)=>setTip({key,anchor:el.getBoundingClientRect()});
    const attrs:JSX.IntrinsicElements['g']={
      role:'button',tabIndex:0,'aria-label':r.name+', '+r.value,'aria-describedby':tip?.key===key?id:undefined,
      onPointerEnter:e=>show(e.currentTarget),onPointerLeave:()=>setTip(null),onFocus:e=>show(e.currentTarget),onBlur:()=>setTip(null),
      onClick:e=>{show(e.currentTarget);activate?.();},
      onKeyDown:e=>{if(e.key==='Escape')setTip(null);if(e.key==='Enter'||e.key===' '){e.preventDefault();show(e.currentTarget);activate?.();}}
    };
    return <g key={key} {...attrs} aria-pressed={activate?key==='mount'+selected:undefined}
      class={'schematic-region '+r.level+(tip?.key===key?' inspected':'')}>{shape}</g>;
  }
  const bank=banks[selected];
  const profile=ship.station?undefined:hullProfile(ship.fit.size,ship.original,ship.fit.photoHull);
  const mounts=ship.fit.mounts.map((_,i)=>{
    const p=hardpointPosition(i,ship.fit.size,ship.original,ship.fit.photoHull);
    return {x:center.x+p.x*32,y:center.y+p.z*25,elevation:center.y-p.y*28};
  });
  function drawing(side:boolean){
    return <svg viewBox="0 0 320 166" role="group" aria-label={side?'Side schematic':'Overhead schematic'}>
      <path class="datum" d="M8 83h304M160 8v150"/>
      {!side&&Array.from({length:8},(_,i)=>{
        const start=i*Math.PI/4+.025,end=(i+1)*Math.PI/4-.025,mid=(start+end)/2;
        return region('sector'+i,<g transform="translate(160 83)" class={'sector-sensor'+(markedSector===i?' marked-sector':'')}>
          <path d={'M'+point(start,142,64)+' A142 64 0 0 1 '+point(end,142,64)} fill="none" stroke-width="8"/>
          <text x={Math.cos(mid)*151} y={Math.sin(mid)*74+3}>{i+1}</text></g>);
      })}
      <g transform="translate(160 83)"><Hull ship={ship} side={side} region={region}/></g>
      {side&&Object.entries(reports).filter(([k])=>['drive','reactor','warp'].includes(k)&&(k!=='drive'||ship.fit.units.drive>0)).map(([key,r])=>{
        const anchor=profile?.anchors[key as keyof typeof profile.anchors];
        const x=anchor?center.x+anchor[0]:key==='drive'?72:key==='warp'?112:150;
        const y=anchor?center.y+anchor[1]:94, labelX=key==='drive'?40:key==='warp'?112:196;
        return region(key,<g class="system-callout"><path d={'M'+x+' '+y+' L'+labelX+' 118v7'} fill="none"/><text x={labelX} y="139">{key==='drive'?'DRIVE':key.toUpperCase()}</text><text x={labelX} y="151">{r.value.split(' integrity')[0].replace(' units operational','')}</text></g>);
      })}
      {!side&&bank&&<g class="coverage" transform={'translate('+mounts[selected].x+' '+mounts[selected].y+')'}>
        {bank.sectors.map(i=><path key={i} d={'M0 0L'+point(i*Math.PI/4,54)+' A54 54 0 0 1 '+point((i+1)*Math.PI/4,54)+'Z'}/>)}</g>}
      {!side&&mounts.map((p,i)=>region('mount'+i,<g class="bank-pin" transform={'translate('+p.x+' '+p.y+')'}>
        <circle r="9"/><text y="3.5">{banks[i].letter}</text></g>,()=>onMount(i)))}
      {side&&bank&&<g class="side-pin" transform={'translate('+mounts[selected].x+' '+mounts[selected].elevation+')'}><path d="M0 0v-20h9"/><text x="16" y="-17">{bank.letter}</text></g>}
    </svg>;
  }
  return <section class="ship-schematic" aria-label="Ship damage and hardpoints" onKeyDown={e=>{if(e.key==='Escape')setTip(null);}}>
    <header>
      <div class="schematic-identity"><h3>{ship.fit.name} <small>{ship.id}</small></h3>
        <small>{(pose?.side??ship.side)?'Sable':'Kestrel'} fleet · {{active:'Active',wreck:'Lost',away:'Withdrawn'}[pose?.status??ship.status]}{(pose?.side??ship.side)!==ship.original?' · Captured':''} · {hulls[ship.fit.size]} · Tech {ship.fit.tech}</small></div>
      <dl class="schematic-readings">
        <div><dt>Hull integrity</dt><dd class={'hull-status '+reports.hull.level}>{inReplay&&!pose?'—':Math.ceil(100*(pose?.hp??ship.hp)/ship.maxHp)+'%'}</dd></div>
        <div><dt>Propellant</dt><dd>{visible?number.format(fuel)+' kg':'—'}</dd></div>
        <div><dt>Relative to {targetName??'contact'}</dt><dd>{relativeSpeed===undefined?'—':number.format(relativeSpeed)+' m/s'}</dd></div>
        <div><dt>Available delta-v</dt><dd>{visible?number.format(deltaV)+' m/s':'—'}</dd></div>
      </dl>
      <div class="schematic-tools">
        <div class="schematic-key"><span class="damaged">Damaged</span><span class="critical">Critical</span></div>
        {navigation}
      </div>
    </header>
    <div class="schematic-views">{[false,true].map(side=><figure key={String(side)}><figcaption>{side?'Side elevation':'Overhead'} <span>{side?'Systems':'Bow →'}</span></figcaption>{drawing(side)}</figure>)}</div>
    <footer>{bank?<><strong>{bank.name}</strong> · {bank.summary}</> :visible?'No mounted weapons':'Weapon telemetry unavailable'}</footer>
    {tip&&reports[tip.key]&&<Tooltip id={id} report={reports[tip.key]} anchor={tip.anchor}/>}</section>;
}
