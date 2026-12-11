import {Tensor} from 'onnxruntime-web/wasm';
import type {InferenceSession} from 'onnxruntime-web/wasm';
import {phonemize} from 'phonemizer';
import type {ReadbackStation} from '../game/bridge.ts';
import {spokenText} from './spoken-text.ts';

export type VoiceRole=ReadbackStation|'rival';
export const voiceCast:Record<VoiceRole,{name:string;speed:number}>={
  navigator:{name:'luna',speed:.8},
  power:{name:'bruno',speed:.8},
  weapons:{name:'leo',speed:.8},
  comms:{name:'bella',speed:.8},
  rival:{name:'hugo',speed:.9},
  bridge:{name:'rosie',speed:.8}
};
export const voiceSampleRate=24000;

// Token IDs and the length-indexed style vectors follow the KittenTTS 0.8 model format.
const vocabulary='$;:,.!?¡¿—…"«»"" ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'+
  "ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘'̩'ᵻ";
const tokens=new Map(Array.from(vocabulary,(symbol,i)=>[symbol,i]));

export function speechPhrases(text:string){
  const phrases:string[]=[];
  for(const sentence of new Intl.Segmenter('en',{granularity:'sentence'}).segment(spokenText(text))){
    let words='';
    for(const word of sentence.segment.trim().split(/\s+/)){
      if(words&&words.length+word.length>170){phrases.push(words);words='';}
      words=words?words+' '+word:word;
    }
    if(words)phrases.push(words);
  }
  return phrases;
}

export async function synthesizePhrase(session:InferenceSession,styles:Float32Array,text:string,speed:number){
  // eSpeak omits punctuation in IPA output. Keep it so questions and pauses retain their intonation.
  const parts=text.replace(/[“”]/g,'"').replace(/[’]/g,"'").split(/([,:;!?…—"]|\.(?!\d))/u);
  const phones:string[]=[];
  for(const [index,part] of parts.entries()){
    if(!part.trim())continue;
    phones.push(index%2?part:(await phonemize(part,'en-us')).join(' '));
  }
  const sequence=(phones.join(' ').match(/[\p{L}\p{N}_]+|[^\p{L}\p{N}_\s]/gu)??[]).join(' ');
  const ids=[0];
  for(const phone of sequence){const id=tokens.get(phone);if(id!==undefined)ids.push(id);}
  ids.push(10,0);
  const styleWidth=256,offset=Math.min(text.length,styles.length/styleWidth-1)*styleWidth;
  const inputs={
    input_ids:new Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),
    style:new Tensor('float32',styles.subarray(offset,offset+styleWidth),[1,styleWidth]),
    speed:new Tensor('float32',new Float32Array([speed]),[1])
  };
  const result=(await session.run(inputs))[session.outputNames[0]];
  try{
    const samples=result.data as Float32Array;
    // The published model appends 5,000 padding samples to each utterance.
    return samples.slice(0,Math.max(0,samples.length-5000));
  }finally{result.dispose();}
}
