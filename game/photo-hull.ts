// X runs stern to bow, Y keel to roof, and Z port to starboard.
export const views=['left','right','top','bottom'] as const;
export type HullView=typeof views[number];
export const lengthCells=64;
export interface PhotoHull {version:1;beam:number;height:number;solid:string;paint:string}
export interface Reference {width:number;height:number;rgba:Uint8ClampedArray}
export interface HullMesh {positions:number[];indices:number[];colors:number[];normals:number[]}

export function toBase64(bytes:Uint8Array){
  let text='';
  for(let i=0;i<bytes.length;i+=4096)text+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return btoa(text);
}
export function fromBase64(text:string){return Uint8Array.from(atob(text),c=>c.charCodeAt(0));}

export function validPhotoHull(value:unknown):value is PhotoHull{
  if(!value||typeof value!=='object')return false;
  const h=value as PhotoHull;
  const dimension=(n:number)=>Number.isInteger(n)&&n>=3&&n<=64;
  if(h.version!==1||!dimension(h.beam)||!dimension(h.height))return false;
  function encoded(s:string,bytes:number){
    return typeof s==='string'&&s.length===Math.ceil(bytes/3)*4&&/^[A-Za-z0-9+/]+={0,2}$/.test(s)
      &&(s.endsWith('==')?2:s.endsWith('=')?1:0)===(3-bytes%3)%3;
  }
  if(!encoded(h.solid,lengthCells*h.beam*h.height/8)||!encoded(h.paint,4*lengthCells*(h.height+h.beam)))return false;
  return withinSurfaceBudget(fromBase64(h.solid),h.height);
}

const bits=Uint8Array.from({length:256},(_,v)=>v.toString(2).replace(/0/g,'').length);
function withinSurfaceBudget(solid:Uint8Array,height:number){
  const row=lengthCells/8,plane=row*height;
  let faces=0;
  for(let i=0;i<solid.length;i++){
    const b=solid[i],x=i%row,y=i%plane;
    faces+=bits[b^((b<<1&255)|(x?solid[i-1]>>7:0))]+(x===row-1?b>>7:0);
    faces+=bits[b^(y>=row?solid[i-row]:0)]+(y>=plane-row?bits[b]:0);
    faces+=bits[b^(i>=plane?solid[i-plane]:0)]+(i>=solid.length-plane?bits[b]:0);
    if(faces>40000)return false;
  }
  return faces>0;
}

// Remove only background connected to the border. Enclosed light markings survive.
export function isolateReference(source:Reference,tolerance:number):Reference{
  const {width:w,height:h}=source,rgba=source.rgba.slice();
  const pixelCount=w*h,queue=new Int32Array(pixelCount),outside=new Uint8Array(pixelCount);
  let head=0,tail=0;
  const corners=[0,w-1,(h-1)*w,pixelCount-1];
  const transparent=corners.some(i=>rgba[i*4+3]<32);
  const background=[0,1,2].map(k=>corners.map(i=>rgba[i*4+k]).sort((a,b)=>a-b)[1]);
  function visit(i:number){
    if(outside[i])return;
    const p=i*4;
    if(rgba[p+3]>=64&&(transparent||Math.max(...background.map((c,k)=>Math.abs(c-rgba[p+k])))>tolerance))return;
    outside[i]=1;queue[tail++]=i;
  }
  for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}
  for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
  while(head<tail){
    const i=queue[head++];rgba[i*4+3]=0;
    if(i%w)visit(i-1);if(i%w<w-1)visit(i+1);if(i>=w)visit(i-w);if(i+w<pixelCount)visit(i+w);
  }
  let x0=w,x1=-1,y0=h,y1=-1,count=0;
  for(let i=0;i<pixelCount;i++)if(rgba[i*4+3]>=64){
    x0=Math.min(x0,i%w);x1=Math.max(x1,i%w);y0=Math.min(y0,Math.floor(i/w));y1=Math.max(y1,Math.floor(i/w));count++;
  }
  if(count<12||x1-x0<2||y1-y0<1)throw Error('No usable silhouette. Adjust background removal or choose another image.');
  const width=x1-x0+1,height=y1-y0+1,crop=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)crop.set(rgba.subarray(((y0+y)*w+x0)*4,((y0+y)*w+x1+1)*4),y*width*4);
  return {width,height,rgba:crop};
}

export function reconstructHull(refs:Record<HullView,Reference>):PhotoHull{
  const nx=lengthCells;
  function dimension(a:Reference,b:Reference){
    return Math.max(3,Math.min(64,Math.round(nx*(a.height/a.width+b.height/b.width)/2)));
  }
  const height=dimension(refs.left,refs.right),beam=dimension(refs.top,refs.bottom);
  const masks:Uint8Array[]=[],paint=new Uint8Array(4*nx*(height+beam));
  let offset=0;
  for(const view of views){
    const ref=refs[view],rows=view==='left'||view==='right'?height:beam,mask=new Uint8Array(nx*rows);
    for(let row=0;row<rows;row++)for(let x=0;x<nx;x++){
      const sx=Math.floor((x+.5)*ref.width/nx);
      // Side references have the roof at the top. Bottom sees the opposite flank.
      const sy=Math.floor(((view==='top'?row:rows-1-row)+.5)*ref.height/rows);
      const i=(sy*ref.width+sx)*4,j=row*nx+x;
      mask[j]=Number(ref.rgba[i+3]>=64);
      const rgb=(ref.rgba[i]>>3)<<11|(ref.rgba[i+1]>>2)<<5|ref.rgba[i+2]>>3;
      paint[offset+j*2]=rgb&255;paint[offset+j*2+1]=rgb>>8;
    }
    // Extend foreground colors out one pixel and beyond so edge vertices pick
    // up the hull paint even when their nearest projected pixel is transparent.
    const colored=mask.slice(),queue=new Int32Array(mask.length);let head=0,tail=0;
    for(let j=0;j<mask.length;j++)if(mask[j])queue[tail++]=j;
    while(head<tail){
      const j=queue[head++];
      for(const n of [j%nx?j-1:-1,j%nx<nx-1?j+1:-1,j-nx,j+nx]){
        if(n<0||n>=mask.length||colored[n])continue;
        colored[n]=1;queue[tail++]=n;
        paint[offset+n*2]=paint[offset+j*2];paint[offset+n*2+1]=paint[offset+j*2+1];
      }
    }
    masks.push(mask);offset+=mask.length*2;
  }
  // Intersect the opposing silhouettes. A rounded cross section between each
  // pair of outline spans preserves separate wings, booms and interior gaps.
  function spans(first:Uint8Array,second:Uint8Array,rows:number){
    const distances=new Float32Array(rows*nx).fill(2);
    for(let x=0;x<nx;x++){
      let row=0;
      while(row<rows){
        const start=row;
        while(row<rows&&first[row*nx+x]&&second[row*nx+x])row++;
        for(let j=start;j<row;j++)distances[j*nx+x]=Math.abs(2*(j+.5-start)/(row-start)-1)**3;
        row++;
      }
    }
    return distances;
  }
  const sideSpan=spans(masks[0],masks[1],height),planSpan=spans(masks[2],masks[3],beam);
  const solid=new Uint8Array(Math.ceil(nx*height*beam/8));
  let count=0;
  for(let z=0;z<beam;z++)for(let y=0;y<height;y++)for(let x=0;x<nx;x++){
    const side=y*nx+x,plan=z*nx+x;
    if(sideSpan[side]+planSpan[plan]<=1){
      const i=(z*height+y)*nx+x;solid[i>>3]|=1<<(i%8);count++;
    }
  }
  if(count<nx)throw Error('The four outlines have too little overlap. Check the bow direction and background masks.');
  if(!withinSurfaceBudget(solid,height))throw Error('The outlines are too fragmented. Trace the main hull and generate again.');
  return {version:1,beam,height,solid:toBase64(solid),paint:toBase64(paint)};
}

function volumeReader(h:PhotoHull){
  const data=fromBase64(h.solid);
  return (x:number,y:number,z:number)=>{
    if(x<0||y<0||z<0||x>=lengthCells||y>=h.height||z>=h.beam)return 0;
    const i=(z*h.height+y)*lengthCells+x;return data[i>>3]>>(i%8)&1;
  };
}

const axes=[[1,0,0],[0,1,0],[0,0,1]];
// Surface nets place one shared vertex at the mean of a cell's edge crossings.
// The padded air layer closes the bow, stern and every other boundary.
export function buildHullMesh(h:PhotoHull):HullMesh{
  const nx=lengthCells,ny=h.height,nz=h.beam,inside=volumeReader(h),paint=fromBase64(h.paint);
  const grid=new Int32Array((nx+1)*(ny+1)*(nz+1)).fill(-1);
  const cell=(x:number,y:number,z:number)=>((z+1)*(ny+1)+y+1)*(nx+1)+x+1;
  const positions:number[]=[],indices:number[]=[],normals:number[]=[],colors:number[]=[];
  const corners=new Uint8Array(8),stride=[1,nx+1,(nx+1)*(ny+1)];
  for(let z=-1;z<nz;z++)for(let y=-1;y<ny;y++)for(let x=-1;x<nx;x++){
    let filled=0;
    for(let j=0;j<8;j++){corners[j]=inside(x+(j&1),y+(j>>1&1),z+(j>>2));filled+=corners[j];}
    if(!filled||filled===8)continue;
    const sum=[0,0,0];let crossings=0;
    for(let j=0;j<8;j++)for(let a=0;a<3;a++){
      const bit=1<<a;if((j&bit)||corners[j]===corners[j|bit])continue;
      crossings++;for(let k=0;k<3;k++)sum[k]+=(j>>k&1)+axes[a][k]*.5;
    }
    const index=cell(x,y,z),v=positions.length/3;grid[index]=v;
    const origin=[x,y,z],dims=[nx,ny,nz];
    for(let k=0;k<3;k++)positions.push((origin[k]+sum[k]/crossings+.5-dims[k]/2)*6/nx);
    normals.push(0,0,0);
    for(let a=0;a<3;a++){
      if(corners[0]===corners[1<<a])continue;
      const b=stride[(a+1)%3],c=stride[(a+2)%3];
      const q=grid[index-b],r=grid[index-b-c],s=grid[index-c];
      if(corners[0])indices.push(v,q,r,v,r,s);else indices.push(v,s,r,v,r,q);
    }
  }
  if(!indices.length)throw Error('The model has no surface.');
  for(let i=0;i<indices.length;i+=3){
    const [a,b,c]=[indices[i]*3,indices[i+1]*3,indices[i+2]*3];
    const u=[0,1,2].map(k=>positions[b+k]-positions[a+k]),v=[0,1,2].map(k=>positions[c+k]-positions[a+k]);
    for(let k=0;k<3;k++){
      const j=(k+1)%3,l=(k+2)%3,n=u[j]*v[l]-u[l]*v[j];
      normals[a+k]+=n;normals[b+k]+=n;normals[c+k]+=n;
    }
  }
  const nearest=(n:number,max:number)=>Math.max(0,Math.min(max-1,Math.round(n*nx/6+max/2-.5)));
  for(let i=0;i<positions.length;i+=3){
    const mag=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;
    for(let k=0;k<3;k++)normals[i+k]/=mag;
    const x=nearest(positions[i],nx),y=nearest(positions[i+1],ny),z=nearest(positions[i+2],nz);
    const side=((normals[i+2]>0?ny:0)+y)*nx+x,plan=(2*ny+(normals[i+1]<0?nz:0)+z)*nx+x;
    const rgb=(p:number)=>{const v=paint[p*2]|paint[p*2+1]<<8;return [(v>>11)/31,(v>>5&63)/63,(v&31)/31];};
    const lateral=Math.abs(normals[i+2]),vertical=Math.abs(normals[i+1]);
    const mix=(vertical+.03)/(lateral+vertical+.06),a=rgb(side),b=rgb(plan);
    // glTF vertex colors use linear RGB.
    for(let k=0;k<3;k++){const c=a[k]*(1-mix)+b[k]*mix;colors.push(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);}
  }
  return {positions,indices,normals,colors};
}

const profiles=new WeakMap<PhotoHull,ReturnType<typeof measureHull>>();
export function photoProfile(h:PhotoHull){
  let p=profiles.get(h);if(!p){p=measureHull(h);profiles.set(h,p);}return p;
}
function measureHull(h:PhotoHull){
  const nx=lengthCells,inside=volumeReader(h),heights=new Int16Array(nx*h.beam).fill(-1);
  const plans=new Uint8Array(nx*h.beam),sides=new Uint8Array(nx*h.height);
  for(let z=0;z<h.beam;z++)for(let y=0;y<h.height;y++)for(let x=0;x<nx;x++)if(inside(x,y,z)){
    plans[z*nx+x]=1;sides[y*nx+x]=1;heights[z*nx+x]=y;
  }
  // Trace exposed pixel edges. Disjoint wings and enclosed gaps keep their outlines.
  function contour(mask:Uint8Array,rows:number,scale:number){
    const edges=new Map<number,number[]>(),stride=nx+1;
    const edge=(a:number,b:number)=>{const next=edges.get(a);if(next)next.push(b);else edges.set(a,[b]);};
    for(let y=0;y<rows;y++)for(let x=0;x<nx;x++)if(mask[y*nx+x]){
      const i=y*stride+x,j=y*nx+x;
      if(!y||!mask[j-nx])edge(i,i+1);
      if(x===nx-1||!mask[j+1])edge(i+1,i+1+stride);
      if(y===rows-1||!mask[j+nx])edge(i+1+stride,i+stride);
      if(!x||!mask[j-1])edge(i+stride,i);
    }
    let path='';
    while(edges.size){
      const start=edges.keys().next().value!;let i=start;
      do{
        path+=(i===start?'M':'L')+((i%stride-nx/2)*6/nx*32).toFixed(1)+' '+((Math.floor(i/stride)-rows/2)*6/nx*scale).toFixed(1);
        const out=edges.get(i)!,next=out.pop()!;if(!out.length)edges.delete(i);i=next;
      }while(i!==start);
      path+='Z';
    }
    return path;
  }
  function surface(fraction:number,lateral:number){
    let best=Infinity,cell=0;
    for(let z=0;z<h.beam;z++)for(let x=0;x<nx;x++){
      const i=z*nx+x,dist=(x+.5-fraction*nx)**2+(z+.5-(.5+lateral)*h.beam)**2;
      if(heights[i]>=0&&dist<best){best=dist;cell=i;}
    }
    return {x:(cell%nx+.5-nx/2)*6/nx,y:(heights[cell]+1-h.height/2)*6/nx,z:(Math.floor(cell/nx)+.5-h.beam/2)*6/nx};
  }
  const mounts=Array.from({length:12},(_,i)=>surface(.77-Math.floor(i/2)*.11,i%2?-.20:.20));
  const anchors:Record<string,number[]>={};
  const overhead={hull:contour(plans,h.beam,25),drive:'',reactor:'',warp:''},side={...overhead,hull:contour(sides,h.height,-28)};
  for(const [part,f] of [['drive',.10],['warp',.32],['reactor',.48]] as const){
    const p=surface(f,0),x=p.x*32,y=-p.y*28;anchors[part]=[x,y];
    const mark=(v:number)=>'M'+(x-3)+' '+v+'l3 -3 3 3 -3 3Z';
    overhead[part]=mark(p.z*25);side[part]=mark(y);
  }
  return {overhead,side,mounts,anchors};
}
