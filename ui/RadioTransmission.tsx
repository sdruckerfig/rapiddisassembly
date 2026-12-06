import {useEffect,useRef,useState} from 'preact/hooks';
import type {CaptainTurn} from '../game/captain.ts';
import {OfficerPortrait} from './OfficerPortrait.tsx';
import {cue} from './audio.ts';
import {speakRadio} from './crew-audio.ts';

interface Props {
  radio:NonNullable<CaptainTurn['radio']>;sender:string;turn:number;soundOn:boolean;
  autoReceive:boolean;heard:Set<string>;debriefing:boolean;
}
export function RadioTransmission({radio,sender,turn,soundOn,autoReceive,heard,debriefing}:Props){
  const [speaking,setSpeaking]=useState(false),[notice,setNotice]=useState('');
  const cancel=useRef<(()=>void)|undefined>(undefined);
  const id=turn+'/'+radio.from+'/'+radio.text;
  function stop(){cancel.current?.();cancel.current=undefined;}
  function play(){
    stop();setSpeaking(true);setNotice('Tuning radio…');cue('radio');
    cancel.current=speakRadio(radio.text,(error,completed)=>{
      setSpeaking(false);setNotice(error??(completed?'Transmission complete.':''));
    },()=>setNotice('Receiving audio…'));
  }
  useEffect(()=>{
    if(soundOn&&autoReceive&&!heard.has(id)){heard.add(id);play();}
  },[id,autoReceive,soundOn]);
  useEffect(()=>{if(!soundOn||debriefing)stop();return stop;},[id,soundOn,debriefing]);
  return <section class="rival-radio" aria-label="Incoming rival transmission">
    <OfficerPortrait station="comms"/><div><small>Communications Officer · Open channel</small>
      <strong>{sender} <span> / Turn {turn}</span></strong><blockquote>{radio.text}</blockquote>
      {soundOn&&<button type="button" class="text-button" onClick={speaking?stop:play}>{speaking?'Stop transmission':'Play transmission'}</button>}
      {notice&&soundOn&&<small role="status">{notice}</small>}
    </div></section>;
}
