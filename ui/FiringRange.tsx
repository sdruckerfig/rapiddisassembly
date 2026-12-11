import {useEffect,useMemo,useState} from 'preact/hooks';
import {clamp,weapons} from '../game/catalog.ts';
import type {Blueprint} from '../game/catalog.ts';
import {firingEnvelope,sector} from '../game/combat.ts';
import {bankLetter} from '../game/turn-plan.ts';
import {formatTurnSecond} from './director.ts';
import {hullProfile} from './schematic-data.ts';

const radius=99,maxMeters=20000;
const facings=['starboard bow','forward starboard side','aft starboard side','starboard stern','port stern','aft port side','forward port side','port bow'] as const;
export {facings};
function polar(x:number,y:number){
  const degrees=(Math.atan2(y,x)*180/Math.PI+360)%360;
  return {degrees,meters:Math.min(maxMeters,Math.hypot(x,y))};
}
function flyby(t:number){return polar(-15000+30000*t/16,4500);}
function passWindows(fit:Blueprint){
  return fit.mounts.map(mount=>{
    let quarters=0;
    for(let i=0;i<64;i++){
      const point=flyby((i+.5)/4);
      if(firingEnvelope(mount,sector(0,-point.degrees*Math.PI/180),point.meters)==='Can bear')quarters++;
    }
    return quarters/4;
  });
}
export function FiringRange({fit,base,reduced,close}:{fit:Blueprint;base:Blueprint;reduced:boolean;close:()=>void}){
  const [position,set]=useState({degrees:22.5,meters:6000}),[t,time]=useState(0),[running,play]=useState(false);
  const selected=sector(0,-position.degrees*Math.PI/180),angle=position.degrees*Math.PI/180;
  const x=radius*Math.cos(angle)*position.meters/maxMeters,y=radius*Math.sin(angle)*position.meters/maxMeters;
  const profile=useMemo(()=>hullProfile(fit.size,0,fit.photoHull),[fit.size,fit.photoHull]);
  const windows=useMemo(()=>passWindows(fit),[fit]),previous=useMemo(()=>passWindows(base),[base]);
  function sample(at:number){time(at);set(flyby(at));}
  useEffect(()=>{
    if(!running)return;
    const started=performance.now(),initial=t;
    const id=setInterval(()=>{
      const at=Math.min(16,initial+(performance.now()-started)/1000);
      sample(at);if(at>=16)play(false);
    },80);
    return ()=>clearInterval(id);
  },[running]);
  function point(e:PointerEvent & {currentTarget:SVGSVGElement}){
    const matrix=e.currentTarget.getScreenCTM();if(!matrix)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    play(false);set(polar(p.x*maxMeters/radius,p.y*maxMeters/radius));
  }
  return <section class="firing-range" aria-label="Shipyard firing range"><header><strong>{fit.name||'Unnamed hull'} · Firing range</strong><button onClick={close}>Return to drydock</button></header>
    <div class="range-body"><svg viewBox="-117 -117 234 234" role="img" aria-label={'Practice contact in sector '+(selected+1)}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);point(e);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))point(e);}}>
      {[0,1,2,3,4,5,6,7].map(i=>{
        const a=i*Math.PI/4,b=a+Math.PI/4,mid=(a+b)/2;
        return <g key={i}><path class={i===selected?'selected':''} d={'M0 0L'+Math.cos(a)*radius+' '+Math.sin(a)*radius+'A99 99 0 0 1 '+Math.cos(b)*radius+' '+Math.sin(b)*radius+'Z'}/>
          <text x={108*Math.cos(mid)} y={108*Math.sin(mid)+3}>{i+1}</text></g>;
      })}
      <circle class="range-ring" r={radius/2}/><path class="range-pass" d="M-74.25 22.275h148.5"/>
      <path class="range-hull" transform="scale(.17)" d={profile?.overhead.hull??'M-90 -32L100 0 -90 32 -65 0Z'}/>
      <text x="32" y="-3" class="range-bow">Bow →</text><line x1="0" y1="0" x2={x} y2={y} class="range-line"/>
      <circle class="range-contact" cx={x} cy={y} r="4.5"/></svg>
      <div class="range-data"><h3>Sector {selected+1} · {facings[selected]}</h3><p>Drag the contact or set its bearing and range.</p>
        <label>Bearing · {Math.round(position.degrees)}°<input aria-label="Contact bearing" type="range" min="0" max="359" step="1" value={Math.round(position.degrees)} onInput={e=>{play(false);set({...position,degrees:+e.currentTarget.value});}}/></label>
        <label>Range · {(position.meters/1000).toFixed(1)} km<input aria-label="Contact range in meters" type="range" min="0" max={maxMeters} step="100" value={position.meters} onInput={e=>{play(false);set({...position,meters:+e.currentTarget.value});}}/></label>
        <table><thead><tr><th>Bank</th><th>Contact</th><th>Flyby window</th></tr></thead><tbody>{fit.mounts.map((m,i)=>{
          const status=firingEnvelope(m,selected,position.meters);
          return <tr key={i}><th>{bankLetter(i)} · {weapons[m.type].label}</th><td class={status==='Can bear'?'in-arc':''}>{status}</td><td>{windows[i]} s{previous[i]!==undefined&&previous[i]!==windows[i]&&<small>was {previous[i]} s</small>}</td></tr>;
        })}</tbody></table>{!fit.mounts.length&&<p>Install a mount to test its coverage.</p>}</div></div>
    <footer><label>Test flyby · +{formatTurnSecond(t)} s<input aria-label="Test flyby second" type="range" min="0" max="16" step=".25" value={t} onInput={e=>{play(false);sample(+e.currentTarget.value);}}/></label>
      {reduced?<button onClick={()=>sample(t>=16?0:clamp(t+1,0,16))}>{t>=16?'Restart flyby':'Step flyby +1 s'}</button>:<button onClick={()=>{if(running){play(false);return;}sample(0);play(true);}}>{running?'Stop flyby':'Run flyby'}</button>}</footer>
  </section>;
}
