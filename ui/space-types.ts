import type {encounterForecast} from '../game/combat.ts';
import type {Blueprint,Side} from '../game/catalog.ts';
import type {Event,Frame,Order,Replay,Ship,State} from '../game/state.ts';
export interface ViewData {mode:'yard'|'plot'|'cinema'|'bridge'|'viewscreen';screenFeed?:'forward'|'contact';screenTarget?:string;fit?:Blueprint;cutaway?:boolean;inspection?:string;inspectionLabel?:string;state?:State;frame?:Frame;replay?:Replay;losses?:readonly Event[];time?:number;readReplayTime?:()=>number;plotTime?:number;plotMount?:number;plotForecast?:ReturnType<typeof encounterForecast>;shieldPreview?:number;event?:Event;ship?:Ship;order?:Order;side:Side;reduced:boolean;zoom:number;zoomBy?:(factor:number)=>void;viewReset?:number;quality:'standard'|'high'}
