type Availability='unavailable'|'downloadable'|'downloading'|'available';
type Input=string|{role:'user';content:({type:'text';value:string}|{type:'audio';value:Blob})[]}[];
interface LanguageOptions {
  expectedInputs:({type:'text';languages:string[]}|{type:'audio'})[];
  expectedOutputs:{type:'text';languages:string[]}[];
}
interface ModelSession {
  clone(options:{signal:AbortSignal}):Promise<ModelSession>;
  prompt(input:Input,options:{signal:AbortSignal;responseConstraint:object}):Promise<string>;
  destroy():void;
}
export interface LanguageModelAPI {
  availability(options:LanguageOptions):Promise<Availability>;
  create(options:LanguageOptions&{signal:AbortSignal;initialPrompts:{role:'system';content:string}[];
    monitor:(monitor:{addEventListener:(name:'downloadprogress',fn:(event:ProgressEvent)=>void)=>void})=>void}):Promise<ModelSession>;
}
export type ModelStatus={phase:'checking'|'unavailable'|'downloadable'|'available'|'starting'|'ready'|'error';progress?:number};
const english:LanguageOptions={expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]};
const withAudio:LanguageOptions={...english,expectedInputs:[...english.expectedInputs,{type:'audio'}]};

export function browserLanguageModel(){
  return window.isSecureContext?(window as Window&{LanguageModel?:LanguageModelAPI}).LanguageModel:undefined;
}

// Chrome can finish a native request after its caller has cancelled it.
function bounded<T>(task:Promise<T>,signal:AbortSignal,late?:(value:T)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason);
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
    task.then(value=>{if(signal.aborted)late?.(value);else resolve(value);},reject)
      .finally(()=>signal.removeEventListener('abort',abort));
  });
}

export class ChromeModel {
  status:ModelStatus={phase:'checking'};
  private api:LanguageModelAPI|undefined;
  private changed:(status:ModelStatus)=>void;
  private system:string;
  private allowAudio:boolean;
  private options=english;
  private life?:AbortController;
  private base?:ModelSession;
  private warm?:Promise<ModelSession|undefined>;
  private availability:Availability='unavailable';
  private generation=0;

  constructor(api:LanguageModelAPI|undefined,changed:(status:ModelStatus)=>void,system:string,allowAudio=false){
    this.api=api;this.changed=changed;this.system=system;this.allowAudio=allowAudio;
  }
  get supportsAudio(){return this.options===withAudio;}
  private report(status:ModelStatus){this.status=status;this.changed(status);}
  private idleStatus():ModelStatus {
    if(this.availability==='available')return {phase:'available'};
    return {phase:this.availability==='unavailable'?'unavailable':'downloadable'};
  }
  async inspect(){
    const generation=++this.generation;
    for(const options of this.allowAudio?[withAudio,english]:[english]){
      let availability:Availability='unavailable';
      try{availability=await this.api?.availability(options)??'unavailable';}catch{/* Unsupported inputs or site policy. */}
      if(generation!==this.generation||this.life)return;
      if(availability==='unavailable')continue;
      this.options=options;this.availability=availability;this.report(this.idleStatus());return;
    }
    this.options=english;this.availability='unavailable';this.report(this.idleStatus());
  }
  prepare(userGesture:boolean){
    if(!this.api||this.life||this.availability==='unavailable'||(!userGesture&&this.availability!=='available'))return;
    const api=this.api,life=this.life=new AbortController();
    this.report({phase:'starting'});
    this.warm=(async()=>{
      try{
        const session=await api.create({...this.options,signal:life.signal,
          initialPrompts:[{role:'system',content:this.system}],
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
  async prompt(input:Input,schema:object,caller:AbortSignal){
    const life=this.life;
    if(!life||!this.warm)throw Error('The Chrome model is not ready.');
    const signal=AbortSignal.any([life.signal,caller]);
    let session:ModelSession|undefined;
    try{
      const base=await bounded(this.warm,signal);
      if(!base)throw Error('Chrome could not start its model.');
      signal.throwIfAborted();
      session=await bounded(base.clone({signal}),signal,late=>late.destroy());
      return await bounded(session.prompt(input,{responseConstraint:schema,signal}),signal);
    }catch(error){
      if(this.life===life&&!signal.aborted&&error instanceof Error&&error.name==='InvalidStateError'){
        this.release();this.report({phase:'error'});
      }
      throw error;
    }finally{session?.destroy();}
  }
  release(){
    if(!this.life&&!this.base)return;
    const life=this.life;this.life=undefined;life?.abort();
    this.base?.destroy();this.base=undefined;this.warm=undefined;
    this.report(this.idleStatus());
  }
}
