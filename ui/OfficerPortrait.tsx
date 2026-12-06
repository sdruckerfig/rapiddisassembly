import type {ReadbackStation} from '../game/bridge.ts';

type Officer=Exclude<ReadbackStation,'bridge'>;
export const officers={
  comms:{role:'Communications Officer',portrait:'/crew/comms.webp'},
  navigator:{role:'Navigator',portrait:'/crew/navigator.webp'},
  weapons:{role:'Weapons Officer',portrait:'/crew/weapons.webp'},
  power:{role:'Engineer',portrait:'/crew/engineer.webp'}
} satisfies Record<Officer,{role:string;portrait:string}>;

export function OfficerPortrait({station}:{station:Officer}){
  return <img class="officer-portrait" src={officers[station].portrait} alt=""/>;
}

export function StationLegend({station,title}:{station:Officer;title:string}){
  return <legend><span class="station-officer"><OfficerPortrait station={station}/>
    <span>{title}<small>{officers[station].role}</small></span>
  </span></legend>;
}
