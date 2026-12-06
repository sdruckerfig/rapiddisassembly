import {useEffect,useRef,useState} from 'preact/hooks';
import type {CrewReport} from '../game/damage-report.ts';
import {playCrewReports} from './crew-audio.ts';
import {officers,OfficerPortrait} from './OfficerPortrait.tsx';

interface Props {
  reports:CrewReport[];
  soundOn:boolean;
  autoPlayed:Set<string>;
  reportId:string;
}

export function CrewDebrief({reports,soundOn,autoPlayed,reportId}:Props){
  const [speaker,setSpeaker]=useState(-1),[notice,setNotice]=useState('');
  const [retry,setRetry]=useState<(()=>void)|null>(null);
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
      unavailable:()=>setNotice('Voice playback is unavailable.')
    });
  }
  useEffect(()=>{
    if(soundOn&&!autoPlayed.has(reportId)){autoPlayed.add(reportId);start();}
    return stop;
  },[soundOn,reportId]);
  return <section class="crew-debrief" aria-label="Crew damage reports">
    <div class="debrief-heading"><h3>Crew damage reports</h3>{soundOn&&<button type="button" onClick={retry??(speaker<0?start:stop)}>{retry?'Resume reports':speaker<0?'Play reports':'Stop reports'}</button>}</div>
    {reports.map((report,i)=><div key={report.station} class={'crew-line'+(speaker===i?' transmitting':'')}><OfficerPortrait station={report.station}/><p><strong>{officers[report.station].role}</strong>{report.text}</p></div>)}
    {notice&&<small role="status">{notice}</small>}
  </section>;
}
