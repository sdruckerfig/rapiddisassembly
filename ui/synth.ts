const noiseBuffers=new WeakMap<BaseAudioContext,AudioBuffer>();
export const freq=(midi:number)=>440*2**((midi-69)/12);
export function note(out:GainNode,type:OscillatorType|{wave:PeriodicWave},start:number,length:number,pitch:number,volume:number,attack=.02,endPitch=pitch){
  const ctx=out.context as AudioContext,osc=ctx.createOscillator(),env=ctx.createGain();
  if(typeof type==='string')osc.type=type;
  else osc.setPeriodicWave(type.wave);
  osc.frequency.setValueAtTime(pitch,start);osc.frequency.exponentialRampToValueAtTime(Math.max(15,endPitch),start+length);
  env.gain.setValueAtTime(.0001,start);env.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),start+Math.min(attack,length*.42));
  env.gain.exponentialRampToValueAtTime(.0001,start+length);osc.connect(env).connect(out);osc.start(start);osc.stop(start+length+.015);
  osc.onended=()=>{osc.disconnect();env.disconnect();};
}
export function noise(out:GainNode,start:number,length:number,cutoff:number,volume:number){
  const ctx=out.context;
  let noiseBuffer=noiseBuffers.get(ctx);
  if(!noiseBuffer){noiseBuffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);noiseBuffers.set(ctx,noiseBuffer);const a=noiseBuffer.getChannelData(0);let n=3098;
    for(let i=0;i<a.length;i++){n=(Math.imul(n,1664525)+1013904223)>>>0;a[i]=n/2147483648-1;}}
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain();source.buffer=noiseBuffer;
  filter.type='lowpass';filter.frequency.setValueAtTime(cutoff,start);filter.frequency.exponentialRampToValueAtTime(70,start+length);
  env.gain.setValueAtTime(volume,start);env.gain.exponentialRampToValueAtTime(.0001,start+length);
  source.connect(filter).connect(env).connect(out);source.start(start);source.stop(start+length);
  source.onended=()=>{source.disconnect();filter.disconnect();env.disconnect();};
}
