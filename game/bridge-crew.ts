import {allocationReadback,bankReadiness} from './turn-plan.ts';
import {bankChargePercent,hulls,mission,weapons} from './catalog.ts';
import type {Side} from './catalog.ts';
import type {ReadbackStation} from './bridge.ts';
import type {LoggedHail} from './captain.ts';
import {active,distance,fundedPower} from './state.ts';
import type {Frame,Orders,Replay,Ship,State} from './state.ts';

export type CrewStation=Exclude<ReadbackStation,'bridge'>;
export const crewRoles:Record<CrewStation,string>={navigator:'Navigator',power:'Engineer',weapons:'Weapons Officer',comms:'Communications Officer'};

/** Resolve a spoken radio address before interpreting the directive that follows it. */
export function addressFleetOrder(input:string,state:State,side:Side){
  const match=input.match(/^(?:tell|order|instruct)\s+(.+?)\s+to\s+(.+)$/i)??input.match(/^([^,:]+)[,:]\s*(.+)$/);
  if(!match)return {text:input};
  const name=match[1].trim().toLowerCase();
  if(/^(?:(?:the |entire )?fleet|all ships)$/.test(name))return {text:match[2],ship:'fleet'};
  const fleet=active(state,side);
  const ships=fleet.filter(h=>h.id.toLowerCase()===name||h.fit.name.toLowerCase()===name);
  if(ships.length===1)return {text:match[2],ship:ships[0].id};
  if(ships.length>1)throw Error('Use a call sign to choose between '+ships.map(h=>h.id).join(' and ')+'.');
  if(/^(tell|order|instruct)\s/i.test(input)||state.ships.some(h=>h.id.toLowerCase()===name||h.fit.name.toLowerCase()===name)){
    throw Error('That ship is unavailable on your fleet channel. Available call signs: '+fleet.map(h=>h.id).join(', ')+'.');
  }
  return {text:input};
}

export function bridgeBriefing(state:State,side:Side,aboard:Ship,orders:Orders,frame?:Frame,record?:Replay,hail?:LoggedHail){
  const pose=frame?.ships.find(h=>h.id===aboard.id);
  const position=pose??aboard;
  // A recording may predate subsystem telemetry. Never fill its gaps with end-of-turn readings.
  const systems=pose?.systems;
  const shields=frame?systems?.shields:aboard.shield;
  const charges=frame?systems?.charges:aboard.charges;
  const ships=frame?.ships??state.ships;
  const named=(id:string)=>state.ships.find(h=>h.id===id)?.fit.name??id;
  const contacts=ships.filter(h=>h.side!==side&&h.status==='active').map(h=>({id:h.id,name:named(h.id),
    rangeKm:+(distance(position,h)/1000).toFixed(2)})).sort((a,b)=>a.rangeKm-b.rangeKm);
  const order=frame?undefined:orders[aboard.id];
  const event=record?.events.findLast(e=>(!frame||e.t<=frame.t)&&(e.from===aboard.id||e.to===aboard.id));
  const reactor=frame?systems?.reactor:aboard.reactorHealth,drive=frame?systems?.drive:aboard.driveHealth;
  return {ship:aboard.fit.name,callSign:aboard.id,shipClass:aboard.station?'Orbital station':hulls[aboard.fit.size],objective:mission(state.id).objective,
    turn:frame&&record?record.turn:state.turn,atSecond:frame?+frame.t.toFixed(1):undefined,status:position.status,
    hullPercent:Math.ceil(100*position.hp/aboard.maxHp),heading:Math.round(position.a*180/Math.PI),
    speed:Math.round(Math.hypot(position.vx,position.vy)),fuelKg:Math.round(position.fuel),
    drivePercent:drive===undefined?undefined:Math.round(100*drive),reactorPower:reactor===undefined?undefined:Math.floor(aboard.fit.units.reactor*8*reactor),
    shields,banks:order?bankReadiness(aboard,order):aboard.fit.mounts.map((m,i)=>({bank:String.fromCharCode(65+i),weapon:weapons[m.type].label,
      chargePercent:charges?bankChargePercent(m.type,charges[i]??0):undefined})),
    contacts,fleet:ships.filter(h=>h.side===side).map(h=>({name:named(h.id),id:h.id,status:h.status})),
    draft:order?{target:order.target,heading:Math.round(order.heading*180/Math.PI),burn:order.duration,engines:order.drive,weapons:order.guns,shields:order.shield,
      unallocated:fundedPower(aboard,order)-order.drive-order.guns-order.shield,fire:order.trigger}:undefined,
    lastEvent:event?{turn:record!.turn,second:event.t,text:event.text}:undefined,
    hail:hail&&(!frame||!record||hail.turn<=record.turn)?hail.text:undefined};
}
export type CrewBriefing=ReturnType<typeof bridgeBriefing>;

const prompts:Record<CrewStation,string>={navigator:'What is our nearest contact?',power:'How is our reactor holding up?',weapons:'Which banks are ready?',comms:'Who is on the fleet channel?'};
export const crewQuestion=(station:CrewStation)=>prompts[station];

export function powerReading(station:CrewStation,question:string,f:CrewBriefing,previous=''){
  const explicit=/\b(power units?|power allocation|reactor output|unallocated|spare power|power reserve|how (?:much|many) (?:of (?:our|the) )?power)\b/i.test(question);
  const followUp=/\b(left over|leftover|in reserve|to spare|how (?:much|many).*left)\b/i.test(question)&&
    (station==='power'||/\b(power|reactor|allocation)\b/i.test(previous+' '+question));
  if(!explicit&&!followUp)return;
  const output=f.reactorPower===undefined?'Reactor output is unrecorded.':'Reactor output is '+f.reactorPower+' power units.';
  return output+(f.draft?' We have '+f.draft.engines+' on engines, '+f.draft.weapons+' on weapons, '+f.draft.shields+' on shields and '+f.draft.unallocated+' unallocated.':' Fleet allocations are not on the replay instruments.');
}

function questionTopic(question:string,previous:string){
  const q=question.toLowerCase().trim();
  return /^(?:and |what about )?(?:why|how so|tell me more|go on|anything else|more)[?!. ]*$/.test(q)?previous.toLowerCase()+' '+q:q;
}

// Instrument reports are authoritative in both dialogue modes. The model handles conversation and advice.
export function crewInstrumentReading(station:CrewStation,question:string,f:CrewBriefing,previous=''){
  const topic=questionTopic(question,previous);
  if(/\b(explain|recommend|advice|suggest|teach|opinion|think|feel|what if|why|would you|should we|how (?:does|do) .+ work)\b/.test(topic))return;
  const power=powerReading(station,topic,f,previous);if(power)return power;
  if(/\b(objective|mission|assignment)\b/.test(topic))return 'The mission briefing reads, “'+f.objective+'”';
  if(/\b(hails?|transmissions?|taunt|radio traffic)\b/.test(topic))return f.hail?'Last transmission. “'+f.hail+'”':'The channel is quiet, Captain. No rival transmission is logged.';
  if(/\b(fleet|wingmates?|friendly ships?|other ships|channel|call signs?)\b/.test(topic))return 'On the fleet channel we have '+f.fleet.map(h=>h.name+' ('+h.id+', '+h.status+')').join(', ')+'.';
  if(/\b(happened|last event|last hit|last shot|hit us)\b/.test(topic))return f.lastEvent?'Turn '+f.lastEvent.turn+' at '+f.lastEvent.second+' seconds. '+f.lastEvent.text:'No event for '+f.ship+' is on the recorder yet.';
  if(/\b(shields?|shield sectors?|sectors?)\b/.test(topic))return f.shields?'Shield charge by sector, bow clockwise, is '+f.shields.join(', ')+'.':'Shield telemetry is unavailable for this frame.';
  if(/\b(fuel|propellant|range left)\b/.test(topic))return f.ship+' has '+f.fuelKg.toLocaleString('en-US')+' kilograms of propellant aboard.';
  if(/\b(hull|damage|integrity)\b/.test(topic))return f.ship+' is at '+f.hullPercent+'% hull integrity.'+(f.lastEvent?' The last recorded event was “'+f.lastEvent.text+'”.':'');
  if(/\b(banks?|weapons?|charged|phasers?)\b/.test(topic)){
    if(f.draft)return allocationReadback(f.banks,f.draft.weapons);
    return f.banks.length?f.banks.map(b=>'Bank '+b.bank+', '+b.weapon+', '+(b.chargePercent===undefined?'charge unrecorded':b.chargePercent===100?'ready':b.chargePercent+'% charged')).join('. ')+'.':'This vessel carries no weapon banks.';
  }
  if(/\b(reactor|power|engines?|drives?)\b/.test(topic)){
    return (f.reactorPower===undefined?'Reactor output is unrecorded.':'Reactor output is '+f.reactorPower+' power units.')+
      (f.draft?' Current allocation is '+f.draft.engines+' engines, '+f.draft.weapons+' weapons and '+f.draft.shields+' shields.':f.drivePercent===undefined?'':' Maneuver drive is at '+f.drivePercent+'%.');
  }
  if(/\b(contacts?|closest|nearest|range|distance|hostiles?|enemy|target)\b/.test(topic)){
    const subject=f.contacts.find(c=>topic.includes(c.name.toLowerCase())||topic.includes(c.id.toLowerCase()))??f.contacts[0];
    return subject?subject.name+' ('+subject.id+') is '+subject.rangeKm.toFixed(2)+' km from '+f.ship+'.':'No active hostile contact, Captain.';
  }
  if(/\b(heading|course|speed|velocity|how fast)\b/.test(topic))return 'Heading '+f.heading+'°, making '+f.speed+' m/s.'+(f.draft?' The draft calls for '+(f.draft.burn?'a '+f.draft.burn+'-second burn':'coasting')+'.':'');
}

export function crewReply(station:CrewStation,question:string,f:CrewBriefing,previous=''){
  const reading=crewInstrumentReading(station,question,f,previous);if(reading)return reading;
  const topic=questionTopic(question,previous);
  if(/^(?:thanks|thank you|good work|as you were)[.! ]*$/.test(topic))return 'Aye, Captain.';
  if(/^(?:hello|hi|are you there|come in)[?!. ]*$/.test(topic))return crewRoles[station]+' here, Captain. I’m listening.';
  if(/\b(recommend|advice|suggest|what (?:should|would) (?:we|you) do)\b/.test(topic)){
    if(station==='navigator')return f.contacts[0]?'I’d keep '+f.contacts[0].name+' on the viewscreen. They’re our nearest contact at '+f.contacts[0].rangeKm.toFixed(2)+' km.':'I’d coast and conserve propellant until we pick up another contact.';
    if(station==='power')return f.hullPercent<60?'We’re at '+f.hullPercent+'% hull. I’d check which shield sector is facing incoming fire before the next burn.':'We have '+f.fuelKg.toLocaleString('en-US')+' kg of propellant. A short burn leaves more in reserve for the next turn.';
    if(station==='weapons'){if(f.draft)return allocationReadback(f.banks,f.draft.weapons)+' Check the firing window before committing.';const ready=f.banks.filter(b=>b.chargePercent===100);return ready.length?'I’d check the firing arc on bank '+ready[0].bank+' first. Its '+ready[0].weapon+' is charged.':'I’d check the weapons allocation before scheduling a shot. No bank is reporting a full charge.';}
    return 'I’d confirm each recipient by call sign before committing the fleet. '+f.fleet.filter(h=>h.status==='active').map(h=>h.name+' is '+h.id).join(', ')+'.';
  }
  if(/\b(commit|execute|set course|open fire|hold fire|tell .+ to)\b/.test(topic))return 'Use Fleet orders to send that directive, Captain.';
  return crewInstrumentReading(station,crewQuestion(station),f)!;
}
