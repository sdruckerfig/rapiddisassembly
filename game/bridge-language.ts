import {verbs} from './bridge.ts';
import type {Instruction,Verb} from './bridge.ts';

const textField={type:'string'},numberField={type:'number'},wholeNumber={type:'integer'};
function orderShape(actions:Verb[],fields:Record<string,object>,required:string[]=[]){
  return {type:'object',properties:{action:{type:'string',enum:actions},ship:textField,...fields},required:['action',...required],additionalProperties:false};
}
const orderShapes=[
  orderShape(['heading','throttle','focus','shields','weapons','engines'],{value:wholeNumber},['value']),
  orderShape(['burn'],{value:numberField,at:numberField},['value']),
  orderShape(['course'],{x:numberField,y:numberField},['x','y']),
  orderShape(['target'],{target:textField},['target']),
  orderShape(['face','retrograde','seekers','heavy','fighters','board','tractor','withdraw'],{target:textField}),
  orderShape(['fire','hold'],{mount:textField,target:textField,at:wholeNumber}),
  orderShape(['coast'],{})
];
export const bridgeSchema={type:'object',properties:{orders:{type:'array',maxItems:12,items:{anyOf:orderShapes}},question:textField},required:['orders'],additionalProperties:false};
export const bridgeInstructions=`Translate a command in a fictional turn-based space board game to JSON orders. Stage directives for the upcoming turn only. The selected friendly ship is implicit. Resolve names to listed ship IDs. ship="fleet" applies to all friendly ships. Omit unneeded fields. Use question with an empty orders array if unclear, an unsupported request, or ambiguous. Never invent contacts or commit a turn. A turn is 16 seconds. For negative instructions respect negation. "Don't fire" = hold. action burn value = duration in seconds and at = start time; throttle value = percent. face/target/retrograde target = contact ID. heading value = degrees. course x and y = absolute tactical coordinates in meters. Only emit course when both axes were given. fire at = firing second (1..16), mount = letter or weapon type, target = hostile ID. focus value = shield sector (1..8). shields/weapons/engines value = number of power units. Only emit actions the player requested. Orders and a clarification question are mutually exclusive. A question about the rules or a request to commit is not a directive. For "close on" or "get closer" face the contact and burn for 4 seconds. Defensive posture may reinforce the exposed sector or increase shield power. Report uncertainty by asking one specific question. Interpret short corrections in the context of the prior conversation.
Example: "Set course to 112 by 23" -> {"orders":[{"action":"course","x":112,"y":23}]}
Example: "Swing the bow to forty degrees" -> {"orders":[{"action":"heading","value":40}]}
Example: "Turn toward Vesper and burn for four seconds at half throttle" -> {"orders":[{"action":"face","target":"R1"},{"action":"throttle","value":50},{"action":"burn","value":4}]}
Example: "Keep drifting and hold your fire" -> {"orders":[{"action":"coast"},{"action":"hold"}]}
Example: "How about that other one?" -> {"orders":[],"question":"Which ship do you mean?"}`;

function instruction(value:unknown):value is Instruction{
  if(!value||typeof value!=='object'||!('action' in value)||!verbs.some(verb=>value.action===verb))return false;
  return Object.entries(value).every(([key,field])=>{
    if(key==='action')return true;
    if(['ship','target','mount'].includes(key))return typeof field==='string'&&!!field.trim()&&field.length<=100;
    return ['value','at','x','y'].includes(key)&&typeof field==='number'&&Number.isFinite(field);
  });
}

export function readBridgeReply(value:unknown):{orders:Instruction[];question?:string}{
  if(value&&typeof value==='object'&&'orders' in value&&Array.isArray(value.orders)&&value.orders.length<=12){
    const question='question' in value&&typeof value.question==='string'?value.question.trim().slice(0,250):'';
    if(question||!value.orders.length)return {orders:[],question:question||'Which directive would you like to set?'};
    if(value.orders.every(instruction))return {orders:value.orders};
  }
  throw Error('The bridge could not read those directives. Try naming the ship and maneuver.');
}
