import type {PracticeStart} from '../game/practice.ts';
import type {Blueprint,Side} from '../game/catalog.ts';
import type {Config,Replay,State} from '../game/state.ts';
export type ChatLine={side:Side;body:string;at:number};
export interface Seat {room:string;token:string;side:Side}
export interface RoomView {rematch?:[boolean,boolean];room:string;side:Side;state:State;replay:Replay|null;occupied:boolean;online:[boolean,boolean];locked:[boolean,boolean];deadline:number|null;chat:ChatLine[]}
export type Request={type:'create';config:Config}|{type:'join';room:string;fleet:Blueprint[]}|{type:'resume';room:string;token:string}|{type:'commit';turn:number;orders:unknown}|{type:'chat';body:string}|{type:'past';turn:number}|{type:'practice';turn:number}|{type:'simulatePractice';turn:number;orders:unknown}|{type:'rematch';room:string;ready:boolean;refits?:Record<string,Blueprint>}|{type:'concede'|'claim'};
export type Response={type:'seat';seat:Seat}|{type:'view';view:RoomView}|{type:'past';replay:Replay}|{type:'practiceResult';replay:Replay}|{type:'practice';start:PracticeStart}|{type:'error';message:string};
