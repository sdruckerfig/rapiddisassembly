import {loadDesigns,storeDesign} from './design-library.ts';
import {render} from 'preact';
import {useEffect,useRef,useState} from 'preact/hooks';
import '@fontsource-variable/orbitron/wght.css';
import '@fontsource-variable/ibm-plex-sans/wght.css';
import '@fontsource/ibm-plex-mono/500.css';
import './style.css';
import './workspace.css';
import {clone,hulls,scenarios,standard} from '../game/catalog.ts';
import type {Blueprint,Side} from '../game/catalog.ts';
import {createGame,defaultOrders,defaults,scores,validOrders} from '../game/state.ts';
import type {Config,Order,Orders,Replay,State} from '../game/state.ts';
import {unpackFlight} from '../game/archive.ts';
import type {FlightRecord} from '../game/archive.ts';
import {Link,StaleMatch,activateMatch,listMatches,history,installRecord,loadMatch,readSetting,recordedOrders,saveMatch,savedSeat,roomDraft,setSetting,sound} from './session.ts';
import type {DuelBenchmark,LocalMatch} from './session.ts';
import type {Request,RoomView} from '../net/protocol.ts';
import {Badge,Sheet} from './shared.tsx';
import {Operations} from './Operations.tsx';
import type {Mode} from './Operations.tsx';
import {Yard} from './Yard.tsx';
import {audioSettings,selectMissionMusic} from './audio.ts';
import {Battle} from './Battle.tsx';
function App(){
  const [page,go]=useState<'operations'|'yard'|'battle'|'connecting'>('operations'),[manual,guide]=useState(''),[error,note]=useState('');
  const [cfg,config]=useState<Config>(defaults()),[library,setLib]=useState<Blueprint[]>(loadDesigns);
  const [yard,loadYard]=useState<Blueprint>(library[0]??standard()),[local,setLocal]=useState<LocalMatch|null>(null),[room,showRoom]=useState<RoomView|null>(null);
  const [orders,setOrders]=useState<Orders>({}),[playing,play]=useState(false),[historic,setHistoric]=useState<Replay|null>(null),[busy,setBusy]=useState(false),[online,setOnline]=useState(false);
  const [audio,setAudio]=useState(()=>readSetting('sound',true)),[reduced,reduce]=useState(()=>readSetting('reduced',matchMedia('(prefers-reduced-motion: reduce)').matches));
  const [music,setMusic]=useState(()=>readSetting('musicVolume',.35)),[effects,setEffects]=useState(()=>readSetting('effectsVolume',.72));
  useEffect(()=>{audioSettings(audio,music,effects);},[audio,music,effects]);
  useEffect(()=>{const wake=()=>{if(audio)audioSettings(true,music,effects);};window.addEventListener('pointerdown',wake,{once:true});window.addEventListener('keydown',wake,{once:true});return()=>{window.removeEventListener('pointerdown',wake);window.removeEventListener('keydown',wake);};},[audio,music,effects]);
  const [fullscreen,setFullscreen]=useState(()=>!!document.fullscreenElement);
  const [fullscreenError,setFullscreenError]=useState('');
  useEffect(()=>{
    const update=()=>{
      setFullscreen(!!document.fullscreenElement);
      setFullscreenError('');
    };
    document.addEventListener('fullscreenchange',update);
    return ()=>document.removeEventListener('fullscreenchange',update);
  },[]);
  async function toggleFullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{
      setFullscreenError('Full screen was blocked. Use the Full screen command in your browser menu.');
    }
  }
  const fullscreenLabel=fullscreen?'Exit full screen':'Enter full screen';
  const [renderer,setRenderer]=useState(()=>readSetting('renderer','webgl')),[quality,setQuality]=useState(()=>readSetting('quality','standard'));
  const [savedGames,setSavedGames]=useState<Awaited<ReturnType<typeof listMatches>>>([]);
  const [ready,markReady]=useState(false);
  const [onlineRefit,editOnlineRefit]=useState<{room:string;token:string;ship:string;size:number}|null>(null);
  const [refit,setRefit]=useState<{config:Config;mode:'solo'|'local';side:Side;slot:number;size:number}|null>(null);
  const connection=useRef<Link|null>(null),lastView=useRef<RoomView|null>(null),current=useRef<LocalMatch|null>(null),worker=useRef<Worker|null>(null),draftId=useRef(0);
  const initialInvite=useRef(new URLSearchParams(location.search).get('join')?.slice(0,8)??'');
  const matchKey=()=>globalThis.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random().toString(36).slice(2);
  const remember=(m:LocalMatch)=>{current.current=m;setLocal(m);};
  const storageError=()=>note('Browser storage is unavailable. Keep this tab open and export your match from the flight manual.');
  useEffect(()=>{loadMatch().then(m=>{if(m?.version===1)remember(m);}).catch(storageError).finally(()=>markReady(true));return()=>{connection.current?.close();worker.current?.terminate();};},[]);
  async function recoverSave(err:unknown){
    if(!(err instanceof StaleMatch)){storageError();return false;}
    const latest=await loadMatch();if(latest){remember(latest);restore(latest);}
    note('Another tab updated the local match. Its latest orders have been loaded.');return true;
  }
  const write=(m:LocalMatch,newMatch=false)=>{const next={...m,revision:(m.revision??0)+1};remember(next);void saveMatch(next,undefined,newMatch).catch(recoverSave);};
  const home=()=>{setRefit(null);editOnlineRefit(null);draftId.current++;connection.current?.close();connection.current=null;lastView.current=null;showRoom(null);setOnline(false);go('operations');note('');play(false);setHistoric(null);};
  function restore(m:LocalMatch){
    setOnline(false);setOrders(m.drafts&&validOrders(m.state,m.side,m.drafts)?clone(m.drafts):defaultOrders(m.state,m.side));go('battle');play(false);setHistoric(null);note('');}
  function begin(mode:Mode,provided?:Config,previousDuel?:DuelBenchmark){
    const chosen=clone(provided??cfg);if(!provided)chosen.seed=crypto.getRandomValues(new Uint32Array(1))[0];
    if(mode==='online'){connect({type:'create',config:chosen});return;}
    if(!provided&&mode==='solo'&&chosen.id==='duel'&&chosen.fleets.every(f=>!f.length)&&!readSetting('introducedShields',false)){
      chosen.exercise='shield';
      setSetting('introducedShields',true);
    }
    const state=createGame(chosen),m:LocalMatch={version:1,key:matchKey(),config:chosen,state,side:0,mode,previousDuel,hidden:false,first:null,replay:null,drafts:null};
    write(m,true);restore(m);
  }
  function connect(msg:Request){
    connection.current?.close();lastView.current=null;setOnline(true);go('connecting');note('');play(false);setHistoric(null);
    connection.current=new Link(msg,view=>{
      const old=lastView.current;lastView.current=view;showRoom(view);go('battle');
      if(!old||old.room!==view.room||old.state.turn!==view.state.turn||(!old.occupied&&view.occupied)){
        const draft=roomDraft(view.room+'/'+view.state.turn+'/'+view.side);
        const fresh=draft&&validOrders(view.state,view.side,draft)?draft:defaultOrders(view.state,view.side);setOrders(fresh);setHistoric(null);
        play(!!old&&old.room===view.room&&view.state.turn>old.state.turn);
      }
      setBusy(false);
    },message=>{note(message);if(message)setBusy(false);});
  }
  async function loadTurn(n:number){
    if(online){
      if(!connection.current)throw Error('Reconnect to load the flight recorder.');
      return connection.current.readTurn(n);
    }
    if(local?.replay?.turn===n)return local.replay;
    return local?history(local.key,n):undefined;
  }
  async function openTurn(n:number){
    const token=draftId.current;
    try{
      const r=await loadTurn(n);
      if(token!==draftId.current)return;
      if(r){setHistoric(r);play(true);}else note('Replay unavailable.');
    }catch(err){if(token===draftId.current)note(String(err));}
  }
  function update(id:string,o:Order){replaceOrders({...orders,[id]:o});}
  function replaceOrders(next:Orders){
    setOrders(next);
    if(online&&room)roomDraft(room.room+'/'+room.state.turn+'/'+room.side,next);
    if(!online&&current.current){const m={...current.current,drafts:next};write(m);}
  }
  function commit(){
    const s=online?room?.state:local?.state,side=online?room?.side:local?.side;
    if(!s||side===undefined||busy||!validOrders(s,side,orders)){note('Check the fleet orders and reactor allocation.');return;}
    note('');sound('commit',audio);
    if(online){setBusy(true);connection.current?.send({type:'commit',turn:s.turn,orders});return;}
    if(!local)return;
    if(local.mode==='local'&&side===0){const m={...local,side:1 as Side,first:clone(orders),hidden:true,drafts:null};write(m);setOrders(defaultOrders(s,1));return;}
    setBusy(true);const m=local,w=worker.current=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'});
    w.onerror=()=>{note('Turn resolution failed. Your prior turn is saved.');setBusy(false);w.terminate();};
    w.onmessage=async e=>{
      w.terminate();worker.current=null;
      if(e.data.error){note(e.data.error);setBusy(false);return;}
      const out=e.data as {state:State;replay:Replay;orders:[Orders,Orders]};
      const fresh:LocalMatch={...m,revision:(m.revision??0)+1,state:out.state,side:0,hidden:m.mode==='local',first:null,replay:out.replay,drafts:null};
      try{await saveMatch(fresh,{orders:out.orders,replay:out.replay});}catch(err){if(await recoverSave(err)){setBusy(false);return;}}
      remember(fresh);setOrders(defaultOrders(out.state,0));setHistoric(null);play(true);setBusy(false);
    };
    w.postMessage({state:s,left:side===1?local.first:orders,right:side===1?orders:null,skill:local.config.skill});
  }
  function openYard(b:Blueprint){loadYard(b);go('yard');}
  const saveDesign=(b:Blueprint)=>setLib(storeDesign(b));
  async function exportGame(){
    const m=current.current;if(!m)return;
    try{const turns:FlightRecord['turns']=[];
      for(let i=1;i<m.state.turn;i++){
        const [orders,replay]=await Promise.all([recordedOrders(m.key,i),history(m.key,i)]);
        if(!orders||!replay)throw Error('Turn '+i+' is missing from the flight recorder.');
        turns.push({orders,replay});
      }
      const {state,side,first,hidden,drafts}=m;
      const record:FlightRecord={version:2,config:m.config,mode:m.mode,turns,checkpoint:{state,side,first,hidden,drafts}};
      const blob=new Blob([JSON.stringify(record)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='rapid-disassembly-flight.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){note(String(e));}
  }
  async function importGame(file:File){
    try{if(file.size>128*1024*1024)throw Error('Record exceeds 128 MiB.');
      const x=unpackFlight(JSON.parse(await file.text()));
      const m:LocalMatch={version:1,key:matchKey(),config:x.config,mode:x.mode,...x.checkpoint,replay:x.turns.at(-1)?.replay??null};
      await installRecord(m,x.turns);home();remember(m);guide('');restore(m);
    }catch(e){note('Import failed. '+(e instanceof Error?e.message:String(e)));}
  }
  const s=online?room?.state:local?.state,side=online?room?.side:local?.side;
  const musicMission=page==='battle'&&s?s.id:cfg.id;
  useEffect(()=>selectMissionMusic(musicMission),[musicMission]);
  const seat=savedSeat();const activePage=page==='battle'||page==='connecting';
  const mixer=<><label class="check"><input type="checkbox" checked={audio} onChange={e=>{audioSettings(e.currentTarget.checked,music,effects);setAudio(e.currentTarget.checked);setSetting('sound',e.currentTarget.checked);}}/> Enable sound</label>
      <div class="field-pair"><label class="field">Music · {Math.round(music*100)}%<input aria-label="Music volume" type="range" min="0" max="1" step=".01" value={music} onInput={e=>{const n=+e.currentTarget.value;setMusic(n);setSetting('musicVolume',n);}}/></label><label class="field">Sound effects · {Math.round(effects*100)}%<input aria-label="Effects volume" type="range" min="0" max="1" step=".01" value={effects} onInput={e=>{const n=+e.currentTarget.value;setEffects(n);setSetting('effectsVolume',n);}}/></label></div>
<button disabled={!audio} onClick={()=>sound('shield',audio)}>Test shield sound</button></>;
  return <><header class="mast"><button class="brand" aria-label="Rapid Disassembly: Space Fleet Tactics operations" disabled={busy} onClick={home}><Badge/><span class="brand-title">Rapid Disassembly<small>Space Fleet Tactics</small></span></button>
    <nav aria-label="Main navigation"><button disabled={busy} class={page==='operations'?'current':''} onClick={home}>Operations</button><button disabled={busy} class={page==='yard'?'current':''} onClick={()=>{if(activePage)home();openYard(library[0]??standard());}}>Shipyard</button><button onClick={()=>guide('manual')}>Flight manual</button></nav>
    <div class="audio-tools"><button class="sound" aria-label={audio?'Sound on':'Sound off'} title={audio?'Sound on':'Sound off'} aria-pressed={audio} onClick={()=>{audioSettings(!audio,music,effects);setAudio(!audio);setSetting('sound',!audio);sound('commit',!audio);}}><span aria-hidden="true">◖))</span><span class="sound-label"> Sound {audio?'on':'off'}</span></button><button class="audio-mix" aria-label="Audio mixer" title="Audio mixer" onClick={()=>guide('mixer')}>☷</button>
      {document.fullscreenEnabled&&<button class="fullscreen-toggle" aria-label={fullscreenLabel} title={fullscreenLabel} onClick={toggleFullscreen}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d={fullscreen?'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5':'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'}/></svg>
        <span>{fullscreen?'Exit full screen':'Full screen'}</span>
      </button>}</div></header>
    {fullscreenError&&<p class="notice" role="alert">{fullscreenError} <button onClick={()=>setFullscreenError('')}>Dismiss</button></p>}
    {error&&page!=='battle'&&<p class="notice" role="alert">{error}</p>}
    {page==='operations'&&<Operations cfg={cfg} change={config} library={library} launch={mode=>begin(mode)} records={()=>{void listMatches().then(items=>{setSavedGames(items);guide('records');}).catch(storageError);}} join={(code,fleet)=>connect({type:'join',room:code,fleet})}
      resume={local&&ready?()=>restore(local):null} initialInvite={initialInvite.current} onlineResume={seat?()=>connect({type:'resume',room:seat.room,token:seat.token}):null}/>}
    {page==='yard'&&<Yard initial={yard} refitSize={refit?.size??onlineRefit?.size} testRefit={onlineRefit?b=>{
      saveDesign(b);const {room,token,ship}=onlineRefit;editOnlineRefit(null);connect({type:'resume',room,token});
      const link=connection.current!;const previous=link.onView;link.onView=view=>{previous(view);if(view.room===room&&view.state.result){link.onView=previous;link.send({type:'rematch',room,ready:true,refits:{[ship]:b}});}};
    }:refit?b=>{
      const c=clone(refit.config),squad=createGame(c).ships.filter(h=>h.original===refit.side);
      c.fleets[refit.side]=squad.map((h,i)=>i===refit.slot?clone(b):h.fit);
      saveDesign(b);setRefit(null);begin(refit.mode,c);
    }:undefined} save={saveDesign} library={library} back={home} reduced={reduced}/>}
    {page==='connecting'&&<main class="center-panel"><small class="eyebrow">Multiplayer</small><h1>Opening command link</h1><p role="status">{error||'Connecting to the match server…'}</p><button onClick={home}>Return to operations</button></main>}
    {page==='battle'&&s&&side!==undefined&&(!online&&local?.hidden?<main class="center-panel"><Badge/><small class="eyebrow">Private handoff</small><h1>Commander {side?'two':'one'}</h1><p>Pass the controls to the {side?'Sable':'Kestrel'} commander.</p><button class="primary" onClick={()=>{write({...local,hidden:false});if(side===1&&local.replay)play(true);}}>Take command ↗</button></main>:
      <Battle key={online?room!.room:local!.key} state={s} side={side} orders={orders} update={update} replaceOrders={replaceOrders} commit={commit} busy={busy} replay={historic??(online?room?.replay:local?.replay)??null}
        resumeDraft={!!local?.drafts} previousDuel={online?undefined:local?.previousDuel} guided={!online&&local?.mode==='solo'&&local.config.exercise==='shield'} soloDuel={!online&&local?.mode==='solo'&&s.id==='duel'} training={!online&&local?.config.exercise==='coast'} playing={playing} enterReplay={()=>{setHistoric(null);play(true);}} exitReplay={()=>{play(false);setHistoric(null);}} soundOn={audio} reduced={reduced}
        room={online?room??undefined:undefined} send={msg=>connection.current?.send(msg)} leave={()=>{if(!busy)home();}} rematch={()=>{
          if(online&&room){connection.current?.send({type:'rematch',room:room.room,ready:!room.rematch?.[room.side]});return;}
          if(!local)return;
          const flagship=local.state.ships.find(h=>h.original===0);
          const previous=local.mode==='solo'&&s.id==='duel'&&flagship
            ? {hull:Math.ceil(100*flagship.hp/flagship.maxHp),warp:flagship.warp}:undefined;
          begin(local.mode,local.config,previous);
        }}
        surrender={()=>{if(online){connection.current?.send({type:'concede'});return;}if(local){
          const state=clone(local.state);state.result={winner:local.side===0?1:0,reason:'Commander conceded.',score:scores(state)};write({...local,state,first:null,drafts:null,hidden:false});play(false);
        }}}
        refit={h=>{home();if(online&&room&&seat){editOnlineRefit({room:room.room,token:seat.token,ship:h.id,size:h.fit.size});}else if(local){
          const squad=createGame(local.config).ships.filter(x=>x.original===h.original),slot=squad.findIndex(x=>x.id===h.id);
          if(slot>=0)setRefit({config:local.config,mode:local.mode,side:h.original,slot,size:h.fit.size});
        }openYard(h.fit);}} error={error} loadTurn={loadTurn} past={openTurn}/>)}
    {manual==='mixer'&&<Sheet title="Audio mixer" close={()=>guide('')}>{mixer}</Sheet>}
    {manual==='records'&&<Sheet title="Saved engagements" close={()=>guide('')}>{!savedGames.length&&<p>Launch a local mission to start a flight record.</p>}{savedGames.map(m=><button class="record-entry" onClick={()=>{void activateMatch(m.key).then(match=>{remember(match);guide('');restore(match);}).catch(storageError);}}><strong>{scenarios.find(s=>s.id===m.mission)?.name}</strong><small>{m.mode==='solo'?'Solo':'Pass & play'} · {m.complete?'Completed':'Turn '+m.turn}{m.updated?' · '+new Date(m.updated).toLocaleString():''}</small></button>)}</Sheet>}
    {manual==='manual'&&<Sheet title="Flight manual" close={()=>guide('')}><div class="manual"><h3>Your first firing pass</h3><button disabled={busy} onClick={()=>{home();guide('');begin('solo',{...defaults(),exercise:'shield'});}}>Practice shield facing ↗</button><p>Select Deepspace Encounter and launch. In Flight, face the contact and set a burn duration. In Power, divide the reactor output. In Weapons, choose a bank and a firing second. Commit when every ship has orders.</p><button disabled={busy} onClick={()=>{home();guide('');begin('solo',{...defaults('duel'),seed:1982,skill:'cadet',exercise:'coast'});}}>Practice a coast-and-turn ↗</button>
      <h3>Talk to the bridge</h3><p>Press Speak orders, give a command, then pause or end the transmission. Try “face Vesper and burn for four seconds”, “make that six seconds”, or “damage report”. The bridge reads the draft back. Say “undo that” to reverse the last change. Say “commit orders” and then “confirm commit” to resolve the turn.</p>
      <h3>Read the plot</h3><p>Cyan circles mark your fleet. Amber diamonds identify the opposition. The dotted line projects your coast, the cyan track previews your orders, and amber projects the selected contact under gravity with engines off. Each turn lasts 16 seconds. Use Set X/Y course or say “set course to 112 by 23” to point the bow toward X 112 m, Y 23 m from the sector origin. Positive X is right and positive Y is up on the tactical plot. A course sets the heading for this turn. Add a burn to change velocity. Changing heading slews the bow. Engines change velocity and spend propellant. Retrograde points opposite your velocity relative to the selected contact.</p>
      <h3>Weapons and defenses</h3><p>Eight 45° sectors rotate with the hull. Phaser and photon banks can charge in one turn. Disruptors need two and plasma needs three. All-bank fire charges mounts in slot order. Select one mount to prioritize it. At least 4 weapons power enables an auxiliary launch or boarding. At least 4 shield power energizes defensive belts. Heavy seekers occupy two rack slots. Draining four shield units grants one reactor unit, or two shield units can send one charge to another facing. Destroyed battery capacity stays damaged. Boarding requires a weakened facing, transporters, marines and a range below 2.4 km.</p>
      <h3>Kinetic weapons and missiles</h3><p>Fit these in Shipyard → Mounts. A railgun fires a direct kinetic shot on the ordered second. A missile launcher sends a guided round that can pursue a contact into the next turn. Both recharge in one turn with enough weapons power. The buster takes three turns to charge. Its guided iron sphere lines up for four seconds, then crosses the remaining distance at relativistic speed and deals damage on contact. A powered defensive belt can intercept a missile or buster. Try “fire the railgun at second six” or “launch a buster at Vesper”.</p>
      <h3>Win the mission</h3><p>Surviving hull value, cargo, captured vessels and troop objectives determine the score. Warp withdrawal opens on turn 11. A nearby powered tractor escort can recover a ship with a crippled drive. Review the event log, then refit and try the same encounter seed.</p>
      <h3>Private matches</h3><p>Create an online match in Configure or join by code. Both orders stay sealed until the turn resolves. Your original tab can reconnect to its seat. A commander who has committed can claim the result after ten minutes without opposing orders.</p>
      <div class="field-pair"><label class="field">Graphics backend<select value={renderer} onChange={e=>{setRenderer(e.currentTarget.value);setSetting('renderer',e.currentTarget.value);}}><option value="webgl">WebGL 2</option><option value="webgpu">Prefer WebGPU</option></select></label><label class="field">Render quality<select value={quality} onChange={e=>{setQuality(e.currentTarget.value);setSetting('quality',e.currentTarget.value);}}><option value="standard">Standard resolution</option><option value="high">High pixel density</option></select></label></div>
      <h3>Bridge audio</h3>{mixer}
      <label class="check"><input type="checkbox" checked={reduced} onChange={e=>{reduce(e.currentTarget.checked);setSetting('reduced',e.currentTarget.checked);}}/> Reduce camera motion and flashes</label>
      <div class="inline wrap"><button disabled={!local||!!local.first||busy||online} onClick={exportGame}>Export local flight record</button><label class="file-button">Import local game<input disabled={busy} type="file" accept="application/json,.json" onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void importGame(file);}}/></label></div>
      {error&&<p role="status">{error}</p>}</div></Sheet>}
  </>;
}
render(<App/>,document.getElementById('app')!);
