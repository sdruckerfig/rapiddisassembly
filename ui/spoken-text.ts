const callSigns=['Alpha','Bravo','Charlie','Delta','Echo','Foxtrot','Golf','Hotel','India','Juliet','Kilo','Lima'];

export function spokenText(text:string){
  return text.replace(/−/g,'minus ').replace(/°/g,' degrees').replace(/(\d)\s*%/g,'$1 percent')
    .replace(/\b([Bb]ank|[Mm]ount) ([A-L])\b/g,(_,kind:string,letter:string)=>kind+' '+callSigns[letter.charCodeAt(0)-65])
    .replace(/\b(\d+(?:\.\d+)?)\s*s\b/g,(_,value:string)=>value+(Number(value)===1?' second':' seconds'))
    .replace(/\bkm\/s\b/gi,'kilometers per second').replace(/\bm\/s²/g,'meters per second squared')
    .replace(/\bm\/s\b/gi,'meters per second').replace(/\bPU\b/g,'power units').replace(/\bdelta[-‑]v\b/gi,'delta vee');
}
