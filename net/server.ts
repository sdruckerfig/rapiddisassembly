import {openPractice} from '../game/practice.ts';
import type {PracticeSource} from '../game/practice.ts';
import {voiceRequest} from './voice.ts';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {createReadStream,existsSync,mkdirSync,statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocket,WebSocketServer} from 'ws';
import {clone,enemy,scenarios,validBlueprint} from '../game/catalog.ts';
import type {Blueprint,Side} from '../game/catalog.ts';
import {createGame,scores,validOrders} from '../game/state.ts';
import type {Config,Orders,Replay,State} from '../game/state.ts';
import {resolve} from '../game/combat.ts';
import type {ChatLine,Request,Response,RoomView} from './protocol.ts';
const root=fileURLToPath(new URL('../',import.meta.url)),assets=path.resolve(root,'dist');
const dbdir=process.env.MATCH_DIR??path.join(root,'.data');mkdirSync(dbdir,{recursive:true});
const db=new DatabaseSync(path.join(dbdir,'matches.sqlite'));
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS matches (code TEXT PRIMARY KEY, body TEXT NOT NULL);');
db.exec('CREATE TABLE IF NOT EXISTS turns (code TEXT NOT NULL, turn INTEGER NOT NULL, orders TEXT NOT NULL, replay TEXT NOT NULL, PRIMARY KEY(code,turn))');
const record=db.prepare('INSERT INTO turns VALUES (?,?,?,?)'), prior=db.prepare('SELECT replay, orders FROM turns WHERE code=? AND turn=?');
const get=db.prepare('SELECT body FROM matches WHERE code=?'),put=db.prepare('INSERT OR REPLACE INTO matches VALUES (?,?)');
interface Room {rematchFits?:[Record<string,Blueprint>|null,Record<string,Blueprint>|null];successor?:string;code:string;config:Config;tokens:[string,string|null];state:State;replay:Replay|null;orders:[Orders|null,Orders|null];deadline:number|null;chat:ChatLine[]}
const seats=new Map<WebSocket,{room:string;side:Side}>();
function read(code:string):Room|null{const row=get.get(code);if(!row)return null;const room:Room=JSON.parse(String(row.body));
  for(const h of room.state.ships)h.warp??=h.fit.units.warp;
  return room;}
function save(r:Room){put.run(r.code,JSON.stringify(r));}
const send=(ws:WebSocket,msg:Response)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(msg));};
function publicState(r:Room,side:Side){
  const s=clone(r.state);
  // Opposing blueprints and reserves are private. Expose identification, damage and motions used by the tactical renderer.
  for(const h of s.ships)if(h.side!==side){
    h.fit.units={...h.fit.units};for(const k of Object.keys(h.fit.units) as (keyof typeof h.fit.units)[])h.fit.units[k]=0;
    delete h.fit.heavySeekers;delete h.batteryLimit;delete h.heavy;h.warp=0;h.fit.mounts=[];h.fit.shields=Array(8).fill(0);h.shield=Array(8).fill(0);h.charges=[];h.fuel=0;h.marines=0;h.boarders=0;h.ammo=0;h.fighters=0;
  }
  s.rng=0;return s;
}
function seatReplay(record:Replay|null,side:Side){
  if(!record)return null;
  return {...record,frames:record.frames.map(f=>({...f,ships:f.ships.map(h=>h.side===side?h:{...h,fuel:0,systems:undefined})}))};
}
function broadcast(r:Room){
  const online:[boolean,boolean]=[false,false];for(const a of seats.values())if(a.room===r.code)online[a.side]=true;
  for(const [ws,a] of seats){if(a.room!==r.code)continue;
    const view:RoomView={rematch:[!!r.rematchFits?.[0],!!r.rematchFits?.[1]],room:r.code,side:a.side,state:publicState(r,a.side),replay:seatReplay(r.replay,a.side),occupied:!!r.tokens[1],online,locked:[!!r.orders[0],!!r.orders[1]],deadline:r.deadline,chat:r.chat};
    send(ws,{type:'view',view});}
}
function attach(ws:WebSocket,r:Room,side:Side){
  for(const [old,seat] of seats)if(old!==ws&&seat.room===r.code&&seat.side===side){seats.delete(old);old.close(4001,'Seat resumed in another tab');}
  seats.set(ws,{room:r.code,side});send(ws,{type:'seat',seat:{room:r.code,token:r.tokens[side]!,side}});broadcast(r);
}
function fleet(value:unknown):value is Blueprint[]{return Array.isArray(value)&&value.length<=4&&value.every(validBlueprint);}
function config(value:Config){
  if(!value||!scenarios.some(s=>s.id===value.id&&s.id!=='surprise')||!Number.isSafeInteger(value.seed)||!Number.isInteger(value.count)||value.count<1||value.count>4||!Array.isArray(value.fleets)||!fleet(value.fleets[0]))throw Error('Invalid mission or fleet.');
  return {...value,exercise:undefined,skill:'captain' as const,fleets:[value.fleets[0],[]] as [Blueprint[],Blueprint[]]};
}
const practiceCache=new WeakMap<WebSocket,{room:string;turn:number;source:Promise<PracticeSource>}>();
async function message(ws:WebSocket,m:Request){
  const seat=seats.get(ws);
  if(!m||typeof m!=='object')throw Error('Invalid message.');
  if(m.type==='create'&&!seat){
    const c=config(m.config);let code='';do{code=randomBytes(4).toString('hex').toUpperCase();}while(read(code));
    const r:Room={code,config:c,tokens:[randomUUID(),null],state:createGame(c),orders:[null,null],replay:null,deadline:null,chat:[]};
    save(r);attach(ws,r,0);return;
  }
  if((m.type==='join'||m.type==='resume')&&!seat){
    if(typeof m.room!=='string'||!/^[A-F0-9]{8}$/i.test(m.room))throw Error('Enter the eight-character room code.');
    const r=read(m.room.toUpperCase());if(!r)throw Error('Room not found.');
    if(m.type==='resume'){
      const token=Buffer.from(typeof m.token==='string'?m.token:'');
      const side=r.tokens.findIndex(k=>k&&Buffer.byteLength(k)===token.length&&timingSafeEqual(Buffer.from(k),token));
      if(side<0)throw Error('This seat could not be restored.');
      let latest=r;while(latest.successor){const next=read(latest.successor);if(!next)break;latest=next;}
      attach(ws,latest,side as Side);return;
    }
    if(r.tokens[1])throw Error('Both seats are occupied. Resume with the original browser.');
    if(!fleet(m.fleet))throw Error('Invalid guest fleet.');
    r.tokens[1]=randomUUID();r.config.fleets[1]=m.fleet;r.state=createGame(r.config);save(r);attach(ws,r,1);return;
  }
  if(!seat)throw Error('Join a match first.');
  const r=read(seat.room)!;const side=seat.side;
  if('scope' in m&&m.scope!==r.code){broadcast(r);return;}
  if(m.type==='rematch'){
    if(m.room!==r.code){broadcast(r);return;}
    if(!r.state.result||!r.tokens[1]||typeof m.ready!=='boolean')throw Error('Complete the current match first.');
    r.rematchFits??=[null,null];const fits=m.refits??{},original=createGame(r.config).ships;
    if(typeof fits!=='object'||Array.isArray(fits)||Object.keys(fits).length>4)throw Error('Invalid refit.');
    for(const [id,fit] of Object.entries(fits)){
      const h=original.find(x=>x.id===id&&x.original===side);
      if(!h||h.station||r.config.id==='commerce'&&side===1||!validBlueprint(fit)||h.fit.size!==fit.size)throw Error('This refit does not fit the mission slot.');
    }
    r.rematchFits[side]=m.ready?fits:null;
    if(!r.rematchFits[0]||!r.rematchFits[1]){save(r);broadcast(r);return;}
    const config=clone(r.config);
    for(const team of [0,1] as const){
      const own=original.filter(h=>h.original===team),changes=r.rematchFits[team]!;
      if(Object.keys(changes).length)config.fleets[team]=own.map(h=>changes[h.id]??h.fit);
    }
    let code:string;do{code=randomBytes(4).toString('hex').toUpperCase();}while(read(code));
    const next:Room={code,config,tokens:[...r.tokens],state:createGame(config),replay:null,orders:[null,null],deadline:null,chat:[]};
    r.successor=code;db.exec('BEGIN IMMEDIATE');
    try{save(next);save(r);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
    for(const [socket,a] of [...seats])if(a.room===r.code)attach(socket,next,a.side);
    return;
  }
  if(m.type==='practice'||m.type==='simulatePractice'){
    if(!r.state.result||!Number.isInteger(m.turn)||m.turn<1||m.turn>=r.state.turn)throw Error('Practice requires a completed engagement and a recorded turn.');
    let cached=practiceCache.get(ws);
    if(!cached||cached.room!==r.code||cached.turn!==m.turn){
      const source=openPractice(r.config,m.turn,side,n=>{
        const row=prior.get(r.code,n);
        return row?{orders:JSON.parse(String(row.orders)),replay:JSON.parse(String(row.replay))}:undefined;
      });
      cached={room:r.code,turn:m.turn,source};practiceCache.set(ws,cached);
    }
    const session=await cached.source;
    if(seats.get(ws)!==seat)return;
    if(m.type==='practice'){
      send(ws,{type:'practice',start:{state:publicState({...r,state:session.state},side),orders:session.orders,original:seatReplay(session.original,side)!}});
    }else{
      if(!validOrders(session.state,side,m.orders))throw Error('Check the practice orders and reactor allocation.');
      const replay=await session.simulate(m.orders);
      send(ws,{type:'practiceResult',replay:seatReplay(replay,side)!});
    }
    return;
  }
  if(m.type==='past'){
    if(!Number.isInteger(m.turn)||m.turn<=0||m.turn>=r.state.turn)throw Error('Turn is unavailable.');
    const row=prior.get(r.code,m.turn);if(!row)throw Error('Replay was not recorded.');send(ws,{type:'past',replay:seatReplay(JSON.parse(String(row.replay)),side)!});return;
  }
  if(m.type==='chat'){
    if(typeof m.body!=='string'||!m.body.trim())throw Error('Enter a message.');
    r.chat.push({side,body:m.body.trim().slice(0,320),at:Date.now()});r.chat=r.chat.slice(-50);
  }else if(m.type==='commit'){
    if(!r.tokens[1])throw Error('Waiting for the opposing commander.');
    if(m.turn<r.state.turn||r.orders[side]){broadcast(r);return;}
    if(r.state.result||m.turn!==r.state.turn||!validOrders(r.state,side,m.orders))throw Error('Orders changed or exceed the available power.');
    r.orders[side]=m.orders;
    if(r.orders[0]&&r.orders[1]){
      const out=resolve(r.state,r.orders[0],r.orders[1]);const pair=JSON.stringify(r.orders);
      r.state=out.state;r.replay=out.replay;r.orders=[null,null];r.deadline=null;
      db.exec('BEGIN IMMEDIATE');
      try{record.run(r.code,out.replay.turn,pair,JSON.stringify(out.replay));save(r);db.exec('COMMIT');}
      catch(error){db.exec('ROLLBACK');throw error;}
      broadcast(r);return;
    }else r.deadline=Date.now()+10*60*1000;
  }else if(m.type==='concede'||m.type==='claim'){
    if(!r.tokens[1]||r.state.result)throw Error('Match is not in progress.');
    if(m.type==='claim'&&(!r.orders[side]||!r.deadline||Date.now()<r.deadline))throw Error('The ten-minute order window is still open.');
    r.state.result={winner:m.type==='claim'?side:enemy(side),score:scores(r.state),reason:m.type==='claim'?'Opponent exceeded the order window.':'Commander conceded.'};r.orders=[null,null];r.deadline=null;
  }else throw Error('Unknown action.');
  save(r);broadcast(r);
}
const types:Record<string,string>={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.wasm':'application/wasm','.ktx2':'image/ktx2','.glb':'model/gltf-binary','.webp':'image/webp','.ogg':'audio/ogg','.m4a':'audio/mp4'};
const http=createServer((req,res)=>{
  if(req.url?.startsWith('/voice/')){void voiceRequest(req,res,req.url).catch(()=>{if(!res.headersSent)res.writeHead(503);res.end();});return;}
  if(!['GET','HEAD'].includes(req.method??'')){res.writeHead(405).end();return;}
  let pathname:string;try{pathname=decodeURIComponent(new URL(req.url??'/','http://localhost').pathname);}catch{res.writeHead(400).end();return;}
  if(pathname==='/health'){res.writeHead(200,{'Content-Type':'application/json'}).end('{"status":"ready"}');return;}
  const info=/^\/room\/([a-f0-9]{8})$/i.exec(pathname);
  if(info){const r=read(info[1].toUpperCase());res.writeHead(r?200:404,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(r?{id:r.config.id,count:r.config.count,occupied:!!r.tokens[1]}:{error:'Room not found'}));return;}
  const file=path.resolve(assets,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(assets+path.sep)||!existsSync(file)||!statSync(file).isFile()){res.writeHead(404).end('Not found');return;}
  const encoding=(req.headers['accept-encoding']??'').split(',').flatMap(part=>{const [format,q]=part.trim().split(';');return q&&Number(q.trim().slice(2))===0?[]:[format];});
  const ext=encoding.includes('br')&&existsSync(file+'.br')?'.br':encoding.includes('gzip')&&existsSync(file+'.gz')?'.gz':'';
  const payload=file+ext,stat=statSync(payload),tag='"'+stat.size.toString(16)+'-'+Math.floor(stat.mtimeMs).toString(16)+'"';
  const cache=pathname.startsWith('/assets/')?'public,max-age=31536000,immutable':pathname==='/'?'no-cache':'public,max-age=300,must-revalidate';
  const mime=types[path.extname(file)]??'application/octet-stream';
  const headers={'Vary':'Accept-Encoding','ETag':tag,'Cache-Control':cache,'Content-Type':mime,'X-Content-Type-Options':'nosniff'};
  if(req.headers['if-none-match']===tag){res.writeHead(304,headers).end();return;}
  if(mime==='audio/mp4'){
    res.setHeader('Accept-Ranges','bytes');
    const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range??'');
    if(req.method==='GET'&&range&&(range[1]||range[2])&&(!req.headers['if-range']||req.headers['if-range']===tag)){
      const start=range[1]?Number(range[1]):Math.max(0,stat.size-Number(range[2]));
      const end=range[1]&&range[2]?Math.min(Number(range[2]),stat.size-1):stat.size-1;
      if(start>end){res.writeHead(416,{...headers,'Content-Range':'bytes */'+stat.size}).end();return;}
      res.writeHead(206,{...headers,'Content-Range':'bytes '+start+'-'+end+'/'+stat.size,'Content-Length':end-start+1});
      createReadStream(payload,{start,end}).on('error',()=>res.destroy()).pipe(res);return;
    }
  }
  res.writeHead(200,{...headers,...(ext?{'Content-Encoding':ext==='.br'?'br':'gzip'}:{}),'Content-Length':stat.size});
  if(req.method==='HEAD')res.end();else createReadStream(payload).on('error',()=>res.destroy()).pipe(res);
});
const sockets=new WebSocketServer({noServer:true,maxPayload:1024*1024,perMessageDeflate:false});
http.on('upgrade',(req,socket,head)=>{
  try{if(req.url!=='/socket'||req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host){socket.destroy();return;}}catch{socket.destroy();return;}
  sockets.handleUpgrade(req,socket,head,ws=>sockets.emit('connection',ws));
});
const alive=new Set<WebSocket>();
sockets.on('connection',ws=>{
  alive.add(ws);ws.on('pong',()=>alive.add(ws));
  let start=Date.now(),count=0;
  ws.on('message',raw=>{
    if(Date.now()-start>10000){start=Date.now();count=0;}if(++count>80){ws.close(1008,'Too many messages');return;}
    const fail=(e:unknown)=>send(ws,{type:'error',message:e instanceof Error?e.message:'Invalid request'});
    try{void message(ws,JSON.parse(raw.toString())).catch(fail);}catch(e){fail(e);}
  });
  ws.on('error',()=>ws.terminate());ws.on('close',()=>{alive.delete(ws);const a=seats.get(ws);seats.delete(ws);if(a){const r=read(a.room);if(r)broadcast(r);}});
});
const heartbeat=setInterval(()=>{for(const ws of sockets.clients){if(!alive.delete(ws)){ws.terminate();continue;}ws.ping();}},30000);
heartbeat.unref();
http.listen(Number(process.env.PORT??4173),process.env.HOST??'127.0.0.1',()=>{const a=http.address();console.log('Fleet command ready on '+(typeof a==='object'&&a?a.port:a));});
