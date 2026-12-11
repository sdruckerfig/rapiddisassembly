interface SectorDialProps {
  label:string;
  value:(sector:number)=>string;
  selected:(sector:number)=>boolean;
  choose:(sector:number)=>void;
  disabled?:boolean;
}
export function SectorDial({label,value,selected,choose,disabled}:SectorDialProps){
  return <div class="sector-dial" role="group" aria-label={label}><span class="dial-bow" aria-hidden="true">▶<small>BOW</small></span>
    {Array.from({length:8},(_,i)=>{
      const angle=(i+.5)*Math.PI/4;
      return <button type="button" aria-label={label+' sector '+(i+1)} aria-pressed={selected(i)} disabled={disabled}
        style={{left:(50+34*Math.cos(angle))+'%',top:(50+34*Math.sin(angle))+'%'}} onClick={()=>choose(i)}>
        <b class="mono">{i+1}</b><small>{value(i)}</small>
      </button>;
    })}</div>;
}
