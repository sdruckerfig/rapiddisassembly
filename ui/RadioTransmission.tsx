import {useEffect,useRef,useState} from 'preact/hooks';
import type {CaptainTurn} from '../game/captain.ts';
import {OfficerPortrait} from './OfficerPortrait.tsx';
import {cue} from './audio.ts';
import {speakRadio} from './crew-audio.ts';

interface Props {
  radio:NonNullable<CaptainTurn['radio']>;sender:string;turn:number;soundOn:boolean;
  lost:boolean;playing:boolean;autoReceive:boolean;heard:Set<string>;debriefing:boolean;
}
export function RadioTransmission({radio,sender,turn,soundOn,autoReceive,heard,debriefing,playing,lost}:Props){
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
    if(!lost&&soundOn&&autoReceive&&!heard.has(id)){heard.add(id);play();}
  },[id,autoReceive,soundOn,lost]);
  useEffect(()=>{if(!soundOn||debriefing)stop();return stop;},[id,soundOn,debriefing]);
  const disconnected=useRef(false);
  useEffect(()=>{
    if(lost){stop();setSpeaking(false);setNotice('');if(!disconnected.current&&playing&&soundOn)cue('static');}
    disconnected.current=lost;
  },[lost,id,playing,soundOn]);
  return <section class="rival-radio" aria-label="Incoming rival transmission">
    <OfficerPortrait station="comms"/><div><small>Communications Officer · Open channel</small>
      <strong>{sender} <span> / Turn {turn}</span></strong><blockquote>{radio.text}</blockquote>{lost&&<small role="status">Signal lost · carrier static</small>}
      {soundOn&&!lost&&<button type="button" class="text-button" onClick={speaking?stop:play}>{speaking?'Stop transmission':'Play transmission'}</button>}
      {notice&&soundOn&&<small role="status">{notice}</small>}
    </div></section>;
}
