import {useEffect,useState} from 'preact/hooks';
import {hulls,scenarios,standard} from '../game/catalog.ts';
import type {Blueprint,Mission} from '../game/catalog.ts';
import {createGame,defaults} from '../game/state.ts';
import type {Config,Skill} from '../game/state.ts';
import {Arrow,Field,Sheet} from './shared.tsx';
export type Mode='solo'|'local'|'online';
export function Operations({cfg,change,launch,library,resume,records,join,initialInvite,onlineResume}:{cfg:Config;change:(c:Config)=>void;launch:(mode:Mode)=>void;library:Blueprint[];records:()=>void;resume:(()=>void)|null;join:(code:string,fleet:Blueprint[])=>void;initialInvite:string;onlineResume:(()=>void)|null}){
  const [mode,setMode]=useState<Mode>('solo'),[sheet,setSheet]=useState(initialInvite?'join':''),[code,setCode]=useState(initialInvite);
  const [guest,setGuest]=useState<Config|null>(null),[joinMessage,joinNote]=useState('');
  useEffect(()=>{let current=true;setGuest(null);joinNote('');
    if(sheet==='join'&&/^[A-F0-9]{8}$/i.test(code)){void fetch('/room/'+code).then(async res=>{
      if(!res.ok)throw Error('Room not found. Check the code.');const info=await res.json();if(!current)return;
      if(info.occupied){joinNote('Both seats are occupied.');return;}setGuest({...defaults(info.id),count:info.count});
    }).catch(e=>{if(current)joinNote(String(e.message??e));});}return()=>{current=false;};
  },[code,sheet]);
  const m=scenarios.find(s=>s.id===cfg.id)!,n=scenarios.indexOf(m)+1;
  const titleBreak=m.name.lastIndexOf(' ')+1;
  const modes:Record<Mode,string>={solo:'Solo command',local:'Pass & play',online:'Online duel'};
  function select(id:Mission){if(id==='surprise')setMode('solo');change({...cfg,id,fleets:[[],[]]});}
  const update=(k:Partial<Config>)=>change({...cfg,...k});
  const matchActions=<>
    <button onClick={()=>{setSheet('');records();}}>Saved engagements</button>
    {onlineResume&&<button onClick={onlineResume}>Rejoin match ↗</button>}
    <button onClick={()=>setSheet('join')}>Join with code ↗</button>
    {resume&&<button class="primary resume-local" onClick={resume}>Resume local match <Arrow/></button>}
  </>;
  return <main class="operations">
    <section class="mission-rail" aria-label="Mission selection">
      <h2>Mission roster</h2>
      <div class="roster-list">{scenarios.map((item,i)=>
        <button class="roster-option" aria-pressed={item.id===m.id} onClick={()=>select(item.id)}>
          <img src={'/art/missions/'+item.id+'.webp'} alt=""/>
          <span><small>{String(i+1).padStart(2,'0')} / {item.tag}</small><strong>{item.name}</strong></span>
        </button>)}</div>
      <select class="roster-picker" aria-label="Mission roster" value={m.id} onChange={e=>select(e.currentTarget.value as Mission)}>
        {scenarios.map((item,i)=><option value={item.id}>{String(i+1).padStart(2,'0')} · {item.name}</option>)}
      </select>
      <div class="roster-links">{matchActions}</div>
      <button class="roster-more" onClick={()=>setSheet('matches')}>Matches</button>
    </section>
    <section class="mission-stage" aria-label="Selected mission">
      <img class="mission-art" src={'/art/missions/'+m.id+'.webp'} alt=""/>
      <div class="sector-stamp"><span aria-hidden="true">⌖</span> {m.sector}</div>
      <div class="mission-brief">
        <small class="eyebrow warm">Mission {String(n).padStart(2,'0')} / {m.tag}</small>
        <h1>{m.name.slice(0,titleBreak)}<em>{m.name.slice(titleBreak)}</em></h1>
        <p>{m.objective}</p>
        <div class="launch-controls"><button class="primary" onClick={()=>launch(mode)}>{mode==='online'?'Create private match':'Launch mission'} <Arrow/></button><button class="glass" onClick={()=>setSheet('config')}>Configure</button></div>
        <small class="mission-meta"><span class="live-dot"/>{modes[mode]} · {m.roster} ships</small>
      </div>
    </section>
    {sheet==='matches'&&<Sheet title="Matches" close={()=>setSheet('')}><div class="roster-links dialog-links">{matchActions}</div></Sheet>}
    {sheet==='config'&&<Sheet title="Mission configuration" close={()=>setSheet('')}><p>{m.objective}</p>
      <Field name="Command mode"><select value={mode} onChange={e=>setMode(e.currentTarget.value as Mode)}>{Object.entries(modes).filter(([k])=>m.id!=='surprise'||k==='solo').map(([k,v])=><option value={k}>{v}</option>)}</select></Field>
      {mode==='solo'&&<Field name="Opponent"><select value={cfg.skill} onChange={e=>update({skill:e.currentTarget.value as Skill})}><option value="cadet">Cadet</option><option value="captain">Captain</option><option value="admiral">Admiral</option></select></Field>}
      {(m.id==='dogfight'||m.id==='surprise')&&<Field name={m.id==='surprise'?'Ambushing dreadnoughts':'Ships per standard fleet'}><select value={cfg.count} onChange={e=>update({count:+e.currentTarget.value})}>{[1,2,3,4].map(i=><option>{i}</option>)}</select></Field>}
      {m.id==='surprise'&&<Field name="Your ships"><select value={cfg.wing??1} onChange={e=>update({wing:+e.currentTarget.value})}>{[1,2,3,4].map(i=><option>{i}</option>)}</select></Field>}
      <FleetEditor cfg={cfg} change={change} library={library} guest={mode==='local'}/>
      {cfg.id==='invasion'&&<p class="hint">Embarked battalions · {createGame(cfg).ships.filter(h=>h.original===0).reduce((n,h)=>n+h.troops,0)}. Keep three on the field to claim territory.</p>}
      <button class="primary wide" onClick={()=>setSheet('')}>Apply configuration</button></Sheet>}
    {sheet==='join'&&<Sheet title="Join a private match" close={()=>setSheet('')}><p>Enter the invitation code from the opposing commander.</p><form onSubmit={e=>{e.preventDefault();if(guest)join(code.trim().toUpperCase(),guest.fleets[1]);}}><Field name="Room code"><input value={code} required maxLength={8} pattern="[a-fA-F0-9]{8}" placeholder="8-character code" onInput={e=>setCode(e.currentTarget.value.toUpperCase())}/></Field>{guest&&<><p>{scenarios.find(m=>m.id===guest.id)?.name}</p><FleetEditor cfg={guest} change={setGuest} guest library={library} onlyGuest/></>}{joinMessage&&<p role="status">{joinMessage}</p>}<button disabled={!guest} class="primary wide">Join match ↗</button></form></Sheet>}
  </main>;
}
function FleetEditor({cfg,change,library,guest,onlyGuest=false}:{cfg:Config;change:(c:Config)=>void;library:Blueprint[];guest:boolean;onlyGuest?:boolean}){
  return <>{([0,1] as const).filter(side=>onlyGuest?side===1:side===0||guest).map(side=>{
    const roster:(number|null)[]=cfg.id==='dogfight'?Array(cfg.count).fill(null):cfg.id==='surprise'?Array(cfg.wing??1).fill(null):
      cfg.id==='invasion'?(side?[4,2,2,2]:[4,3,3,3]):cfg.id==='raid'?(side?[4,2,2,2]:[4]):cfg.id==='commerce'&&side?[4]:[3];
    return roster.map((required,i)=>{
      if((cfg.id==='commerce'&&side===1)||(cfg.id==='raid'&&side===1&&i===0))return null;
      const list=library.filter(b=>required===null||b.size===required);
      return <Field name={(side?'Sable':'Kestrel')+' ship '+(i+1)+(required===null?'':' · '+hulls[required])}><select value={cfg.fleets[side][i]?.name??''} onChange={e=>{
        const all=structuredClone(cfg.fleets),value=list.find(b=>b.name===e.currentTarget.value);
        const baseline=(j:number)=>{const b=standard(roster[j]??(j===0?3:2),5,(side?['Vesper','Morrow','Umbra','Vigil']:['Kestrel','Lark','Heron','Sable'])[j]);if(cfg.id==='invasion'&&!side)b.units.troop=1;return b;};
        all[side][i]=value??baseline(i);for(let j=0;j<all[side].length;j++)if(!all[side][j])all[side][j]=baseline(j);
        change({...cfg,fleets:all});}}><option value="">Standard issue</option>{list.map(b=><option value={b.name}>{b.name}{required===null?' · '+hulls[b.size]:''}</option>)}</select></Field>;
    });})}</>;
}
