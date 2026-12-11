import type {Event,Replay} from './state.ts';

export interface ReplayBeat {index:number;label:string}
const hullLoss=(event:Event)=>event.hullDamage??Number(event.text.match(/hull −(\d+)$/)?.[1]??0);
function projectile(text:string){
  const word=text.toLowerCase().match(/\b(heavy seeker|seekers?|fighters?|plasma|missile|buster)\b/);
  return word?.[1].replace(/s$/,'');
}

export function turningPoint(replay:Replay):ReplayBeat[]{
  const events=replay.events,lastLoss=events.findLastIndex(e=>e.kind==='destroy');
  // The solver records destruction immediately after its causal hit and subsystem reports.
  let hitIndex=lastLoss<0?-1:events.findLastIndex((e,i)=>i<lastLoss&&e.kind==='hit'&&e.to===events[lastLoss].to&&e.from===events[lastLoss].from&&e.t===events[lastLoss].t);
  if(hitIndex<0)events.forEach((e,i)=>{if(e.kind==='hit'&&(hitIndex<0||hullLoss(e)>hullLoss(events[hitIndex])))hitIndex=i;});
  if(hitIndex<0){
    const index=events.findLastIndex(e=>['capture','withdraw','intercept','launch','destroy'].includes(e.kind));
    return index<0?[]:[{index,label:events[index].text}];
  }
  const hit=events[hitIndex],beats:ReplayBeat[]=[];
  const opener=events.findLastIndex((e,i)=>i<hitIndex&&e.kind==='hit'&&e.to===hit.to&&hit.arc!==undefined&&e.arc===hit.arc&&
    (e.shieldOpened??(/absorbed [1-9]\d*/.test(e.text)&&hullLoss(e)>0)));
  const weapon=projectile(hit.text);
  let launch=-1;
  if(hit.contactId)launch=events.findIndex((e,i)=>i<hitIndex&&e.kind==='launch'&&e.contactId===hit.contactId);
  else if(weapon){
    const candidates=events.flatMap((e,i)=>i<hitIndex&&e.kind==='launch'&&e.from===hit.from&&e.to===hit.to&&projectile(e.text)===weapon?[i]:[]);
    // Legacy flight records do not identify individual projectiles.
    if(candidates.length===1&&!replay.frames[0]?.contacts.some(c=>projectile(c.kind)===weapon)
      &&!events.slice(candidates[0]+1,hitIndex).some(e=>(e.kind==='hit'||e.kind==='intercept')&&projectile(e.text)===weapon))launch=candidates[0];
  }
  if(launch>=0)beats.push({index:launch,label:events[launch].text});
  if(opener>=0)beats.push({index:opener,label:'Sector '+(hit.arc!+1)+' shield opened'});
  beats.push({index:hitIndex,label:lastLoss>=0&&events[lastLoss].to===hit.to?'Killing blow':hullLoss(hit)>0?'Hull hit':'Shield impact'});
  return beats.sort((a,b)=>a.index-b.index);
}
