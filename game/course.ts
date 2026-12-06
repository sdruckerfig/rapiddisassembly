export interface Coordinates {x:number;y:number}

export function validCoordinate(n:unknown):n is number{
  return typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER;
}

export function plotCourse(ship:Coordinates&{a:number},x:unknown,y:unknown){
  if(!validCoordinate(x)||!validCoordinate(y))throw Error('Give two coordinates in meters, for example 112 by 23.');
  const dx=x-ship.x,dy=y-ship.y;
  return {waypoint:{x,y},heading:dx===0&&dy===0?ship.a:Math.atan2(dy,dx)};
}

const small=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const tens=['twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];

function underHundred(words:string):number{
  if(/^\d{1,2}$/.test(words))return Number(words);
  const whole=small.indexOf(words);
  if(whole>=0)return whole;
  const [ten,unit,...extra]=words.split(' ');
  const decade=tens.indexOf(ten);
  if(decade<0||extra.length)return NaN;
  if(!unit)return (decade+2)*10;
  const digit=/^\d$/.test(unit)?Number(unit):small.indexOf(unit);
  return digit>0&&digit<10?(decade+2)*10+digit:NaN;
}

function underThousand(words:string):number{
  if(/^\d{1,3}$/.test(words))return Number(words);
  const parts=words.match(/^(\w+) hundred(?: (.+))?$/);
  if(!parts)return underHundred(words);
  const hundreds=underHundred(parts[1]);
  return hundreds>=1&&hundreds<=9?hundreds*100+(parts[2]?underHundred(parts[2]):0):NaN;
}

function axis(raw:string):number{
  const signed=raw.trim().replace(/^(negative|minus)\s+/,'-').replace(/^plus\s+/,'+').replace(/−/g,'-');
  if(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(signed))return Number(signed);
  const words=signed.replace(/^[+-]/,'').replace(/-/g,' ').trim();
  const [integer,fraction,...extra]=words.split(/\s+point\s+/);
  const groups=integer.split(/\s+thousand\b\s*/);
  if(extra.length||groups.length>2||!integer)return NaN;
  const whole=groups.length===2?underThousand(groups[0])*1000+(groups[1]?underThousand(groups[1]):0):underThousand(integer);
  const digits=fraction?.split(' ').map(v=>/^\d+$/.test(v)?v:String(small.indexOf(v))).join('');
  if(digits!==undefined&&(!/^\d+$/.test(digits)||fraction.split(' ').some(v=>small.indexOf(v)>9)))return NaN;
  return (signed.startsWith('-')?-1:1)*(whole+(digits?Number('0.'+digits):0));
}

export function courseCoordinates(pair:string):Coordinates{
  const values=pair.trim().split(/\s*(?:×|,|(?<=\d)\s*x\s*(?=[+−-]?[.\d])|\bx\b|\bby\b|\btimes\b)\s*/i);
  const [x,y]=values.map(axis);
  if(values.length!==2||!validCoordinate(x)||!validCoordinate(y))throw Error('Say “set course to 112 by 23”, with X first and Y second.');
  return {x,y};
}
