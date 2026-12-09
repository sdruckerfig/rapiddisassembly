import {budgets,captainPrompt,cleanTransmission,fleetCandidates,reserveTaunt} from '../game/captain.ts';
import type {CaptainSettings,CaptainTurn} from '../game/captain.ts';
import {active,validOrders} from '../game/state.ts';
import type {Orders,Replay,Skill,State} from '../game/state.ts';

import {ChromeModel} from './chrome-model.ts';
import type {LanguageModelAPI,ModelStatus} from './chrome-model.ts';

const randomness=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;

export class ChromeCaptain extends ChromeModel {
  constructor(api:LanguageModelAPI|undefined,changed:(status:ModelStatus)=>void){
    super(api,changed,'Play the Sable captain in Rapid Disassembly, a fictional spaceship game. Choose a legal game plan from the supplied menu. Return the requested JSON.');
  }
  async choose(state:State,skill:Skill,options:CaptainSettings,last?:Replay,random=randomness,deadlineMs=budgets[options.effort].seconds*1000):Promise<{orders:Orders;captain:CaptainTurn}>{
    const cards=fleetCandidates(state,skill,options.effort);
    if(!cards.length)throw Error('No legal fleet plan is available.');
    const total=cards.reduce((n,c)=>n+c.weight,0);
    let draw=random()*total;
    let card=cards.find(c=>(draw-=c.weight)<0)??cards[0];
    let source:CaptainTurn['source']='reserve',line:string|undefined;
    if(this.status.phase==='starting'||this.status.phase==='ready'){
      const properties:Record<string,object>={plan:{type:'string',enum:cards.map(c=>c.id)}};
      if(options.radio)properties.transmission={type:'string'};
      const schema={type:'object',properties,required:Object.keys(properties),additionalProperties:false};
      try{
        const reply=await this.prompt(captainPrompt(state,skill,cards,options.radio,last,card.id),schema,AbortSignal.timeout(deadlineMs));
        const answer=JSON.parse(reply);
        const chosen=cards.find(c=>c.id===answer?.plan);
        if(chosen&&validOrders(state,1,chosen.orders)){
          card=chosen;source='chrome';line=cleanTransmission(answer.transmission);
        }
      }catch{/* The already selected reserve plan takes this turn. */}
    }
    const captain:CaptainTurn={source,plan:card.id,effort:options.effort,skill};
    const sender=active(state,1)[0];
    if(options.radio&&sender){
      const text=line&&line!==last?.captain?.radio?.text?line:reserveTaunt(state,last,random());
      captain.radio={from:sender.id,text};
    }
    return {orders:card.orders,captain};
  }
}
