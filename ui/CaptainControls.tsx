import {budgets} from '../game/captain.ts';
import type {CaptainSettings,Effort} from '../game/captain.ts';
import type {Skill} from '../game/state.ts';
import type {ModelStatus} from './chrome-captain.ts';
import {Field} from './shared.tsx';

interface Props {
  settings:CaptainSettings;skill:Skill;status:ModelStatus;disabled?:boolean;
  change:(settings:CaptainSettings,skill:Skill)=>void;prepare:()=>void;
}
export function CaptainControls({settings,skill,status,disabled,change,prepare}:Props){
  const {phase,progress}=status,download=phase==='downloadable';
  const hint=phase==='checking'?'Checking this browser…':phase==='unavailable'?'Chrome’s on-device model is unavailable on this device or site.':
    phase==='starting'?(progress!==undefined&&progress<100?'Preparing model · '+progress+'%':'Starting the on-device model…'):
    phase==='error'?'Chrome could not start its on-device model.':download?'Chrome needs to download the on-device model.':
    settings.enabled&&phase==='ready'?'On-device captain ready.':'Plans each turn using Chrome’s on-device AI.';
  return <fieldset class="captain-controls" disabled={disabled}><legend>Solo opponent</legend>
    <div class="field-pair"><Field name="Opponent skill"><select value={skill} onChange={e=>change(settings,e.currentTarget.value as Skill)}>
      <option value="cadet">Cadet</option><option value="captain">Captain</option><option value="admiral">Admiral</option>
    </select></Field>
    {settings.enabled&&<Field name="Planning effort"><select value={settings.effort} onChange={e=>change({...settings,effort:e.currentTarget.value as Effort},skill)}>
      <option value="quick">Quick · 3 plans</option><option value="balanced">Balanced · 5 plans</option><option value="thorough">Thorough · 7 plans</option>
    </select></Field>}</div>
    <label class="check"><input type="checkbox" checked={settings.enabled} disabled={!settings.enabled&&(phase==='checking'||phase==='unavailable')}
      onChange={e=>change({...settings,enabled:e.currentTarget.checked},skill)}/>{download&&!settings.enabled?'Download and enable Chrome AI captain':'Chrome AI captain'}</label>
    <p class="hint" role="status">{hint} {settings.enabled&&['starting','unavailable','downloadable','error'].includes(phase)&&'A reserve planner can take the turn.'}</p>
    {settings.enabled&&(phase==='error'||download)&&<button type="button" onClick={prepare}>{download?'Download captain model':'Retry captain model'}</button>}
    {settings.enabled&&<><label class="check"><input type="checkbox" checked={settings.radio} onChange={e=>change({...settings,radio:e.currentTarget.checked},skill)}/> Receive rival captain’s taunts</label>
      <p class="hint">{settings.effort==='quick'?'Compares basic orders.':settings.effort==='balanced'?'Projects engagement ranges.':'Checks firing opportunities across the turn.'} Planning limit · {budgets[settings.effort].seconds} seconds.</p></>}
  </fieldset>;
}
