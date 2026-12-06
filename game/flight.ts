export const STEP=.25,TURN=16,G0=9.80665;
export const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
export interface Motion {x:number;y:number;vx:number;vy:number;a:number;omega:number;fuel:number}
export interface Drive {dry:number;thrust:number;isp:number;slew:number;lever?:number;inertia?:number}
export interface Burn {heading:number;start:number;duration:number;throttle:number}
export type Field={mu:number};
function gravity(x:number,y:number,field?:Field){
  const r=Math.hypot(x,y);
  const factor=field&&r>1?-field.mu/r**3:0;
  return [factor*x,factor*y];
}
export function advance(s:Motion,drive:Drive,b:Burn,time:number,dt:number,field?:Field){
  const on=time+1e-9>=b.start && time<b.start+b.duration-1e-9;
  const force=on?drive.thrust*b.throttle:0;
  const error=wrap(b.heading-s.a);
  const wanted=Math.sign(error)*Math.min(Math.sqrt(2*drive.slew*Math.abs(error)),Math.abs(error)/dt);
  const alpha=Math.max(-drive.slew,Math.min(drive.slew,(wanted-s.omega)/dt));
  const rcs=Math.abs(alpha)*(drive.inertia??drive.dry)/(drive.lever??1);
  const flow=(force+rcs)/(drive.isp*G0);
  const firing=flow>0?Math.min(dt,s.fuel/flow):0;
  const burned=flow*firing,mass=drive.dry+s.fuel-burned/2;
  const middleAngle=s.a+s.omega*firing/2+alpha*firing*firing/8;
  const ax=force*Math.cos(middleAngle)/mass,ay=force*Math.sin(middleAngle)/mass;
  const [gx,gy]=gravity(s.x,s.y,field);
  s.x+=s.vx*dt+gx*dt*dt/2+ax*firing*(dt-firing/2);
  s.y+=s.vy*dt+gy*dt*dt/2+ay*firing*(dt-firing/2);
  const [gx1,gy1]=gravity(s.x,s.y,field);
  s.vx+=(gx+gx1)*dt/2+ax*firing;s.vy+=(gy+gy1)*dt/2+ay*firing;
  s.a=wrap(s.a+s.omega*dt+alpha*firing*(dt-firing/2));
  s.omega+=alpha*firing;s.fuel=Math.max(0,s.fuel-burned);
}

const unpowered:Drive={dry:1,thrust:0,isp:1,slew:0};
const idle:Burn={heading:0,start:0,duration:0,throttle:0};
export function coast(body:Motion,dt:number,field?:Field){
  advance(body,unpowered,idle,0,dt,field);
}
