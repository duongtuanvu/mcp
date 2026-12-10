import {generateMovementQuestions} from '../game/movementMath.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdventureMode, Profile, Question, SessionStats } from '../types';
import { ADVENTURE_MODES } from '../game/adventure/adventureCatalog.mjs';
import { answerAdventure, initialAdventureState, releaseAdventureAdvance } from '../game/adventure/adventureRules.mjs';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { avatarIndexOf } from './avatars';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { isPlayPaused, isTooClose } from '../settings/playPause';
import { useSettingsStore } from '../settings/settingsStore';
import { sfx } from '../game/soundEffects';
import { speakQuestion } from '../game/speech';
import {useMovementSpeech} from './useMovementSpeech';
import { Button, Chip } from '../ui';
import { PlayShell } from './play/PlayShell';
import { ActionSheet, QuestionSheet } from './play/QuestionSheet';
import { AdventureScene } from './AdventureScene';
import './adventure-modes.css';

const GESTURE_TO_OPTION: Partial<Record<GestureType,number>> = { ANSWER_A:0, ANSWER_B:1, ANSWER_C:2, ANSWER_D:3 };
type Round = Question & {scene:{kind:string;a:number;b:number}};
type RunState = ReturnType<typeof initialAdventureState>;
export function AdventureModeScreen({ mode, profile, focusQuestions, onBackToHub, onSaveSession }: {
  mode: AdventureMode; profile: Profile; focusQuestions: Question[];
  onBackToHub:()=>void; onSaveSession:(stats:SessionStats)=>void;
}) {
  const config=ADVENTURE_MODES.find(m=>m.id===mode)!;
  const stageRef=useRef<HTMLDivElement>(null);
  const [rounds]=useState<Round[]>(()=>generateMovementQuestions(profile.grade,5).map(q=>({...q,scene:{kind:'focus',a:0,b:0}})) as Round[]);
  const [state,setState]=useState<RunState>(initialAdventureState);
  const stateRef=useRef(state);
  // Preserve the answered question and its explanation while input is locked.
  // Cleanup prevents a delayed update after leaving or changing the profile.
  useEffect(() => {
    if (!state.advanceLocked) return;
    const accepted = state;
    const timer = window.setTimeout(() => {
      if (stateRef.current !== accepted) return;
      const unlocked = releaseAdventureAdvance(accepted);
      stateRef.current = unlocked;
      setState(unlocked);
    }, state.index === rounds.length ? 1600 : 1100);
    return () => window.clearTimeout(timer);
  }, [state, rounds.length]);
  const start=useRef(Date.now());
  const saved=useRef(false);
  const coins=useProgressionStore(s=>s.data.coins);
  const careerXp=useProgressionStore(s=>s.data.careerXp[mode]);
  const outfitId=useProgressionStore(s=>s.data.selectedOutfit);
  const outfit=OUTFIT_CATALOG.find(o=>o.id===outfitId)||OUTFIT_CATALOG[0];
  const visibleIndex = state.advanceLocked ? state.index - 1 : state.index;
  const current = rounds[visibleIndex];
  const done = !current;
  const phase = done ? 'complete' : state.advanceLocked ? 'transition' : 'question';
  const readingQuestion=useMovementSpeech(!done && !state.advanceLocked,current?.text);
  const choose=useCallback((index:number,bodyMove=false,expectedRound?:number)=>{
    if(isPlayPaused()||isTooClose()||saved.current)return;
    const store=useProgressionStore.getState();
    if(store.profileId!==profile.id)return;
    const before=stateRef.current, q=rounds[before.index];
    if(!q || before.advanceLocked || (expectedRound !== undefined && before.index !== expectedRound))return;
    const timedOut=index===-1;
    const next=timedOut?{...before,index:before.index+1,mistakes:before.mistakes+1,misses:0,eliminated:[],advanceLocked:true,feedback:'Hết giờ! '+q.explanation,tone:'bad'}:answerAdventure(before,rounds,index,bodyMove);
    if(next===before)return;
    stateRef.current=next;
    setState(next);
    const correct=!timedOut&&next.index>before.index;
    if(before.misses===0)store.recordAttempt('s0:'+(q.topic||q.category||'arithmetic'),correct);
    if(q.sourceBankKey&&Number.isInteger(q.id)&&correct){
      const id=q.id as number;
      store.recordQuestions(q.sourceBankKey,[id],before.misses?[id]:[],before.misses?[]:[id]);
    }
    if(correct)sfx.playCorrect();else sfx.playWrong();
    if(next.index===rounds.length){
      saved.current=true;
      store.addReward(mode,next.coins,60);
      sfx.playChest();
      onSaveSession({mode,subject:0,correct:next.correct,asked:rounds.length,mistakes:next.mistakes,coins:next.coins,moves:next.moves,durationMs:Math.max(1,Math.min(3600000,Date.now()-start.current))});
    }
  },[mode,profile.id,rounds,onSaveSession]);
  const onGesture=useCallback((gesture:GestureType)=>{
    const index=GESTURE_TO_OPTION[gesture];
    if(index!==undefined)choose(index,useSettingsStore.getState().answerMode==='body',visibleIndex);
  },[choose,visibleIndex]);
  // Reset on the *displayed* question change, not on initial acceptance.
  // The shared gesture engine then requires release before another answer.
  const camera=useCameraGestures(onGesture,phase,{resetKey:visibleIndex});
  const feedback=state.feedback?{tone:state.tone as 'good'|'bad',text:state.feedback}:null;
  return <PlayShell className="adventure-mode-page" label={config.title} stageRef={stageRef}
    leave={{kind:'back',label:'Về thành phố',onClick:onBackToHub}} coins={coins}
    progress={{value:state.index,max:rounds.length,label:'Hoàn thành '+state.index+'/'+rounds.length}}
    camera={camera} cameraPhase={phase} cameraTile={!done}
    hud={<Chip>{config.emoji} Cấp nghề {Math.floor(careerXp/100)+1}</Chip>}
    sheet={current?<QuestionSheet tags={<Chip>{config.emoji} {config.title}</Chip>} question={current.text} speech={current.speech}
      onSpeak={()=>speakQuestion(current.text,[],'vi-VN',undefined,current.speech)}
      options={current.options} camera={camera} eliminated={state.eliminated} wrongChoice={state.eliminated.at(-1)??null}
      locked={state.advanceLocked} timerKey={visibleIndex} timerPaused={readingQuestion} onTimeout={()=>choose(-1,false,visibleIndex)} onSelect={index=>choose(index,false,visibleIndex)} feedback={feedback}/>
      :<ActionSheet title="Hoàn thành nhiệm vụ!" text={'+'+state.coins+' xu · +60 XP · '+state.correct+'/'+rounds.length+' câu đúng ngay'}
        tone="reward" icon={<span aria-hidden="true">🏆</span>} actions={<Button onClick={onBackToHub}>Về thành phố</Button>}/>}
    >
      <AdventureScene mode={mode} round={current?.scene} completed={state.index} total={rounds.length} retry={state.tone==='bad'} mistakes={state.mistakes} avatar={avatarIndexOf(profile)} suitColor={outfit.suitColor} capeColor={outfit.capeColor}/>
    </PlayShell>;
}
