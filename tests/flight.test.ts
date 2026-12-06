import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,STEP,wrap} from '../game/flight.ts';
import type {Drive,Motion,Burn,Field} from '../game/flight.ts';
const craft=():Motion=>({x:0,y:0,vx:0,vy:0,a:0,omega:0,fuel:1000});
const drive:Drive={dry:99000,thrust:100000,isp:300,slew:.1};
const coast:Burn={heading:0,start:0,duration:0,throttle:0};
function steps(s:Motion,n:number,b=coast,d=drive,field?:Field){for(let i=0;i<n;i++)advance(s,d,b,i*STEP,STEP,field);}
test('rotating an unpowered main drive preserves the translational coast',()=>{
  const s=craft();s.vx=10;steps(s,64,{...coast,heading:Math.PI/2});assert.equal(s.x,160);assert.equal(s.vx,10);assert.equal(s.y,0);assert.ok(Math.abs(wrap(s.a-Math.PI/2))<.005);assert.ok(s.fuel<1000);
});
test('ten-second finite burn matches ideal rocket mass flow, speed and distance',()=>{
  const s=craft();steps(s,40,{heading:0,start:0,duration:10,throttle:1});assert.ok(Math.abs(s.fuel-660.095)<.001);assert.ok(Math.abs(s.vx-10.017)<.001);assert.ok(Math.abs(s.x-50.0567)<.002);
  const before=s.x;steps(s,240);assert.ok(Math.abs(s.x-before-601.022)<.01);
});
test('tank exhaustion splits a burn within a physics tick',()=>{
  const s=craft();s.fuel=1;steps(s,1,{heading:0,start:0,duration:1,throttle:1});assert.equal(s.fuel,0);assert.ok(s.vx>0&&s.vx<.04);const v=s.vx;steps(s,4,{heading:0,start:0,duration:1,throttle:1});assert.equal(s.vx,v);
});
test('circular orbit closes within the reference tolerance',()=>{
  const mu=3.98600435507e14,r=7e6,period=2*Math.PI*Math.sqrt(r**3/mu),s=craft();s.x=r;s.vy=Math.sqrt(mu/r);
  const n=Math.floor(period/STEP);steps(s,n,coast,drive,{mu});advance(s,drive,coast,n*STEP,period-n*STEP,{mu});assert.ok(Math.hypot(s.x-r,s.y)<100);assert.ok(Math.abs(Math.hypot(s.x,s.y)-r)<.2);
});
