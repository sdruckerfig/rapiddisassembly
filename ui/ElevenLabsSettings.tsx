import {useEffect,useRef,useState} from 'preact/hooks';
import type {VoiceRole} from './crew-voice-model.ts';
import {chooseElevenVoice,elevenSettings,loadElevenLibrary,retryEleven,setElevenKey,watchElevenSettings} from './elevenlabs.ts';
import {Field} from './shared.tsx';
import {speakers,VoicePreview} from './VoicePreview.tsx';

export function ElevenLabsSettings({enabled}:{enabled:boolean}){
  const [settings,update]=useState(elevenSettings),[error,note]=useState('');
  const [role,setRole]=useState<VoiceRole>('weapons'),[manual,setManual]=useState(false);
  const field=useRef<HTMLInputElement>(null),voiceField=useRef<HTMLInputElement>(null);
  useEffect(()=>watchElevenSettings(()=>update(elevenSettings())),[]);
  const selected=settings.cast[role],issue=settings.issue||settings.roleIssues[role];
  const hasSelection=settings.voices.some(voice=>voice.id===selected);
  const localPreview=<VoicePreview enabled={enabled} role="weapons"/>;
  if(!globalThis.isSecureContext)return <>{localPreview}<p class="hint">Open the game over HTTPS or localhost to use a personal ElevenLabs key.</p></>;
  return <>{!settings.configured&&localPreview}<fieldset class="personal-voices"><legend>ElevenLabs voices</legend>
    {settings.configured?<><p>Choose a speaker and assign a voice. Assignments are saved on this device. Playing a new line or preview uses your ElevenLabs credits.</p>
      <div class="voice-pair"><Field name="Speaker"><select value={role} onChange={e=>{
        setRole(e.currentTarget.value as VoiceRole);setManual(false);note('');
      }}>{(Object.keys(speakers) as VoiceRole[]).map(id=><option key={id} value={id}>{speakers[id].label}</option>)}</select></Field>
      <Field name="ElevenLabs voice"><select value={manual?'manual':selected} onChange={e=>{
        const id=e.currentTarget.value;setManual(id==='manual');note('');
        if(id!=='manual')chooseElevenVoice(role,id);
      }}>{!hasSelection&&<option value={selected}>Assigned voice · {selected.slice(-6)}</option>}
        {settings.voices.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
        <option value="manual">Enter voice ID…</option></select></Field></div>
      {manual&&<form class="voice-form" onSubmit={e=>{
        e.preventDefault();const input=voiceField.current;if(!input)return;
        try{chooseElevenVoice(role,input.value.trim());setManual(false);note('');}catch{note('Enter the voice ID from your ElevenLabs library.');}
      }}><Field name="ElevenLabs voice ID"><input ref={voiceField} required maxLength={128} autoCapitalize="none" autoComplete="off" spellcheck={false}/></Field>
        <button type="submit">Assign voice</button></form>}
      <VoicePreview key={role+selected} enabled={enabled} role={role}/>
      {settings.loading&&<small role="status">Loading your voice library…</small>}
      {settings.libraryIssue&&<div class="voice-feedback"><small role="status">{settings.libraryIssue}</small>
        <button type="button" onClick={()=>void loadElevenLibrary()}>Reload voice library</button></div>}
      {issue&&<div class="voice-feedback"><small role="status">{issue}</small><button type="button" onClick={()=>retryEleven(role)}>Retry ElevenLabs</button></div>}
      <div class="voice-key-actions"><small>Key active in this tab</small><button type="button" onClick={()=>{setElevenKey('');setManual(false);note('');}}>Remove key</button></div></>:
      <><p>Add your own key to choose voices for the crew and rival captain. Spoken lines and previews go directly to ElevenLabs and use your credits. The key stays in this tab until you remove it or reload.</p>
      <form class="voice-form" onSubmit={e=>{
        e.preventDefault();const input=field.current;if(!input)return;
        if(!input.value.trim()){note('Enter an ElevenLabs API key.');return;}
        try{setElevenKey(input.value);input.value='';note('');void loadElevenLibrary();}catch{note('Enter the key without spaces or line breaks.');}
      }}><Field name="ElevenLabs API key"><input ref={field} type="password" required maxLength={512} autoComplete="off" autoCapitalize="none" spellcheck={false}/></Field>
        <button type="submit">Use ElevenLabs voices</button></form></>}
    {error&&<small role="alert">{error}</small>}
  </fieldset></>;
}
