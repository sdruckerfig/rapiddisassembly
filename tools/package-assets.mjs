import {readdir,readFile,writeFile,cp,rm} from 'node:fs/promises';
import path from 'node:path';
import {brotliCompressSync,gzipSync,constants} from 'node:zlib';
async function compress(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const p=path.join(dir,entry.name);
    if(entry.isDirectory()){await compress(p);continue;}
    if(!/\.(?:m?js|css|svg|html|glb)$/.test(p)&&!/^ort-wasm-.*\.wasm$/.test(entry.name))continue;
    const original=await readFile(p);
    if(original.length<1024)continue;
    const data=brotliCompressSync(original,{params:{[constants.BROTLI_PARAM_QUALITY]:5}});
    if(data.length<original.length*.9){await writeFile(p+'.br',data);await writeFile(p+'.gz',gzipSync(original,{level:6}));}
  }
}
const pages=process.argv.includes('--pages');
const output=pages?'dist-pages':'dist';
await rm(path.join(output,'.DS_Store'),{force:true});
await cp('node_modules/@babylonjs/core/assets/meshopt',path.join(output,'codecs'),{recursive:true});
await cp('node_modules/@babylonjs/core/assets/glslang',path.join(output,'codecs/glslang'),{recursive:true});
await cp('node_modules/@babylonjs/core/assets/twgsl',path.join(output,'codecs/twgsl'),{recursive:true});
await cp('node_modules/babylonjs-ktx2decoder/babylon.ktx2Decoder.js',path.join(output,'codecs/babylon.ktx2Decoder.js'));
await cp('node_modules/@fontsource-variable/orbitron/LICENSE',path.join(output,'licenses/orbitron.txt'));
await cp('node_modules/@fontsource-variable/ibm-plex-sans/LICENSE',path.join(output,'licenses/ibm-plex-sans.txt'));
await cp('node_modules/@fontsource/ibm-plex-mono/LICENSE',path.join(output,'licenses/ibm-plex-mono.txt'));
await cp('node_modules/phonemizer/LICENSE',path.join(output,'licenses/phonemizer.txt'));
if(!pages)await compress(output);
