import {hulls} from '../game/catalog.ts';
import type {CrewStation} from '../game/bridge-crew.ts';
import type {Ship} from '../game/state.ts';

type Point=[number,number];
interface Layout {art:string;screen:[number,number,number,number];mask?:string;stations:Record<CrewStation,Point>}
// Percentages are registered to features on each 1672 × 941 bridge plate.
const decks:Record<typeof hulls[number]|'Station',Layout>={
  Corvette:{art:'corvette',screen:[21.41,13.5,57.24,36.56],mask:'polygon(0 0,100% 0,100% 67%,96% 80%,96% 100%,6% 100%,6% 85%,0 73%)',
    stations:{navigator:[24,57],weapons:[79,57],power:[12,77],comms:[89,78]}},
  Frigate:{art:'frigate',screen:[20.57,14.88,59.39,35],stations:{navigator:[60,63],weapons:[87,75],power:[14,73],comms:[30,61]}},
  Destroyer:{art:'destroyer',screen:[19.68,16.26,60.83,33.9],stations:{navigator:[18,67],weapons:[50,70],power:[85,65],comms:[11,49]}},
  Cruiser:{art:'cruiser',screen:[21.11,13.07,57.78,36.13],stations:{navigator:[25,66],weapons:[75,66],power:[11,53],comms:[90,53]}},
  Dreadnought:{art:'dreadnought',screen:[22.31,11.48,55.2,37.09],stations:{navigator:[35,69],weapons:[66,69],power:[11,62],comms:[90,62]}},
  Carrier:{art:'carrier',screen:[21.95,12.65,56.04,35.92],mask:'polygon(0 0,100% 0,100% 90%,98% 100%,0 100%)',
    stations:{navigator:[21,65],weapons:[80,65],power:[10,51],comms:[90,51]}},
  Station:{art:'station',screen:[20.57,14.98,59.03,35.81],stations:{navigator:[33,72],weapons:[66,72],power:[10,62],comms:[90,62]}}
};
export const bridgeLayout=(ship:Pick<Ship,'station'|'fit'>)=>decks[ship.station?'Station':hulls[ship.fit.size]];
