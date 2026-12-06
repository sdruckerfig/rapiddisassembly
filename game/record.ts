import type {State} from './state.ts';
// Quantize only the audit representation. The solver retains full SI precision.
export function stateHash(state:State){
  const canonical=(v:unknown):unknown=>{
    if(typeof v==='number')return Number(v.toFixed(7));
    if(Array.isArray(v))return v.map(canonical);
    if(v&&typeof v==='object'){const src=v as Record<string,unknown>;return Object.fromEntries(Object.keys(src).sort().map(k=>[k,canonical(src[k])]));}
    return v;
  };
  const text=JSON.stringify(canonical(state));let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
  return (h>>>0).toString(16).padStart(8,'0');
}
