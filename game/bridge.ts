import {allocationReadback,bankReadiness} from './turn-plan.ts';
import {courseCoordinates,plotCourse} from './course.ts';
import {bankChargePercent,clone,weapons} from './catalog.ts';
import type {Side} from './catalog.ts';
import {armedCharges} from './combat.ts';
import {active,direction,fundedPower,power,validOrders} from './state.ts';
import type {Order,Orders,Ship,State} from './state.ts';

export const verbs=['target','face','retrograde','heading','course','coast','burn','throttle','fire','hold','weapons','shields','engines','focus','seekers','heavy','fighters','board','tractor','withdraw'] as const;
export type Verb=typeof verbs[number];
export interface Instruction {action:Verb;ship?:string;target?:string;x?:number;y?:number;value?:number;at?:number;mount?:string}
export interface Context {ship:string;last?:Verb;previousInstruction?:Instruction}
export type Answer={orders:Orders;reply:string;context:Context};
export type ReadbackStation='bridge'|'power'|'weapons'|'navigator'|'comms';
export const radioQuery=(input:string)=>/^(?:(?:communications(?: officer)?|comms)[, ]+)?(?:radio check|comms check|(?:repeat |replay |read |play )?(?:the )?last (?:enemy |rival |radio )?(?:transmission|hail|message)|(?:radio|comms) (?:report|status))$/i.test(input);
export function orderStation(input:string,actions:Instruction[]=[]):ReadbackStation{
  if(radioQuery(input))return 'comms';
  if(actions.some(i=>['engines','weapons','shields','focus'].includes(i.action))||/\b(power|reactor|batter(?:y|ies))\b/i.test(input))return 'power';
  if(actions.some(i=>['fire','hold','seekers','heavy','fighters'].includes(i.action))||/\b(weapons?|fire|firing|shot|miss|banks?|phasers?|railguns?|missiles?|busters?|seekers?|torpedoes|torpedo)\b/i.test(input))return 'weapons';
  if(actions.some(i=>['target','face','retrograde','heading','course','coast','burn','throttle','withdraw'].includes(i.action)))return 'navigator';
  if(/\b(navigator|navigation|helm|heading|course|retrograde|coast|burn|throttle|how far|distance to|range)\b/i.test(input))return 'navigator';
  return 'bridge';
}
export function weaponsReport(ship:Ship,order?:Order){
  const charges=order?armedCharges(ship,order):ship.charges;
  const banks=ship.fit.mounts.map((m,i)=>{
    const percent=bankChargePercent(m.type,charges[i]??0);
    return 'Bank '+String.fromCharCode(65+i)+', '+weapons[m.type].label+', '+(percent===100?'ready':percent+' percent charged');
  });
  const heading=order&&banks.length?ship.fit.name+'. '+allocationReadback(bankReadiness(ship,order),order.guns)+' Projected charge. ':ship.fit.name+'. ';
  return heading+(banks.length?banks.join('. ')+'.':'No weapon banks installed.');
}
const spoken:Record<string,string>={zero:'0',one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9',ten:'10',eleven:'11',twelve:'12',thirteen:'13',fourteen:'14',fifteen:'15',sixteen:'16',half:'50',full:'100'};
export function normalizeWords(s:string){return s.toLowerCase().replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|half|full)\b/g,m=>spoken[m]).replace(/per cent/g,'percent').trim();}
function identify(list:Ship[],name:string){
  const key=name.trim().toLowerCase(),id=list.find(h=>h.id.toLowerCase()===key);
  if(id)return id;
  const matches=list.filter(h=>h.fit.name.toLowerCase()===key);
  if(matches.length!==1)throw Error(matches.length?'Which ship? Use its call sign, such as '+matches[0].id+'.':'Which contact do you mean? Available call signs: '+list.map(h=>h.id).join(', ')+'.');
  return matches[0];
}
function quantity(n:unknown,low:number,high:number,step:number,unit:string){
  if(typeof n!=='number'||!Number.isFinite(n)||n<low||n>high||Math.abs(n/step-Math.round(n/step))>.00001)throw Error('Choose '+low+' to '+high+' '+unit+' in steps of '+step+'.');
  return n;
}
function bankIndex(h:Ship,name?:string){
  if(!name||/^(all|all banks|all weapons)$/i.test(name))return -1;
  const key=name.toLowerCase().replace(/^(mount|bank)\s+/,'').replace(/^(railgun|missile|buster)s$/,'$1');
  const i=/^[a-l]$/.test(key)?key.charCodeAt(0)-97:h.fit.mounts.findIndex(m=>m.type===key||weapons[m.type].label.toLowerCase()===key);
  if(i<0||i>=h.fit.mounts.length)throw Error('Choose an installed bank on '+h.fit.name+'.');return i;
}
export function applyInstructions(state:State,side:Side,current:Orders,context:Context,instructions:Instruction[]):Answer{
  if(!Array.isArray(instructions)||!instructions.length||instructions.length>16)throw Error('Give a ship, maneuver, power allocation or firing instruction.');
  const orders=clone(current),own=active(state,side),contacts=active(state,side===0?1:0),readback:string[]=[];
  let focus=context.ship,last=context.last,previousInstruction=context.previousInstruction;
  for(const item of instructions){
    if(!item||!verbs.includes(item.action))throw Error('That instruction is unavailable on this bridge.');
    previousInstruction={...item};
    const ships=item.ship?.toLowerCase()==='fleet'?own:[identify(own,item.ship||focus)];
    for(const h of ships){
      focus=h.id;last=item.action;const o=orders[h.id],target=identify(contacts,item.target||o.target);
      let detail='';
      if(['heading','face','retrograde'].includes(item.action))delete o.waypoint;
      switch(item.action){
        case 'course':{
          const course=plotCourse(h,item.x,item.y);Object.assign(o,course);
          detail='course set to X '+course.waypoint.x+', Y '+course.waypoint.y+' meters';break;
        }
        case 'target':if(!item.target)throw Error('Which contact should I track?');o.target=target.id;detail='track '+target.fit.name;break;
        case 'face':case 'retrograde':o.target=target.id;o.heading=item.action==='face'?direction(h,target):Math.atan2(target.vy-h.vy,target.vx-h.vx);detail=item.action==='face'?'face '+target.fit.name:'turn retrograde relative to '+target.fit.name;break;
        case 'heading':o.heading=quantity(item.value,-360,360,1,'degrees')*Math.PI/180;o.heading=Math.atan2(Math.sin(o.heading),Math.cos(o.heading));detail='heading '+item.value+'°';break;
        case 'coast':o.duration=0;delete o.next;detail='coast for the turn';break;
        case 'burn':{
          const start=quantity(item.at??0,0,16,.25,'seconds'),duration=quantity(item.value,0,16-start,.25,'seconds');
          if(start>0&&o.duration>0&&start>=o.start+o.duration){o.next={heading:o.heading,start,duration,throttle:o.throttle};}
          else{o.start=start;o.duration=duration;delete o.next;}
          detail='burn '+duration+' s at +'+start+' s';break;}
        case 'throttle':o.throttle=quantity(item.value,0,100,1,'percent')/100;detail='throttle '+item.value+'%';break;
        case 'fire':case 'hold':{
          if(!h.fit.mounts.length)throw Error(h.fit.name+' has no mounted weapons.');
          const idx=bankIndex(h,item.mount),trigger=item.action==='hold'?'hold':'time',second=quantity(item.at??item.value??o.second,1,16,1,'seconds');
          if(idx<0){o.target=target.id;o.mount=-1;o.trigger=trigger;o.second=second;delete o.banks;}
          else{o.mount=-1;o.banks={...o.banks,[idx]:{target:target.id,trigger,second,range:o.range}};}
          detail=(idx<0?'all banks':'bank '+String.fromCharCode(65+idx))+(trigger==='hold'?' hold fire':' fire on '+target.fit.name+' at '+second+' s');break;}
        case 'shields':case 'engines':case 'weapons':{
          const field=item.action==='shields'?'shield':item.action==='engines'?'drive':'guns',available=fundedPower(h,o);
          const value=quantity(item.value,0,available,1,'power units');o[field]=value;let overflow=o.drive+o.guns+o.shield-available;
          for(const other of (['guns','drive','shield'] as const).filter(k=>k!==field)){if(overflow<=0)break;const take=Math.min(o[other],overflow);o[other]-=take;overflow-=take;}
          detail='power '+o.drive+' engines, '+o.guns+' weapons, '+o.shield+' shields';break;}
        case 'focus':o.focus=quantity(item.value,1,8,1,'sectors')-1;detail='reinforce shield sector '+(o.focus+1);break;
        default:{
          const ok=item.action==='seekers'?h.ammo>0:item.action==='heavy'?(h.heavy??0)>0:item.action==='fighters'?h.fighters>0:item.action==='board'?h.marines>0&&h.fit.units.transporter>0:item.action==='tractor'?h.fit.units.tractor>0:state.turn>=11;
          if(!ok)throw Error(h.fit.name+' cannot issue '+item.action+' this turn.');
          o.special=item.action;o.target=target.id;
          detail=item.action==='seekers'?'queued a seeker for '+target.fit.name+(o.guns<4?' and needs 4 weapons power to launch':''):item.action+' order';break;}
      }
      readback.push(h.fit.name+' '+detail);
    }
  }
  if(!validOrders(state,side,orders))throw Error('Those instructions conflict with the ship’s current orders. Adjust the power or battery routing.');
  return {orders,context:{ship:focus,last,previousInstruction},reply:readback.join('. ')+'.'};
}
export function bridgeStatus(h:Ship){return h.fit.name+' hull '+Math.ceil(100*h.hp/h.maxHp)+'%, drive '+Math.round(h.driveHealth*100)+'%, reactor '+power(h)+' power units. Propellant '+Math.round(h.fuel).toLocaleString()+' kilograms.';}
export function bridgeClauses(text:string){
  return text.replace(/\b(hundred|thousand) and (?=\w)/gi,'$1 ').split(/\s*(?:,?\s+and then\s+|,?\s+then\s+|\s+and\s+|;\s*)/i);
}
/** Exact bridge phrases bypass the optional free-form interpreter. Unknown clauses stay intact for clarification. */
export function directInstruction(raw:string,context:Context):Instruction[]|null{
  const clauses=bridgeClauses(normalizeWords(raw).replace(/[.!?]+$/,'').replace(/^(please |computer[, ]+|bridge[, ]+)/,''));
  if(clauses.length>1){const instructions=clauses.map(c=>directInstruction(c,context));return instructions.every(Boolean)?instructions.flat() as Instruction[]:null;}
  const q=clauses[0];
  const course=q.match(/^(?:set|plot|lay in)(?: (?:a|the))? course(?: to| for)?\s+(.+)$/);
  if(course)return [{action:'course',...courseCoordinates(course[1])}];
  const approach=q.match(/^(?:bring|take|move) (.+?) (?:closer to|toward|towards) (.+?)(?: but (?:hold (?:our |your )?fire|do not fire|don't fire))?$/);
  if(approach){const ship=/^(us|me|the ship)$/.test(approach[1])?undefined:approach[1];return [{action:'face',ship,target:approach[2]},{action:'burn',ship,value:4},...(q.includes(' but ')?[{action:'hold' as const,ship}]:[])];}
  const combined=q.match(/^burn for (\d+(?:\.\d+)?) seconds? at (\d+)(?:%| percent)? throttle$/);
  if(combined)return [{action:'throttle',value:+combined[2]},{action:'burn',value:+combined[1]}];
  const turn=q.match(/^(?:turn (?:toward|towards)|point (?:us |the ship )?at) (.+)$/);
  if(turn)return [{action:'face',target:turn[1]}];
  let m:RegExpMatchArray|null;
  if((m=q.match(/^(?:burn|engage engines)(?: for)? (\d+(?:\.\d+)?)\s*(?:s|seconds?)(?: (?:at|starting at) (\d+(?:\.\d+)?)\s*(?:s|seconds?)?)?$/)))return [{action:'burn',value:+m[1],at:m[2]?+m[2]:0}];
  if((m=q.match(/^(?:make (?:that|it)|change (?:that|it) to) (\d+(?:\.\d+)?)\s*(?:s|seconds?)?$/))&&context.last&&['burn','heading','throttle','shields','weapons','engines','focus','fire'].includes(context.last)){
    const corrected={...context.previousInstruction,action:context.last,value:+m[1]};
    if(corrected.action==='fire')corrected.at=+m[1];
    return [corrected];
  }
  if((m=q.match(/^(?:face|track|target) (.+)$/)))return [{action:q.startsWith('face')?'face':'target',target:m[1].trim()}];
  const auxiliary=q.match(/^(?:fire|launch|deploy|send) (?:a |the |our )?(heavy seekers?|seekers?|(?:drone )?fighters?)(?: (?:at|on|against) (.+))?$/);
  if(auxiliary)return [{action:auxiliary[1].startsWith('heavy')?'heavy':auxiliary[1].includes('fighter')?'fighters':'seekers',target:auxiliary[2]}];
  const launcher=q.match(/^(?:fire|launch) (?:the |a )?(railguns?|missiles?|busters?)\b(.*)$/);
  if(launcher){
    const timing=launcher[2].match(/ at (?:second |t plus )?(\d+)\s*(?:s|seconds?)?$/);
    const tail=timing?launcher[2].slice(0,timing.index):launcher[2];
    const target=tail.match(/^ (?:on|at) ([a-z][\w -]*)$/);
    if(!tail||target)return [{action:'fire',mount:launcher[1],target:target?.[1],at:timing?+timing[1]:undefined}];
  }
  if((m=q.match(/^fire(?: (?:bank |mount )?([a-l]|phaser|photon|disruptor|plasma|railgun|missile|buster|all banks))?(?: (?:on|at) ([a-z][\w -]*?))? (?:at|at second|at t plus) (\d+)\s*(?:s|seconds?)?$/)))return [{action:'fire',mount:m[1],target:m[2],at:+m[3]}];
  if((m=q.match(/^(?:set )?(?:throttle(?: to)? (\d+)(?:%| percent)?|(\d+)(?:%| percent)? throttle)$/)))return [{action:'throttle',value:+(m[1]??m[2])}];
  if((m=q.match(/^(?:allocate |put |send )?(\d+)(?: power| units| power units)? to (shields|weapons|engines)$/)))return [{action:m[2] as Verb,value:+m[1]}];
  if((m=q.match(/^(?:reinforce|focus)(?: shield)? sector (\d+)$/)))return [{action:'focus',value:+m[1]}];
  if((m=q.match(/^(?:set )?heading(?: to)? (-?\d+)(?: degrees)?$/)))return [{action:'heading',value:+m[1]}];
  if(/^(cease fire|hold fire|hold all fire|do not fire|don't fire)$/.test(q))return [{action:'hold'}];
  if(/^(coast|cut thrust|cut engines|stop burning)$/.test(q))return [{action:'coast'}];
  if(q==='retrograde')return [{action:'retrograde'}];return null;
}
