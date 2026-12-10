import {useLayoutEffect,useState} from 'react';
import {speakQuestion,stopSpeaking} from '../game/speech';
import {useSettingsStore} from '../settings/settingsStore';
export function useMovementSpeech(active:boolean,text:string|undefined){
 const enabled=useSettingsStore(s=>s.speakQuestions),[reading,setReading]=useState(false);
 useLayoutEffect(()=>{
  if(!active||!text||!enabled){setReading(false);return;}
  let alive=true;setReading(true);
  const finish=()=>{if(alive)setReading(false);};
  const limit=setTimeout(()=>{if(alive){finish();stopSpeaking();}},4000);
  speakQuestion(text,[],'vi-VN',()=>{clearTimeout(limit);finish();});
  return()=>{alive=false;clearTimeout(limit);stopSpeaking();};
 },[active,text,enabled]);
 return reading;
}
