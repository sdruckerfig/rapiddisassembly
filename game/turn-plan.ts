import {bankChargePercent,mission,weapons} from './catalog.ts';
import type {Side} from './catalog.ts';
import {armedCharges,driveFor} from './combat.ts';
import {active,defaultOrder} from './state.ts';
import type {Order,Ship,State} from './state.ts';

export const bankLetter=(index:number)=>String.fromCharCode(65+index);
const listBanks=new Intl.ListFormat('en',{style:'long',type:'conjunction'});

export function bankReadiness(ship:Ship,order?:Order){
  const projected=order&&armedCharges(ship,order);
  return ship.fit.mounts.map((mount,i)=>({
    bank:bankLetter(i),weapon:weapons[mount.type].label,
    chargePercent:bankChargePercent(mount.type,ship.charges[i]),
    projectedPercent:projected?bankChargePercent(mount.type,projected[i]):undefined
  }));
}

export function allocationReadback(banks:{bank:string;chargePercent?:number;projectedPercent?:number}[],guns:number){
  if(!banks.length)return 'No banks installed.';
  const ready=banks.filter(b=>b.projectedPercent===100).map(b=>b.bank);
  const stored=banks.filter(b=>b.chargePercent===100).map(b=>b.bank);
  const now=stored.length?(stored.length===1?'Bank ':'Banks ')+listBanks.format(stored)+(stored.length===1?' is':' are')+' ready now'
    :banks.every(b=>b.chargePercent===0)?'All banks empty now':'Banks are still charging';
  const next=ready.length?(ready.length===1?'bank ':'banks ')+listBanks.format(ready)+' will be ready':'no bank will be ready';
  return now+'. With '+guns+' PU, '+next+'.';
}

export function burnSummary(ship:Ship,order:Order){
  const burns=ship.fuel>0&&driveFor(ship,order).thrust>0
    ? [order,...(order.next?[order.next]:[])].filter(b=>b.throttle>0&&b.duration>0):[];
  return burns.length?burns.map(b=>b.duration+' s burn at +'+b.start+' s').join(' · '):'Coasting · 0 s burn';
}

export function defaultPlan(state:State,ship:Ship,order:Order){
  const baseline=defaultOrder(state,ship);
  return !order.next&&!order.waypoint&&!order.battery&&!Object.keys(order.banks??{}).length&&
    (Object.keys(baseline) as (keyof Order)[]).every(key=>order[key]===baseline[key]);
}

export function liveObjective(state:State,side:Side){
  const limit=mission(state.id).limit,remaining=limit?Math.max(0,limit-state.turn+1):0;
  const clock=limit?' · '+(remaining===1?'Final turn':remaining+' turns left'):'';
  if(state.id==='commerce'){
    const ship=state.ships.find(h=>h.original===1)!;
    return ship.fit.name+' · '+(ship.status==='wreck'?0:ship.cargo)+' of 7 holds intact'+clock;
  }
  if(state.id==='raid'){
    const ship=state.ships.find(h=>h.station)!;
    return ship.fit.name+' · '+(ship.status==='wreck'?'Destroyed':ship.side!==ship.original?'Captured':Math.ceil(100*ship.hp/ship.maxHp)+'% hull')+clock;
  }
  if(state.id==='invasion')return active(state,0).reduce((n,h)=>n+h.troops,0)+' battalions on field · 3 secure territory';
  const contacts=active(state,side===0?1:0).length;
  return contacts+' rival '+(contacts===1?'ship':'ships')+' active · '+(state.turn>=11?'Withdrawal open':'Withdrawal on turn 11');
}

export function cargoOutcome(state:State){
  if(state.id!=='commerce'||!state.result)return;
  const transport=state.ships.find(ship=>ship.original===1)!;
  const name=transport.fit.name,manifest=transport.cargo+' of 7 cargo holds intact';
  if(transport.status==='wreck')return name+' was lost with its cargo.';
  if(transport.side!==transport.original)return name+' was captured with '+manifest+'.';
  if(transport.status==='away'||state.result.reason==='The mission clock has expired.'||!active(state,0).length)
    return name+' cleared the route with '+manifest+'.';
  return name+' ended the engagement with '+manifest+'.';
}
