import type {Mission} from '../game/catalog.ts';

type Part={source:AudioBufferSourceNode;level:GainNode};

/** The two recordings share the same tempo, phrase length and downbeat. */
export class MissionScore {
  private mission?:Mission;
  private request?:AbortController;
  private parts:Part[]=[];
  private action=false;
  private retryAfter=0;

  private readonly context:AudioContext;
  private readonly output:GainNode;
  constructor(context:AudioContext,output:GainNode){
    this.context=context;
    this.output=output;
  }

  select(mission:Mission){
    if(this.mission===mission&&(this.request||this.parts.length||Date.now()<this.retryAfter))return;
    this.stop();
    this.mission=mission;
    const request=new AbortController();
    this.request=request;
    const load=async(part:string)=>{
      const response=await fetch('/music/'+mission+'-'+part+'.ogg',{signal:request.signal});
      if(!response.ok)throw Error('Could not load '+mission+' score');
      return this.context.decodeAudioData(await response.arrayBuffer());
    };
    void Promise.all([load('watch'),load('action')]).then(buffers=>{
      if(request.signal.aborted)return;
      const start=this.context.currentTime+.025;
      this.parts=buffers.map((buffer,index)=>{
        const source=this.context.createBufferSource(),level=this.context.createGain();
        source.buffer=buffer;source.loop=true;
        level.gain.value=0;
        level.gain.setTargetAtTime(index===Number(this.action)?1:0,start,.14);
        source.connect(level).connect(this.output);source.start(start);
        return {source,level};
      });
    }).catch(()=>{
      if(!request.signal.aborted)this.retryAfter=Date.now()+5000;
    }).finally(()=>{if(this.request===request)this.request=undefined;});
  }

  combat(on:boolean){
    this.action=on;
    this.parts.forEach(({level},index)=>{
      level.gain.setTargetAtTime(index===Number(on)?1:0,this.context.currentTime,on?.12:.3);
    });
  }

  stop(){
    this.request?.abort();this.request=undefined;
    for(const {source,level} of this.parts){
      const time=this.context.currentTime;
      level.gain.setTargetAtTime(0,time,.035);
      source.onended=()=>{source.disconnect();level.disconnect();};
      source.stop(time+.2);
    }
    this.parts=[];this.mission=undefined;this.retryAfter=0;
  }
}
