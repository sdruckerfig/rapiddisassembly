import {useEffect,useRef,useState} from 'preact/hooks';
import type {OfficerAdvice} from '../game/after-action.ts';
import {playCrewReports} from './crew-audio.ts';
import {officers,OfficerPortrait} from './OfficerPortrait.tsx';

interface Props {
  title?:string;
  onFinished?:()=>void;
  readAutomatically?:boolean;
  reports:OfficerAdvice[];
  practice?:(advice:OfficerAdvice)=>void;watch?:(advice:OfficerAdvice)=>void;
  soundOn:boolean;
  autoPlayed:Set<string>;
  reportId:string;
}

export function CrewDebrief({reports,soundOn,autoPlayed,reportId,title='Crew damage reports',onFinished,readAutomatically=true,practice,watch}:Props){
  const [speaker,setSpeaker]=useState(-1),[notice,setNotice]=useState('');
  const [retry,setRetry]=useState<(()=>void)|null>(null);
  const finished=useRef(onFinished);finished.current=onFinished;
  const cancel=useRef<(()=>void)|null>(null);
  function stop(){
    cancel.current?.();
    cancel.current=null;
    setRetry(null);
    setSpeaker(-1);
  }
  function start(){
    stop();
    setNotice('');
    const lines=reports.map(report=>({...report,text:officers[report.station].role+' reporting. '+report.text}));
    cancel.current=playCrewReports(lines,{
      speaking:setSpeaker,retry:resume=>setRetry(()=>resume),
      finished:()=>finished.current?.(),
      unavailable:()=>{setNotice('Voice playback is unavailable.');finished.current?.();}
    });
  }
  useEffect(()=>{
    if(readAutomatically&&soundOn&&!autoPlayed.has(reportId)){autoPlayed.add(reportId);start();}
    return stop;
  },[soundOn,reportId,readAutomatically]);
  return <section class="crew-debrief" aria-label={title}>
    <div class="debrief-heading"><h3>{title}</h3>{soundOn&&<button type="button" onClick={retry??(speaker<0?start:stop)}>{retry?'Resume reports':speaker<0?'Play reports':'Stop reports'}</button>}</div>
    {reports.map((report,i)=><div key={report.station} class={'crew-line'+(speaker===i?' transmitting':'')}><OfficerPortrait station={report.station}/><p><strong>{officers[report.station].role}</strong>{report.text}{report.turn!==undefined&&(practice||watch)&&<span class="advice-actions">
      {watch&&<button type="button" onClick={()=>{stop();watch(report);}}>Watch +{report.second??0} s</button>}
      {practice&&<button type="button" onClick={()=>{stop();practice(report);}}>Try this turn again</button>}</span>}</p></div>)}
    {notice&&<small role="status">{notice}</small>}
  </section>;
}
