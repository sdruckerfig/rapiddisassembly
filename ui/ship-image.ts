import {isolateReference} from '../game/photo-hull.ts';
import type {Reference} from '../game/photo-hull.ts';

export type Point={x:number;y:number};
export async function readShipImage(file:File){
  if(file.size>24*1024*1024)throw Error('Choose an image smaller than 24 MiB.');
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Choose a PNG, JPEG or WebP image.');
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,480/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas;
  }finally{bitmap.close();}
}

export function orientImage(source:HTMLCanvasElement,turns:number,mirror:boolean){
  const c=document.createElement('canvas'),swap=turns%2!==0;
  c.width=swap?source.height:source.width;c.height=swap?source.width:source.height;
  const ctx=c.getContext('2d')!;
  ctx.translate(c.width/2,c.height/2);ctx.scale(mirror?-1:1,1);ctx.rotate(turns*Math.PI/2);
  ctx.drawImage(source,-source.width/2,-source.height/2);
  return c;
}

export function maskedReference(image:HTMLCanvasElement,tolerance:number,points:Point[]):Reference{
  const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
  const ctx=c.getContext('2d')!;
  if(points.length){
    if(points.length<3)throw Error('Mark at least three outline points.');
    ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x*c.width,p.y*c.height):ctx.moveTo(p.x*c.width,p.y*c.height));
    ctx.closePath();ctx.clip();
  }
  ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,c.width,c.height);
  return isolateReference({width:c.width,height:c.height,rgba:pixels.data},points.length?-1:tolerance);
}
