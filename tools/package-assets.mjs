import {readdir,readFile,writeFile,cp} from 'node:fs/promises';
import path from 'node:path';
import {brotliCompressSync,gzipSync,constants} from 'node:zlib';
async function compress(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const p=path.join(dir,entry.name);
    if(entry.isDirectory()){await compress(p);continue;}
    if(!/\.(?:js|css|svg|html|glb)$/.test(p)&&!/^flite-.*\.wasm$/.test(entry.name))continue;
    const original=await readFile(p);
    if(original.length<1024)continue;
    const data=brotliCompressSync(original,{params:{[constants.BROTLI_PARAM_QUALITY]:5}});
    if(data.length<original.length*.9){await writeFile(p+'.br',data);await writeFile(p+'.gz',gzipSync(original,{level:6}));}
  }
}
await cp('node_modules/@babylonjs/core/assets/meshopt','dist/codecs',{recursive:true});
await cp('node_modules/@babylonjs/core/assets/glslang','dist/codecs/glslang',{recursive:true});
await cp('node_modules/@babylonjs/core/assets/twgsl','dist/codecs/twgsl',{recursive:true});
await cp('node_modules/babylonjs-ktx2decoder/babylon.ktx2Decoder.js','dist/codecs/babylon.ktx2Decoder.js');
await cp('node_modules/@fontsource-variable/orbitron/LICENSE','dist/licenses/orbitron.txt');
await cp('node_modules/@fontsource-variable/ibm-plex-sans/LICENSE','dist/licenses/ibm-plex-sans.txt');
await cp('node_modules/@fontsource/ibm-plex-mono/LICENSE','dist/licenses/ibm-plex-mono.txt');
await cp('node_modules/@echogarden/flite-wasi/COPYING','dist/licenses/flite.txt');
await cp('node_modules/@bjorn3/browser_wasi_shim/LICENSE-MIT','dist/licenses/browser-wasi-shim.txt');
await compress('dist');
