import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import type {Request,Response} from '../net/protocol.ts';
import {standard} from '../game/catalog.ts';
import {defaults,defaultOrders} from '../game/state.ts';
async function server(dir:string,port=0){
  const child=spawn(process.execPath,['net/server.ts'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',MATCH_DIR:dir},stdio:['ignore','pipe','pipe']});
  const [line]=await once(child.stdout,'data');const match=String(line).match(/ready on (\d+)/);assert.ok(match,String(line));
  return {port:+match[1],child,async stop(){const exited=once(child,'exit');child.kill();await exited;}};
}
class Client{
  ws:WebSocket;queue:Response[]=[];wake:(()=>void)|undefined;
  constructor(port:number){this.ws=new WebSocket('ws://127.0.0.1:'+port+'/socket');this.ws.on('message',s=>{this.queue.push(JSON.parse(s.toString()));this.wake?.();});}
  send(m:Request){this.ws.send(JSON.stringify(m));}
  async take<T extends Response['type']>(type:T,where?:(msg:Extract<Response,{type:T}>)=>boolean):Promise<Extract<Response,{type:T}>>{
    const expires=Date.now()+3500;
    for(;;){const i=this.queue.findIndex(m=>m.type===type&&(!where||where(m as Extract<Response,{type:T}>)));
      if(i>=0)return this.queue.splice(i,1)[0] as Extract<Response,{type:T}>;
      if(Date.now()>expires)throw Error('Timed out waiting for '+type);
      await new Promise<void>(yes=>{const timeout=setTimeout(yes,100);this.wake=()=>{clearTimeout(timeout);yes();};});}
  }
  async ready(){if(this.ws.readyState!==WebSocket.OPEN)await once(this.ws,'open');return this;}
}
test('private WebSocket match survives restart with sealed orders, reconnects, duplicate commits, shared replay and score',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'cosmic-match-'));let host=await server(dir);const clients:Client[]=[];
  const newClient=async()=>{const c=new Client(host.port);clients.push(c);return c.ready();};
  try{
    const a=await newClient();a.send({type:'create',config:defaults()});const seat=(await a.take('seat')).seat;
    const b=await newClient();b.send({type:'join',room:seat.room,fleet:[]});const seatB=(await b.take('seat')).seat;
    const va=(await a.take('view',m=>m.view.occupied)).view,vb=(await b.take('view',m=>m.view.occupied)).view;
    assert.deepEqual(vb.state.ships[0].fit.mounts,[]);assert.ok(va.state.ships[0].fit.mounts.length);
    const left=defaultOrders(va.state,0);left.K1.heading=.754123;a.send({type:'commit',turn:1,orders:left});
    const pending=(await b.take('view',m=>m.view.locked[0])).view;assert.ok(!JSON.stringify(pending).includes('.754123'));assert.equal(pending.state.turn,1);
    b.send({type:'commit',turn:1,orders:{}});await b.take('error');
    a.ws.terminate();b.ws.terminate();await host.stop();host=await server(dir,host.port);
    const aa=await newClient(),bb=await newClient();aa.send({type:'resume',room:seat.room,token:seat.token});bb.send({type:'resume',room:seat.room,token:seatB.token});
    assert.deepEqual((await aa.take('view')).view.locked,[true,false]);await bb.take('view');
    aa.send({type:'claim'});await aa.take('error');bb.send({type:'commit',turn:1,orders:defaultOrders(vb.state,1)});
    const end=(await aa.take('view',m=>m.view.state.turn===2)).view,other=(await bb.take('view',m=>m.view.state.turn===2)).view;
    assert.deepEqual(end.replay!.events,other.replay!.events);assert.equal(end.replay!.checksum,other.replay!.checksum);assert.equal(other.replay!.frames[0].ships[0].fuel,0);assert.equal(end.replay!.frames.length,65);
    aa.send({type:'commit',turn:1,orders:left});assert.equal((await aa.take('view',m=>m.view.state.turn===2)).view.state.turn,2);
    bb.send({type:'past',turn:1});assert.equal((await bb.take('past')).replay.checksum,end.replay!.checksum);
    aa.send({type:'chat',body:'Ready for next turn'});assert.equal((await bb.take('view',m=>m.view.chat.length>0)).view.chat[0].body,'Ready for next turn');
    const outsider=await newClient();outsider.send({type:'join',room:seat.room,fleet:[]});await outsider.take('error');
    bb.send({type:'practice',turn:1});await bb.take('error');
    bb.send({type:'concede'});assert.equal((await aa.take('view',m=>!!m.view.state.result)).view.state.result?.winner,0);
    await bb.take('view',m=>!!m.view.state.result);
    bb.send({type:'practice',turn:1});const practice=(await bb.take('practice')).start;
    assert.deepEqual(Object.keys(practice.orders),['R1']);assert.deepEqual(practice.state.ships[0].fit.mounts,[]);
    bb.send({type:'simulatePractice',turn:1,orders:practice.orders});
    const branch=(await bb.take('practiceResult')).replay;
    assert.equal(branch.checksum,end.replay!.checksum);assert.equal(branch.frames[0].ships[0].systems,undefined);
    const refit=standard(3,5,'Second Light');aa.send({type:'rematch',room:seat.room,ready:true,refits:{K1:refit}});
    const offered=(await bb.take('view',m=>!!m.view.rematch?.[0])).view;assert.ok(offered.state.result);assert.equal(offered.room,seat.room);
    bb.send({type:'rematch',room:seat.room,ready:true});const recreated=(await aa.take('seat',m=>m.seat.room!==seat.room)).seat;
    const match=(await aa.take('view',m=>m.view.room===recreated.room&&m.view.occupied)).view;
    assert.notEqual(recreated.room,seat.room);assert.equal(match.state.turn,1);assert.equal(match.state.ships[0].fit.name,'Second Light');
    aa.ws.terminate();const reconnect=await newClient();reconnect.send({type:'resume',room:seat.room,token:seat.token});
    assert.equal((await reconnect.take('seat')).seat.room,recreated.room);

  }finally{for(const c of clients)c.ws.terminate();await host.stop();await rm(dir,{recursive:true,force:true});}
});

test('a full custom fleet sends its model geometry and colors to the other seat',async()=>{
  const {reconstructHull}=await import('../game/photo-hull.ts');
  const rgba=new Uint8ClampedArray(64*36*4).fill(200);
  const img={width:64,height:36,rgba};
  const fit=standard();fit.photoHull=reconstructHull({left:img,right:img,top:img,bottom:img});
  const config=defaults('dogfight');config.count=4;config.fleets[0]=Array(4).fill(fit);
  assert.ok(JSON.stringify(config).length>65536);
  const dir=await mkdtemp(path.join(os.tmpdir(),'cosmic-custom-fleet-')),host=await server(dir);
  const a=new Client(host.port),b=new Client(host.port);
  try{
    await Promise.all([a.ready(),b.ready()]);a.send({type:'create',config});const {seat}=await a.take('seat');
    b.send({type:'join',room:seat.room,fleet:[]});
    const {view}=await b.take('view',m=>m.view.occupied);
    assert.deepEqual(view.state.ships[3].fit.photoHull,fit.photoHull);
    assert.deepEqual(view.state.ships[3].fit.mounts,[]);
  }finally{a.ws.terminate();b.ws.terminate();await host.stop();await rm(dir,{recursive:true,force:true});}
});
