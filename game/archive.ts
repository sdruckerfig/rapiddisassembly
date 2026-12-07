import {scenarios,validBlueprint} from './catalog.ts';
import {resolve} from './combat.ts';
import {stateHash} from './record.ts';
import {contactKinds,createGame,currentReplayRules,scores,validOrders} from './state.ts';
import type {Config,Orders,Replay,State} from './state.ts';
import {validCaptainTurn,validSealedTurn,validSettings} from './captain.ts';
import type {CaptainSettings,SealedTurn} from './captain.ts';

export type RecordedTurn={orders:[Orders,Orders];replay:Replay};
export type Checkpoint={state:State;drafts:Orders|null;side:0|1;first:Orders|null;hidden:boolean;pending?:SealedTurn};
type Mode='solo'|'local';
export interface FlightRecord {version:2;config:Config;mode:Mode;turns:RecordedTurn[];checkpoint:Checkpoint;captain?:CaptainSettings}
function validConfig(c:Config){
  return c&&scenarios.some(m=>m.id===c.id)&&Number.isSafeInteger(c.seed)&&Number.isInteger(c.count)&&c.count>=1&&c.count<=4
    &&(c.wing===undefined||Number.isInteger(c.wing)&&c.wing>=1&&c.wing<=4)&&['cadet','captain','admiral'].includes(c.skill)
    &&Array.isArray(c.fleets)&&c.fleets.length===2&&c.fleets.every(a=>Array.isArray(a)&&a.length<=4&&a.every(validBlueprint));
}
function validReplay(r:Replay,state:State,turn:number){
  const ids=state.ships.map(h=>h.id),numeric=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
  return r&&r.turn===turn&&r.checksum===stateHash(state)&&Array.isArray(r.frames)&&r.frames.length===65&&r.frames.every((f,i)=>
    f&&f.t===i*.25&&Array.isArray(f.ships)&&f.ships.length===ids.length&&f.ships.every((h,j)=>h&&h.id===ids[j]&&
      [h.x,h.y,h.a,h.hp].every(numeric)&&[h.vx,h.vy,h.fuel].every(n=>n===undefined||numeric(n))&&
      (!h.systems||Array.isArray(h.systems.charges)&&h.systems.charges.every(numeric)&&[h.systems.shields,h.systems.limits].every(a=>Array.isArray(a)&&a.length===8&&a.every(numeric))&&[h.systems.drive,h.systems.reactor,h.systems.warp].every(numeric))&&
      [0,1].includes(h.side)&&['active','wreck','away'].includes(h.status))&&Array.isArray(f.contacts)&&
      f.contacts.every(c=>c&&typeof c.id==='string'&&contactKinds.includes(c.kind)&&[c.x,c.y].every(numeric)))&&
    Array.isArray(r.events)&&r.events.every(e=>e&&numeric(e.t)&&e.t>=0&&e.t<=16&&typeof e.text==='string'&&(!e.impactFrom||[e.impactFrom.x,e.impactFrom.y].every(numeric))&&ids.includes(e.from)&&ids.includes(e.to)&&
      ['hit','miss','launch','intercept','capture','withdraw','system','destroy','board'].includes(e.kind));
}
export function unpackFlight(value:unknown):FlightRecord{
  const x=value as FlightRecord|undefined,version=Number(x?.version);
  if(!x||![1,2].includes(version)||!validConfig(x.config)||!['solo','local'].includes(x.mode)||!Array.isArray(x.turns)||x.turns.length>1000)throw Error('Unrecognized flight record.');
  const soloCaptain=x.mode==='solo'&&!x.config.exercise;
  if(x.captain!==undefined&&(!soloCaptain||!validSettings(x.captain)))throw Error('Invalid opponent settings.');
  let state=createGame(x.config);
  const turns:RecordedTurn[]=[];
  for(const entry of x.turns){
    const pair=version===1?entry as unknown as [Orders,Orders]:entry?.orders;
    if(!Array.isArray(pair)||pair.length!==2)throw Error('Invalid recorded orders.');
    const rules=version===1?1:entry.replay?.rules??1;
    if(!Number.isInteger(rules)||rules<1||rules>currentReplayRules)throw Error('This record needs a newer version of Rapid Disassembly: Space Fleet Tactics.');
    const out=resolve(state,pair[0],pair[1],rules);
    if(version===2&&!validReplay(entry.replay,out.state,state.turn))throw Error('Invalid replay for turn '+state.turn+'.');
    if(version===2&&entry.replay.captain!==undefined&&(!soloCaptain||!validCaptainTurn(entry.replay.captain,state)))throw Error('Invalid captain recording for turn '+state.turn+'.');
    state=out.state;turns.push({orders:pair,replay:version===1?out.replay:entry.replay});
  }
  let checkpoint:Checkpoint={state,side:0,first:null,hidden:false,drafts:null};
  if(version===2){
    const c=x.checkpoint;
    const end=c?.state?.result;
    if(!state.result&&end?.reason==='Commander conceded.'&&(end.winner===0||end.winner===1)){
      let score=scores(state);
      // A concession has no replay of its own. Older clients stored whole points here.
      if((turns.at(-1)?.replay.rules??1)<3){
        const legacy=scores(state,2);
        if(end.score?.[0]===legacy[0]&&end.score?.[1]===legacy[1])score=legacy;
      }
      state.result={reason:end.reason,winner:end.winner,score};
    }
    if(!c||!c.state||stateHash(c.state)!==stateHash(state)||![0,1].includes(c.side)||typeof c.hidden!=='boolean'
      ||(c.side===1?(x.mode!=='local'||!validOrders(state,0,c.first)):c.first!==null)
      ||(c.drafts!==null&&!validOrders(state,c.side,c.drafts)))throw Error('The saved command checkpoint is inconsistent.');
    const p=c.pending;
    if(p!==undefined&&(!soloCaptain||c.hidden||!validSealedTurn(p,state)))throw Error('Invalid sealed captain orders.');
    checkpoint={state,side:c.side,first:c.first,drafts:c.drafts,hidden:c.hidden,...(p?{pending:p}:{})};
  }
  return {version:2,config:x.config,mode:x.mode,turns,checkpoint,...(x.captain?{captain:x.captain}:{})};
}
