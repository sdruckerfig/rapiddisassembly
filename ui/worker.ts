import {computer,resolve} from '../game/combat.ts';
import type {Orders,Skill,State} from '../game/state.ts';
self.onmessage=(event:MessageEvent<{state:State;left:Orders;right:Orders|null;skill:Skill}>)=>{
  try{const {state,left,right,skill}=event.data;const opponent=right??computer(state,1,skill);self.postMessage({...resolve(state,left,opponent),orders:[left,opponent]});}
  catch(e){self.postMessage({error:e instanceof Error?e.message:'Turn failed to resolve'});}
};
