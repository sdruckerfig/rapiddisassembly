import {execFileSync} from 'node:child_process';
import {readdirSync,readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const root='public/hulls';
const temp=mkdtempSync(path.join(tmpdir(),'cosmic-hulls-'));
try{
  for (const name of readdirSync(root).filter(f=>f.endsWith('.glb'))){
    const target=path.join(root,name),packed=path.join(temp,name);
    execFileSync(process.execPath,['node_modules/gltfpack/cli.js','-cc','-ce','ext','-kn','-km','-noq','-tr','-i',target,'-o',packed]);
    const bytes=readFileSync(packed),jsonSize=bytes.readUInt32LE(12);
    const gltf=JSON.parse(bytes.subarray(20,20+jsonSize));
    const color=gltf.textures.find(texture=>gltf.images[texture.source]?.uri==='flight-plating.jpg');
    if(color){
      const source=gltf.images.push({uri:'flight-plating.ktx2',mimeType:'image/ktx2'})-1;
      color.extensions={...color.extensions,KHR_texture_basisu:{source}};
      gltf.extensionsUsed=[...new Set([...gltf.extensionsUsed,'KHR_texture_basisu'])];
    }
    const json=Buffer.from(JSON.stringify(gltf));
    const padded=Buffer.alloc(Math.ceil(json.length/4)*4,32);json.copy(padded);
    const header=Buffer.from(bytes.subarray(0,20));
    header.writeUInt32LE(bytes.length-jsonSize+padded.length,8);header.writeUInt32LE(padded.length,12);
    writeFileSync(target,Buffer.concat([header,padded,bytes.subarray(20+jsonSize)]));
  }
}finally{rmSync(temp,{recursive:true,force:true});}
