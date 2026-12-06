function wave(blocks:Float32Array[],rate:number){
  const n=blocks.reduce((sum,b)=>sum+b.length,0),samples=new Float32Array(n);
  let offset=0;for(const b of blocks){samples.set(b,offset);offset+=b.length;}
  const count=Math.floor(n*16000/rate),buffer=new ArrayBuffer(44+2*count),view=new DataView(buffer);
  const label=(at:number,text:string)=>{for(let i=0;i<text.length;i++)view.setUint8(at+i,text.charCodeAt(i));};
  label(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);label(8,'WAVEfmt ');view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);label(36,'data');view.setUint32(40,count*2,true);
  for(let i=0;i<count;i++){const a=Math.floor(i*rate/16000),b=Math.max(a+1,Math.floor((i+1)*rate/16000));let sum=0;
    for(let j=a;j<b;j++)sum+=samples[j];view.setInt16(44+i*2,Math.max(-1,Math.min(1,sum/(b-a)))*32767,true);}
  return new Blob([buffer],{type:'audio/wav'});
}
export async function listen(finish:(audio:Blob|null)=>void){
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}});
  let context:AudioContext|undefined,timer:ReturnType<typeof setTimeout>|undefined,closed=false;
  const close=()=>{stream.getTracks().forEach(t=>t.stop());clearTimeout(timer);void context?.close();};
  try{
    context=new AudioContext();await context.audioWorklet.addModule('/voice-capture.js');await context.resume();
    const rate=context.sampleRate,source=context.createMediaStreamSource(stream),node=new AudioWorkletNode(context,'bridge-microphone'),mute=context.createGain();
    mute.gain.value=0;source.connect(node).connect(mute).connect(context.destination);
    const blocks:Float32Array[]=[],began=performance.now();let lastVoice=0;
    const stop=(cancel=false)=>{if(closed)return;closed=true;node.port.onmessage=null;close();finish(cancel||!lastVoice?null:wave(blocks,rate));};
    node.port.onmessage=e=>{if(closed)return;const b=e.data as Float32Array;blocks.push(b);
      let sq=0;for(const v of b)sq+=v*v;const now=performance.now();if(Math.sqrt(sq/b.length)>.009)lastVoice=now;
      if(lastVoice&&now-lastVoice>1450||!lastVoice&&now-began>7500)stop();};
    timer=setTimeout(()=>stop(),30000);return stop;
  }catch(err){close();throw err;}
}
