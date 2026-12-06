import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream,existsSync} from 'node:fs';
import {mkdir,rename,rm} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const directory=fileURLToPath(new URL('../.data/voice/',import.meta.url));
const models=[
  ['ggerganov/whisper.cpp','ggml-base.en-q5_1.bin','4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f'],
  ['Qwen/Qwen2.5-1.5B-Instruct-GGUF','qwen2.5-1.5b-instruct-q4_k_m.gguf','6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e']
];
async function digest(file){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');}
await mkdir(directory,{recursive:true});
await Promise.all(models.map(async ([repo,name,expected])=>{
  const file=path.join(directory,name),partial=file+'.'+process.pid+'.partial';
  if(existsSync(file)&&await digest(file)===expected)return;
  try{
    const res=await fetch('https://huggingface.co/'+repo+'/resolve/main/'+name+'?download=true');
    if(!res.ok||!res.body)throw Error(name+' download failed: '+res.status);
    await pipeline(Readable.fromWeb(res.body),createWriteStream(partial));
    if(await digest(partial)!==expected)throw Error(name+' checksum mismatch.');
    await rename(partial,file);console.log('Verified '+name);
  }finally{await rm(partial,{force:true});}
}));
