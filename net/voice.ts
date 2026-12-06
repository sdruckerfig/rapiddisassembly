import type {IncomingMessage,ServerResponse} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,writeFile,access} from 'node:fs/promises';
import {constants,existsSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readbackRequest} from './readback.ts';
import {verbs} from '../game/bridge.ts';

const run=promisify(execFile),dir=process.env.VOICE_MODEL_DIR??fileURLToPath(new URL('../.data/voice/',import.meta.url));
const speech=path.join(dir,'ggml-base.en-q5_1.bin'),language=path.join(dir,'qwen2.5-1.5b-instruct-q4_k_m.gguf');
async function binary(name:string){
  for(const folder of (process.env.PATH??'').split(path.delimiter)){
    const candidate=path.join(folder,name);
    try{await access(candidate,constants.X_OK);return candidate;}catch{/* try next folder */}
  }
}
const whisper=binary('whisper-cli'),llama=binary('llama-completion');
const schema={type:'object',properties:{orders:{type:'array',maxItems:12,items:{type:'object',properties:{
  action:{enum:verbs},x:{type:'number'},y:{type:'number'},ship:{type:'string'},target:{type:'string'},at:{type:'number'},value:{type:'number'},mount:{type:'string'}
},required:['action'],additionalProperties:false}},question:{type:'string'}},required:['orders'],additionalProperties:false};
const instructions=`Translate a command in a fictional turn-based space board game to JSON orders. Current selected ship is implicit. Resolve names to listed ship IDs. ship="fleet" applies to all friendly ships. Omit unneeded fields. Use question with an empty orders array if unclear, an unsupported request, or ambiguous. Never invent contacts or commit a turn. A turn is 16 seconds. For negative instructions respect negation. "Don't fire" = hold. action burn value = duration in seconds and at = start time; throttle value = percent. face/target/retrograde target = contact ID. heading value = degrees. course x and y = absolute tactical coordinates in meters. Only emit course when both axes were given. fire at = firing second (1..16), mount = letter or weapon type, target = hostile ID. focus value = shield sector (1..8). shields/weapons/engines value = number of power units. Only emit actions that the player requested. For "close on" or "get closer" face the contact and burn for 4 seconds. Defensive posture may reinforce the exposed sector or increase shield power. Report uncertainty by asking one specific question. Interpret short corrections in the context of the prior conversation.
Example: "Set course to 112 by 23" -> {"orders":[{"action":"course","x":112,"y":23}]}
Example: "Turn toward Vesper and burn for four seconds at half throttle" -> {"orders":[{"action":"face","target":"R1"},{"action":"throttle","value":50},{"action":"burn","value":4}]}
Example: "Keep drifting and hold your fire" -> {"orders":[{"action":"coast"},{"action":"hold"}]}
Example: "How about that other one?" -> {"orders":[],"question":"Which ship do you mean?"}`;
async function input(req:IncomingMessage,limit:number){
  const chunks:Buffer[]=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('Request is too large.');chunks.push(Buffer.from(chunk));}
  return Buffer.concat(chunks);
}
let activeSpeech=0,activeLanguage=0;
export async function voiceRequest(req:IncomingMessage,res:ServerResponse,route:string){
  const json=(code:number,value:unknown)=>res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value));
  const speechBin=await whisper,languageBin=await llama;
  if(route==='/voice/status'&&req.method==='GET'){json(200,{readback:!!process.env.ELEVENLABS_API_KEY,speech:!!speechBin&&existsSync(speech),language:!!languageBin&&existsSync(language)});return;}
  if(req.method!=='POST'||!['/voice/transcribe','/voice/interpret','/voice/readback'].includes(route)){json(405,{error:'Unsupported voice request.'});return;}
  if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host&&req.headers.origin!=='https://'+req.headers.host){json(403,{error:'Use the game origin.'});return;}
  if(route==='/voice/readback'){await readbackRequest(req,res,()=>input(req,16384));return;}
  const transcribe=route.endsWith('transcribe');
  if(transcribe?!speechBin||!existsSync(speech):!languageBin||!existsSync(language)){json(503,{error:'Local bridge model unavailable.'});return;}
  if(transcribe?activeSpeech>=2:activeLanguage>=2){json(429,{error:'Bridge busy. Try again shortly.'});return;}
  if(transcribe)activeSpeech++;else activeLanguage++;
  let tmp:string|undefined;
  try{
    const bytes=await input(req,transcribe?16000*2*32+44:16384);tmp=await mkdtemp(path.join(os.tmpdir(),'gravitaph-comms-'));
    if(transcribe){
      if(bytes.length<1000||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,16)!=='WAVEfmt '||bytes.readUInt32LE(16)!==16||
        bytes.readUInt16LE(20)!==1||bytes.readUInt16LE(22)!==1||bytes.readUInt32LE(24)!==16000||bytes.readUInt16LE(34)!==16||
        bytes.toString('ascii',36,40)!=='data'||bytes.readUInt32LE(40)!==bytes.length-44)throw Error('Record mono 16 kHz PCM audio.');
      const wav=path.join(tmp,'utterance.wav'),out=path.join(tmp,'words');await writeFile(wav,bytes);
      await run(speechBin!,['-m',speech,'-f',wav,'-l','en','-t','4','-ng','-np','-otxt','-of',out],{timeout:40000,maxBuffer:256000});
      json(200,{text:(await readFile(out+'.txt','utf8')).trim()});return;
    }
    const context=JSON.parse(bytes.toString());
    if(typeof context.utterance!=='string'||context.utterance.length>550||!context.utterance.trim())throw Error('Give a short bridge command.');
    const prompt='<|im_start|>system\n'+instructions+'<|im_end|>\n<|im_start|>user\n'+JSON.stringify(context).replace(/[<>|]/g,' ')+'<|im_end|>\n<|im_start|>assistant\n';
    const file=path.join(tmp,'command.txt');await writeFile(file,prompt);
    const {stdout}=await run(languageBin!,['-m',language,'-f',file,'--no-conversation','--no-display-prompt','--no-warmup','--temp','0','-c','3072','-n','340','-t','4','--json-schema',JSON.stringify(schema)],{timeout:45000,maxBuffer:256000});
    const start=stdout.indexOf('{'),end=stdout.lastIndexOf('}');if(start<0||end<start)throw Error('Try naming the ship and the requested maneuver.');
    const result=JSON.parse(stdout.slice(start,end+1));json(200,result);
  }catch(err){const message=err instanceof Error?err.message:'Bridge request failed.';
    json(400,{error:message.length>180?'The bridge could not interpret that transmission. Try a shorter command.':message});}
  finally{if(transcribe)activeSpeech--;else activeLanguage--;if(tmp)await rm(tmp,{recursive:true,force:true});}
}
