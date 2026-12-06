import {hulls,standard,validBlueprint} from '../game/catalog.ts';
import type {Blueprint} from '../game/catalog.ts';

const key='cosmic.designs';
export function loadDesigns(){
  let saved:unknown;
  try{saved=JSON.parse(localStorage.getItem(key)??'null');}catch{/* Storage may be unavailable. */}
  const designs=Array.isArray(saved)?saved.filter(validBlueprint):[standard(3,5,'Kestrel'),standard(2,5,'Peregrine'),standard(4,6,'Atlas')];
  const carrier=hulls.indexOf('Carrier');
  if(designs.some(b=>b.size===carrier))return designs;
  let name='Argosy';
  for(let n=2;designs.some(b=>b.name===name);n++)name='Argosy '+n;
  return [...designs,standard(carrier,5,name)];
}
export function storeDesign(b:Blueprint){
  if(!validBlueprint(b))throw Error('Check the blueprint before saving.');
  const next=[b,...loadDesigns().filter(x=>x.name!==b.name)];
  localStorage.setItem(key,JSON.stringify(next));
  return next;
}
