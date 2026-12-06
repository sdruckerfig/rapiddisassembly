import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_texture_basisu';
import '@babylonjs/core/Materials/Textures/Loaders/ktxTextureLoader';
import {MeshoptCompression} from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import {KhronosTextureContainer2} from '@babylonjs/core/Misc/khronosTextureContainer2';
MeshoptCompression.Configuration.decoder.url='/codecs/meshopt_decoder.js';
const asset=(name:string)=>new URL('/codecs/'+name,location.href).href;
Object.assign(KhronosTextureContainer2.URLConfig,{
  jsDecoderModule:asset('babylon.ktx2Decoder.js'),
  jsMSCTranscoder:asset('msc_basis_transcoder.js'),wasmMSCTranscoder:asset('msc_basis_transcoder.wasm')
});
