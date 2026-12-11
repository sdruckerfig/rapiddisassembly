import {clone} from './catalog.ts';
import type {Side} from './catalog.ts';
import {resolve} from './combat.ts';
import {createGame} from './state.ts';
import type {Config,Orders,Replay,State} from './state.ts';
import type {RecordedTurn} from './archive.ts';

export interface PracticeStart {state:State;orders:Orders;original:Replay}
export interface PracticeSource extends PracticeStart {simulate:(orders:Orders)=>Promise<Replay>}

export async function openPractice(config:Config,turn:number,side:Side,read:(turn:number)=>RecordedTurn|undefined|Promise<RecordedTurn|undefined>):Promise<PracticeSource>{
  if(!Number.isInteger(turn)||turn<1)throw Error('Choose a recorded turn.');
  let state=createGame(config);
  for(let n=1;n<=turn;n++){
    const entry=await read(n);
    if(!entry||entry.replay.turn!==n)throw Error('Turn '+n+' is missing from the flight recorder.');
    const {orders,replay}=entry,rules=replay.rules??1;
    const start=state,out=resolve(start,orders[0],orders[1],rules);
    if(out.replay.checksum!==replay.checksum)throw Error('Turn '+n+' does not match its recorded result.');
    if(n===turn){
      const rival=clone(orders[side===0?1:0]);
      return {state:clone(start),orders:clone(orders[side]),original:clone(replay),simulate:async draft=>
        resolve(start,side===0?draft:rival,side===1?draft:rival,rules).replay};
    }
    state=out.state;
  }
  throw Error('Turn is unavailable.');
}
