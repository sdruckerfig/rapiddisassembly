import type {RecordedTurn} from '../game/archive.ts';
import type {PracticeStart} from '../game/practice.ts';
import type {Config,Orders,Replay,State} from '../game/state.ts';
import type {Side} from '../game/catalog.ts';
import type {CaptainSettings,LoggedHail,SealedTurn} from '../game/captain.ts';
import type {Request,Response,RoomView,Seat} from '../net/protocol.ts';
type MatchSummary={key:string;mission:Config['id'];mode:'local'|'solo';turn:number;complete:boolean;updated:number};
function catalogMatch(store:IDBObjectStore,m:LocalMatch){
  
  const summary:MatchSummary={key:m.key,mission:m.config.id,mode:m.mode,turn:m.state.turn,complete:!!m.state.result,updated:Date.now()};
  store.put(summary,'summary/'+m.key);
}
export async function listMatches():Promise<MatchSummary[]>{
  const db=await database();
  return new Promise((yes,no)=>{const store=db.transaction('active').objectStore('active');
    const q=store.getAll(IDBKeyRange.bound('summary/','summary/\uffff'));
    const last=store.get('last');
    last.onsuccess=()=>{const items=q.result as MatchSummary[],m=last.result as LocalMatch|undefined;
      if(m&&!items.some(x=>x.key===m.key))items.push({key:m.key,mission:m.config.id,mode:m.mode,turn:m.state.turn,complete:!!m.state.result,updated:0});
      yes(items.sort((a,b)=>b.updated-a.updated));};last.onerror=()=>no(last.error);q.onerror=()=>no(q.error);
  });
}
export async function activateMatch(key:string):Promise<LocalMatch>{
  const db=await database();return new Promise((yes,no)=>{
    const tx=db.transaction('active','readwrite'),store=tx.objectStore('active'),q=store.get('match/'+key),last=store.get('last');
    let chosen:LocalMatch;
    last.onsuccess=()=>{const old=last.result as LocalMatch|undefined;
      chosen=old?.key===key?old:q.result;if(!chosen){tx.abort();return;}
      if(old&&old.key!==key){store.put(old,'match/'+old.key);catalogMatch(store,old);}
      for(const ship of chosen.state.ships)ship.warp??=ship.fit.units.warp;
      chosen.revision=(chosen.revision??0)+1;store.put(chosen,'last');catalogMatch(store,chosen);};
    tx.oncomplete=()=>yes(chosen);tx.onabort=()=>no(tx.error??Error('Match unavailable.'));
  });
}
export interface DuelBenchmark {hull:number;warp:number}
export interface LocalMatch {version:1;previousDuel?:DuelBenchmark;revision?:number;key:string;mode:'solo'|'local';config:Config;state:State;side:Side;hidden:boolean;first:Orders|null;replay:Replay|null;drafts:Orders|null;captain?:CaptainSettings;pending?:SealedTurn;lastHail?:LoggedHail}
let dbPromise:Promise<IDBDatabase>|undefined;
function database(){return dbPromise??=new Promise((yes,no)=>{const q=indexedDB.open('cosmic-fleet',1);
  q.onupgradeneeded=()=>{q.result.createObjectStore('active');q.result.createObjectStore('turns');};
  q.onerror=()=>no(q.error);q.onsuccess=()=>yes(q.result);});}
export async function loadMatch():Promise<LocalMatch|null>{
  const db=await database();return new Promise((yes,no)=>{const q=db.transaction('active').objectStore('active').get('last');q.onsuccess=()=>{const m=q.result as LocalMatch|undefined;if(m)for(const h of m.state.ships)h.warp??=h.fit.units.warp;yes(m??null);};q.onerror=()=>no(q.error);});
}
export class StaleMatch extends Error {}
export async function saveMatch(match:LocalMatch,turn?:{orders:[Orders,Orders];replay:Replay},newMatch=false){
  const db=await database();
  return new Promise<void>((yes,no)=>{
    const tx=db.transaction(['active','turns'],'readwrite'),active=tx.objectStore('active');
    let stale=false;
    const q=active.get('last');
    q.onsuccess=()=>{
      const old=q.result as LocalMatch|undefined;
      if(!newMatch&&old&&(old.key!==match.key||(old.revision??0)+1!==match.revision)){
        stale=true;tx.abort();return;
      }
      if(newMatch&&old&&old.key!==match.key){active.put(old,'match/'+old.key);catalogMatch(active,old);}
      active.put(match,'last');catalogMatch(active,match);
      if(turn)tx.objectStore('turns').add(turn,match.key+'-'+turn.replay.turn);
    };
    tx.oncomplete=()=>yes();
    tx.onabort=()=>no(stale?new StaleMatch():tx.error);
  });
}
export async function recordedTurn(key:string,turn:number):Promise<RecordedTurn|undefined>{
  const db=await database();return new Promise((yes,no)=>{const q=db.transaction('turns').objectStore('turns').get(key+'-'+turn);q.onsuccess=()=>yes(q.result);q.onerror=()=>no(q.error);});
}
export async function history(key:string,turn:number){return (await recordedTurn(key,turn))?.replay;}
export function readSetting<T>(k:string,def:T):T{try{return JSON.parse(localStorage.getItem('cosmic.'+k)??'null')??def;}catch{return def;}}
export function setSetting<T>(k:string,v:T){try{localStorage.setItem('cosmic.'+k,JSON.stringify(v));}catch{/* A full browser store still permits a session in memory. */}}
export class Link{
  socket?:WebSocket;seat?:Seat;timer?:ReturnType<typeof setTimeout>;stopped=false;attempts=0;
  onView:(view:RoomView)=>void;onStatus:(message:string)=>void;initial:Request;
  constructor(initial:Request,onView:(view:RoomView)=>void,onStatus:(m:string)=>void){this.initial=initial;this.onView=onView;this.onStatus=onStatus;this.connect();}
  connect(){
    if(this.stopped)return;
    const url=new URL('/socket',location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';
    const ws=this.socket=new WebSocket(url);
    ws.onopen=()=>{if(this.stopped)return;this.attempts=0;this.onStatus('');this.send(this.seat?{type:'resume',room:this.seat.room,token:this.seat.token}:this.initial);};
    ws.onmessage=e=>{if(this.stopped)return;const msg:Response=JSON.parse(e.data);
      if(msg.type==='seat'){this.seat=msg.seat;try{sessionStorage.setItem('cosmic.seat',JSON.stringify(this.seat));}catch{}}
      if(msg.type==='view'){this.onView(msg.view);this.onStatus('');}
      if(msg.type==='error')this.onStatus(msg.message);
    };
    ws.onclose=e=>{if(this.stopped)return;
      if(e.code===4001){this.onStatus('This seat is active in another tab.');return;}
      this.onStatus('Connection interrupted. Reconnecting…');
      this.timer=setTimeout(()=>this.connect(),Math.min(10000,750*2**Math.min(4,this.attempts++)));
    };
    ws.onerror=()=>this.onStatus('Could not reach the match server.');
  }
  readTurn(turn:number):Promise<Replay>{
    return this.recorderRequest({type:'past',turn},msg=>msg.type==='past'&&msg.replay.turn===turn?msg.replay:undefined);
  }
  practiceTurn(turn:number):Promise<PracticeStart>{
    return this.recorderRequest({type:'practice',turn},msg=>msg.type==='practice'&&msg.start.state.turn===turn?msg.start:undefined);
  }
  simulatePractice(turn:number,orders:Orders):Promise<Replay>{
    return this.recorderRequest({type:'simulatePractice',turn,orders},msg=>msg.type==='practiceResult'&&msg.replay.turn===turn?msg.replay:undefined);
  }
  private recorderRequest<T>(request:Request,pick:(msg:Response)=>T|undefined):Promise<T>{
    const ws=this.socket,room=this.seat?.room;
    if(!ws||ws.readyState!==WebSocket.OPEN||!room)return Promise.reject(Error('Reconnect to load the flight recorder.'));
    return new Promise((resolve,reject)=>{
      const cleanup=()=>{clearTimeout(timer);ws.removeEventListener('message',receive);ws.removeEventListener('close',closed);};
      const fail=(message:string)=>{cleanup();reject(Error(message));};
      const closed=()=>fail('The flight recorder connection closed.');
      const receive=(e:MessageEvent)=>{
        const msg:Response=JSON.parse(e.data);
        if(this.seat?.room!==room){closed();return;}
        if(msg.type==='error'){fail(msg.message);return;}
        const result=pick(msg);if(result!==undefined){cleanup();resolve(result);}
      };
      const timer=setTimeout(()=>fail('The flight recorder timed out.'),10000);
      ws.addEventListener('message',receive);ws.addEventListener('close',closed);
      this.send(request);
    });
  }
  send(msg:Request){if(this.socket?.readyState===WebSocket.OPEN)this.socket.send(JSON.stringify(this.seat?{...msg,scope:this.seat.room}:msg));else this.onStatus('Reconnecting. Submit again after the room is restored.');}
  close(){this.stopped=true;clearTimeout(this.timer);this.socket?.close();}
}
export function savedSeat():Seat|null{try{return JSON.parse(sessionStorage.getItem('cosmic.seat')??'null');}catch{return null;}}
export {cue as sound} from './audio.ts';
export async function recordedOrders(key:string,turn:number){return (await recordedTurn(key,turn))?.orders;}
export async function installRecord(match:LocalMatch,turns:{orders:[Orders,Orders];replay:Replay}[]){
  const db=await database();return new Promise<void>((yes,no)=>{const tx=db.transaction(['active','turns'],'readwrite');const active=tx.objectStore('active'),q=active.get('last');
    q.onsuccess=()=>{if(q.result&&q.result.key!==match.key){active.put(q.result,'match/'+q.result.key);catalogMatch(active,q.result);}active.put(match,'last');catalogMatch(active,match);};
    for(const entry of turns)tx.objectStore('turns').put(entry,match.key+'-'+entry.replay.turn);
    tx.oncomplete=()=>yes();tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error);});
}

export function roomDraft(key:string,orders?:Orders):Orders|null{
  try{if(orders)sessionStorage.setItem('gravitaph.draft',JSON.stringify({key,orders}));const x=JSON.parse(sessionStorage.getItem('gravitaph.draft')??'null');return x?.key===key?x.orders:null;}catch{return null;}
}
