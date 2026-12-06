import {budgets,captainPrompt,cleanTransmission,fleetCandidates,reserveTaunt} from '../game/captain.ts';
import type {CaptainSettings,CaptainTurn} from '../game/captain.ts';
import {active,validOrders} from '../game/state.ts';
import type {Orders,Replay,Skill,State} from '../game/state.ts';

type Availability='unavailable'|'downloadable'|'downloading'|'available';
type LanguageOptions={expectedInputs:{type:'text';languages:string[]}[];expectedOutputs:{type:'text';languages:string[]}[]};
interface ModelSession {
  clone(options:{signal:AbortSignal}):Promise<ModelSession>;
  prompt(text:string,options:{signal:AbortSignal;responseConstraint:object}):Promise<string>;
  destroy():void;
}
export interface LanguageModelAPI {
  availability(options:LanguageOptions):Promise<Availability>;
  create(options:LanguageOptions&{signal:AbortSignal;initialPrompts:{role:'system';content:string}[];
    monitor:(monitor:{addEventListener:(name:'downloadprogress',fn:(event:ProgressEvent)=>void)=>void})=>void}):Promise<ModelSession>;
}
export type ModelStatus={phase:'checking'|'unavailable'|'downloadable'|'available'|'starting'|'ready'|'error';progress?:number};
const english:LanguageOptions={expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]};

export function browserLanguageModel(){
  return window.isSecureContext?(window as Window&{LanguageModel?:LanguageModelAPI}).LanguageModel:undefined;
}

// Some implementations finish a native request after cancellation. Enforce the turn
// deadline in JavaScript too, and destroy any clone that arrives after that deadline.
function bounded<T>(task:Promise<T>,signal:AbortSignal,late?:(value:T)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason);
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
    task.then(value=>{if(signal.aborted)late?.(value);else resolve(value);},reject)
      .finally(()=>signal.removeEventListener('abort',abort));
  });
}
const randomness=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;

export class ChromeCaptain {
  api:LanguageModelAPI|undefined;
  changed:(status:ModelStatus)=>void;
  status:ModelStatus={phase:'checking'};
  private life?:AbortController;
  private base?:ModelSession;
  private warm?:Promise<ModelSession|undefined>;
  private availability:Availability='unavailable';
  private generation=0;

  constructor(api:LanguageModelAPI|undefined,changed:(status:ModelStatus)=>void){
    this.api=api;this.changed=changed;
  }
  private report(status:ModelStatus){this.status=status;this.changed(status);}
  private idleStatus():ModelStatus {
    if(this.availability==='available')return {phase:'available'};
    return {phase:this.availability==='unavailable'?'unavailable':'downloadable'};
  }
  async inspect(){
    const generation=++this.generation;
    let availability:Availability='unavailable';
    try{availability=await this.api?.availability(english)??'unavailable';}catch{/* Blocked by device or site policy. */}
    if(generation!==this.generation||this.life)return;
    this.availability=availability;this.report(this.idleStatus());
  }
  prepare(userGesture:boolean){
    if(!this.api||this.life||this.availability==='unavailable'||(!userGesture&&this.availability!=='available'))return;
    const api=this.api,life=this.life=new AbortController();
    this.report({phase:'starting'});
    this.warm=(async()=>{
      try{
        const session=await api.create({...english,signal:life.signal,
          initialPrompts:[{role:'system',content:'Play the Sable captain in Rapid Disassembly, a fictional spaceship game. Choose a legal game plan from the supplied menu. Return the requested JSON.'}],
          monitor:monitor=>monitor.addEventListener('downloadprogress',e=>{
            if(this.life===life&&e.total>0)this.report({phase:'starting',progress:Math.round(100*e.loaded/e.total)});
          })});
        if(this.life!==life){session.destroy();return;}
        this.availability='available';this.base=session;this.report({phase:'ready'});return session;
      }catch{
        if(this.life===life){this.life=undefined;this.report({phase:'error'});}
      }
    })();
  }
  release(){
    if(!this.life&&!this.base)return;
    const life=this.life;this.life=undefined;life?.abort();
    this.base?.destroy();this.base=undefined;this.warm=undefined;
    this.report(this.idleStatus());
  }
  async choose(state:State,skill:Skill,options:CaptainSettings,last?:Replay,random=randomness,deadlineMs=budgets[options.effort].seconds*1000):Promise<{orders:Orders;captain:CaptainTurn}>{
    const cards=fleetCandidates(state,skill,options.effort);
    if(!cards.length)throw Error('No legal fleet plan is available.');
    const total=cards.reduce((n,c)=>n+c.weight,0);
    let draw=random()*total;
    let card=cards.find(c=>(draw-=c.weight)<0)??cards[0];
    let source:CaptainTurn['source']='reserve',line:string|undefined;
    const life=this.life,warm=this.warm;
    if(life&&warm){
      const timer=new AbortController(),signal=AbortSignal.any([life.signal,timer.signal]);
      const timeout=setTimeout(()=>timer.abort(),deadlineMs);
      let session:ModelSession|undefined;
      try{
        const base=await bounded(warm,signal);
        if(base){
          session=await bounded(base.clone({signal}),signal,late=>late.destroy());
          const properties:Record<string,object>={plan:{type:'string',enum:cards.map(c=>c.id)}};
          if(options.radio)properties.transmission={type:'string'};
          const schema={type:'object',properties,required:Object.keys(properties),additionalProperties:false};
          const reply=await bounded(session.prompt(captainPrompt(state,skill,cards,options.radio,last,card.id),{responseConstraint:schema,signal}),signal);
          const answer=JSON.parse(reply);
          const chosen=cards.find(c=>c.id===answer?.plan);
          if(chosen&&validOrders(state,1,chosen.orders)){
            card=chosen;source='chrome';line=cleanTransmission(answer.transmission);
          }
        }
      }catch(error){
        if(!signal.aborted&&error instanceof Error&&error.name==='InvalidStateError'){
          this.release();this.report({phase:'error'});
        }
      }finally{clearTimeout(timeout);session?.destroy();}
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
