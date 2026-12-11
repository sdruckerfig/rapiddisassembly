import {useEffect,useRef,useState} from 'preact/hooks';
import type {OfficerAdvice} from '../game/after-action.ts';
import type {Side} from '../game/catalog.ts';
import {frameAt} from '../game/combat.ts';
import type {PracticeSource} from '../game/practice.ts';
import type {Orders,Replay} from '../game/state.ts';
import {Battle} from './Battle.tsx';
import {breakupDuration,replayEndTime} from './director.ts';
import {Viewport} from './shared.tsx';
import {describeMoment} from '../game/duel-coach.ts';

interface Props {
  advice:OfficerAdvice;side:Side;load:(turn:number)=>Promise<PracticeSource>;reduced:boolean;
  privateRival:boolean;soundOn:boolean;close:()=>void;
}

export function TurnPractice(p:Props){
  const [source,setSource]=useState<PracticeSource|null>(null),[draft,setDraft]=useState<Orders>({});
  const [result,setResult]=useState<Replay|null>(null),[error,fail]=useState(''),[busy,working]=useState(false);
  const [attempt,retry]=useState(0),[version,view]=useState<'original'|'practice'>('practice');
  const [second,seek]=useState(0),[running,play]=useState(false);
  const clock=useRef(0),resolving=useRef(false);
  useEffect(()=>{
    let active=true;
    p.load(p.advice.turn!).then(start=>{if(active){setSource(start);setDraft(structuredClone(start.orders));}}).catch(e=>{if(active)fail(String(e));});
    return ()=>{active=false;};
  },[attempt,p.advice.turn]);
  const replay=version==='original'?source?.original:result;
  const end=replay?replayEndTime(replay.events.filter(e=>e.kind==='destroy'),p.reduced):16;
  function go(t:number){clock.current=t;seek(t);}
  useEffect(()=>{
    if(!running)return;
    let raf=0,last=performance.now();
    const step=(now:number)=>{go(Math.min(end,clock.current+Math.min(100,now-last)/1000));last=now;
      if(clock.current<end)raf=requestAnimationFrame(step);else play(false);};
    raf=requestAnimationFrame(step);
    return ()=>cancelAnimationFrame(raf);
  },[running,end]);
  async function simulate(){
    if(!source||resolving.current)return;
    resolving.current=true;working(true);fail('');
    try{setResult(await source.simulate(draft));view('practice');go(0);play(false);}
    catch(e){fail(String(e));}finally{resolving.current=false;working(false);}
  }
  if(!source)return <main class="center-panel"><h1>Practice turn {p.advice.turn}</h1><p role="status">{error||'Reading the flight recorder…'}</p>
    {error&&<button onClick={()=>{fail('');retry(attempt+1);}}>Retry</button>} <button onClick={p.close}>Return to after-action report</button></main>;
  if(!result||!replay)return <Battle state={source.state} side={p.side} orders={draft} update={(id,o)=>setDraft({...draft,[id]:o})} replaceOrders={setDraft}
    exerciseAdvice={p.advice} privateRival={p.privateRival} busy={busy} commit={simulate} replay={null} playing={false} resumeDraft soundOn={p.soundOn} reduced={p.reduced} leave={p.close}
    enterReplay={p.close} exitReplay={p.close} rematch={p.close} onAbout={p.close} surrender={p.close} refit={p.close} error={error}/>;
  const state=source.state,original=source.original.frames.at(-1)!,alternate=result.frames.at(-1)!;
  const selected=state.ships.find(h=>h.id===p.advice.shipId)??state.ships.find(h=>h.side===p.side)!;
  const event=replay.events.findLast(e=>e.t<=second&&second-e.t<=breakupDuration&&['hit','destroy','capture','withdraw'].includes(e.kind));
  return <main class="workpage practice-results"><div class="page-title"><div><small class="eyebrow">Flight recorder / Turn {p.advice.turn}</small><h1>Practice comparison</h1></div>
    <button onClick={p.close}>Return to after-action report</button></div>
    <div class="practice-layout"><section class="visual-card"><div class="visual-head">{version==='original'?'Original':'Practice'} replay <span class="right mono">+{second.toFixed(2)} s</span></div>
      <div class="battle-view"><Viewport data={{state,ship:selected,side:p.side,mode:p.reduced?'plot':'cinema',frame:frameAt(replay,second),time:second,readReplayTime:()=>clock.current,
        replay,losses:replay.events.filter(e=>e.kind==='destroy'),zoom:1,reduced:p.reduced,quality:'high'}}/>{event&&<p class="battle-caption">{describeMoment(event,state.ships)}</p>}</div>
      <div class="comparison-controls"><div class="inline wrap">{(['original','practice'] as const).map(v=><button aria-pressed={v===version} onClick={()=>{play(false);view(v);const r=v==='original'?source.original:result;go(Math.min(second,replayEndTime(r.events.filter(e=>e.kind==='destroy'),p.reduced)));}}>{v==='original'?'Original replay':'Practice replay'}</button>)}
      <button onClick={()=>{if(clock.current>=end)go(0);play(!running);}}>{running?'Pause':'Play'}</button></div>
      <label>Compare at +{second.toFixed(2)} s<input type="range" aria-label="Comparison replay time" min="0" max={end} step=".25" value={second} onInput={e=>{play(false);go(+e.currentTarget.value);}}/></label></div></section>
      <section class="panel practice-outcome"><h2>End of turn {p.advice.turn}</h2><p>{p.advice.text}</p>
      <table><thead><tr><th>Ship</th><th>Original</th><th>Practice</th></tr></thead><tbody>{state.ships.map(h=>{
        const a=original.ships.find(x=>x.id===h.id),b=alternate.ships.find(x=>x.id===h.id);
        return a&&b&&<tr key={h.id}><th>{h.fit.name} <small>{h.id}</small></th>{[a,b].map(x=><td>{Math.ceil(x.hp/h.maxHp*100)}% hull<small>{x.status==='wreck'?'Lost':x.status==='away'?'Withdrew':''}</small>
          {(!p.privateRival||x.side===p.side)&&<small>{Number.isFinite(x.fuel)?Math.round(x.fuel).toLocaleString()+' kg':'Fuel unrecorded'}</small>}</td>)}</tr>;
      })}</tbody></table><p class="hint">Both runs use the same starting state and rival orders. Your original result is on record.</p>
      <button class="primary" onClick={()=>{play(false);setResult(null);}}>Edit practice orders ↗</button></section></div>
  </main>;
}
