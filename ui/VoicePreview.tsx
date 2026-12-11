import {useEffect,useRef,useState} from 'preact/hooks';
import {playCrewReports,speakRadio} from './crew-audio.ts';
import type {VoiceRole} from './crew-voice-model.ts';

export const speakers:Record<VoiceRole,{label:string;sample:string}>={
  weapons:{label:'Weapons Officer',sample:'Captain, bank A is ready. Bank B is at 75 percent. We can fire at nine seconds.'},
  navigator:{label:'Navigator',sample:'Course plotted, Captain. Four seconds of thrust will bring us alongside.'},
  power:{label:'Engineer',sample:'Reactor steady. I can spare four power units for the shields.'},
  comms:{label:'Communications Officer',sample:'Captain, I have their signal. Putting it through now.'},
  bridge:{label:'Bridge computer',sample:'Fleet orders recorded. Standing by for your command.'},
  rival:{label:'Rival captain',sample:'That was your opening move? I’ll give you a moment to think of a better one.'}
};

export function VoicePreview({enabled,role}:{enabled:boolean;role:VoiceRole}){
  const [status,setStatus]=useState(''),[active,setActive]=useState(false);
  const cancel=useRef<(()=>void)|undefined>(undefined),retry=useRef<(()=>void)|null>(null);
  useEffect(()=>{if(!enabled){cancel.current?.();setActive(false);setStatus('');}return ()=>cancel.current?.();},[enabled,role]);
  const speaker=speakers[role];
  function preview(){
    if(retry.current){retry.current();return;}
    if(active){cancel.current?.();setActive(false);setStatus('');return;}
    setActive(true);setStatus('Preparing voice…');
    const onAir=()=>setStatus(speaker.label+' speaking.');
    const finished=()=>{setActive(false);setStatus('Preview complete.');};
    const unavailable=()=>{setActive(false);setStatus('Voice playback is unavailable.');};
    if(role==='rival'){
      cancel.current=speakRadio(speaker.sample,(error,complete)=>{if(error)unavailable();else if(complete)finished();},onAir,role);
    }else{
      cancel.current=playCrewReports([{station:role,text:speaker.sample}],{
        speaking:()=>{},onAir,finished,unavailable,
        retry:play=>{retry.current=play;if(play)setStatus('Press again to listen.');}
      });
    }
  }
  return <div class="voice-preview"><button type="button" disabled={!enabled} onClick={preview}>{active&&!retry.current?'Stop voice preview':'Preview '+speaker.label}</button>
    {status&&<small role="status">{status}</small>}</div>;
}
