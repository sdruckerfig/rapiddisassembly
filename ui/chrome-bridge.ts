import {bridgeInstructions,bridgeSchema,readBridgeReply} from '../game/bridge-language.ts';
import {crewRoles} from '../game/bridge-crew.ts';
import type {CrewBriefing,CrewStation} from '../game/bridge-crew.ts';
import {applyInstructions,bridgeClauses,directInstruction} from '../game/bridge.ts';
import type {Context,Instruction} from '../game/bridge.ts';
import {enemy} from '../game/catalog.ts';
import type {Side} from '../game/catalog.ts';
import {active,distance,fundedPower} from '../game/state.ts';
import type {Orders,State} from '../game/state.ts';
import {ChromeModel} from './chrome-model.ts';
import type {LanguageModelAPI,ModelStatus} from './chrome-model.ts';

export function directiveContext(state:State,side:Side,orders:Orders,context:Context,utterance:string,recent:{who:string;text:string}[]){
  const current=orders[context.ship];
  const selected=state.ships.find(ship=>ship.id===context.ship);
  return {
    utterance,selected:context.ship,turn:state.turn,previousInstruction:context.previousInstruction,
    friendlies:active(state,side).map(h=>({id:h.id,name:h.fit.name,x:Math.round(h.x),y:Math.round(h.y),
      power:fundedPower(h,orders[h.id]??{}),shieldSectors:h.shield,banks:h.fit.mounts.map(m=>m.type)})),
    contacts:active(state,enemy(side)).map(h=>({id:h.id,name:h.fit.name,x:Math.round(h.x),y:Math.round(h.y),
      rangeFromSelectedMeters:selected?Math.round(distance(selected,h)):undefined})),
    order:current&&{target:current.target,headingDegrees:Math.round(current.heading*180/Math.PI),throttlePercent:Math.round(current.throttle*100),
      burnStart:current.start,burnSeconds:current.duration,drivePower:current.drive,weaponPower:current.guns,shieldPower:current.shield,
      shieldSector:current.focus+1,fireControl:current.trigger,fireAt:current.second},
    recent
  };
}

const transcriptSchema={type:'object',properties:{transcript:{type:'string'}},required:['transcript'],additionalProperties:false};
const conditional=/\b(?:if|unless|until|when)\b/i;

export function exactChromeDirective(text:string,address:Context){
  // These phrases depend on the engagement state, even if they begin with an exact verb such as “face”.
  if(conditional.test(text)||/\b(?:nearest|closest|farthest|furthest)\b/i.test(text))return null;
  return directInstruction(text,address);
}

export class ChromeBridge extends ChromeModel {
  constructor(api:LanguageModelAPI|undefined,changed:(status:ModelStatus)=>void){
    super(api,changed,'You assist the player in a fictional spaceship game. Transcribe audio verbatim when asked. Translate directives when asked for orders. In a crew conversation, speak as the addressed officer. Always use the requested JSON format.',true);
  }
  async converse(station:CrewStation,facts:CrewBriefing,question:string,history:{who:string;text:string}[],signal:AbortSignal){
    const prompt=['You are the '+crewRoles[station]+' aboard '+facts.ship+'. Your captain is speaking to you in person.',
      'Answer their latest question in character, in one or two conversational sentences. Use the supplied instrument readings for facts. Fleet lists friendlies. Contacts lists hostiles. Never invent ship names, reports, radio replies or game events. If the readings do not answer a factual question, say so. Refer back to the conversation when appropriate.',
      'This is a conversation only. Never claim to have changed an order or resolved a turn. If asked to carry out an order, direct the captain to Fleet orders.',
      JSON.stringify({instruments:facts,conversation:history.slice(-6),captain:question})].join('\n');
    const raw=await this.prompt(prompt,{type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false},signal);
    const answer:unknown=JSON.parse(raw)?.reply;
    if(typeof answer!=='string'||!answer.trim()||answer.length>900)throw Error('No reply from the officer.');
    return answer.trim();
  }
  private async translate(context:ReturnType<typeof directiveContext>,signal:AbortSignal){
    const {utterance,...briefing}=context;
    const prompt=[bridgeInstructions,'Reference data about the game before the instruction:',JSON.stringify(briefing),
      'Translate every requested change in order. Use the listed ranges for relative contacts. Copy the numbers the player gives. Ask for clarification if a condition cannot be expressed by a supported order. Leave unrelated draft values alone.',
      JSON.stringify(utterance)].join('\n');
    const reply=await this.prompt(prompt,bridgeSchema,signal);
    return readBridgeReply(JSON.parse(reply));
  }
  async interpret(state:State,side:Side,draft:Orders,address:Context,utterance:string,recent:{who:string;text:string}[],signal:AbortSignal){
    const parts=conditional.test(utterance)?[utterance]:bridgeClauses(utterance);
    const orders:Instruction[]=[];
    for(let i=0;i<parts.length;i++){
      const start=i;
      let phrase=parts[i],actions=exactChromeDirective(phrase,address);
      if(!actions){
        // Keep natural phrases together, while preserving explicit bridge commands in their original position.
        while(i+1<parts.length&&!exactChromeDirective(parts[i+1],address))phrase+=' and '+parts[++i];
        if(start===0&&i===parts.length-1)phrase=utterance;
        const answer=await this.translate(directiveContext(state,side,draft,address,phrase,recent),signal);
        if(!answer.orders.length)return answer;
        actions=answer.orders;
      }
      orders.push(...actions);
      if(orders.length>12)throw Error('Please split that transmission into shorter directives.');
      if(i+1<parts.length){
        const staged=applyInstructions(state,side,draft,address,actions);
        draft=staged.orders;address=staged.context;
      }
    }
    return {orders,question:undefined};
  }
  async transcribe(audio:Blob,signal:AbortSignal){
    const reply=await this.prompt([{role:'user',content:[
      {type:'text',value:'Transcribe this English microphone recording verbatim. Preserve numbers and negation. Return an empty transcript for silence or unintelligible speech.'},
      {type:'audio',value:audio}
    ]}],transcriptSchema,signal);
    const text=JSON.parse(reply)?.transcript;
    if(typeof text!=='string'||!text.trim())throw Error('No speech recognized. Try again or type the order.');
    if(text.trim().length>550)throw Error('Please break that transmission into shorter orders.');
    return text.trim();
  }
}
