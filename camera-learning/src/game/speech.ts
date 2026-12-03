// Reads questions aloud with the browser's built-in voices (no audio leaves or enters the device).
// Younger children cannot read 100-character questions from TV distance; hearing them fixes that.

import type { QuestionSpeech } from '../types';

const LETTERS = ['A', 'B', 'C', 'D'];

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

export function speechSupported(): boolean {
  return synth() !== null;
}

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const voices = synth()?.getVoices() || [];
  const prefix = lang.slice(0, 2).toLowerCase();
  return (
    voices.find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
    null
  );
}

export type QuestionSpeechResult = 'ended' | 'unavailable' | 'interrupted' | 'error';
let activeQuestionFinish: ((result: QuestionSpeechResult) => void) | null = null;

function utter(
  text: string,
  lang: string,
  rate: number,
  onEnd?: () => void,
  onError?: () => void
) {
  const engine = synth();
  if (!engine || !text.trim()) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const voice = pickVoice(lang);
  if (voice) u.voice = voice;
  u.rate = rate;
  u.pitch = 1.08;
  if (onEnd) u.onend = onEnd;
  if (onError) u.onerror = onError;
  engine.speak(u);
}

export function stopSpeaking() {
  try {
    // Settle the interrupted read before cancel() can dispatch late browser events.
    activeQuestionFinish?.('interrupted');
    synth()?.cancel();
  } catch {
    /* ignore */
  }
}

/** Speak one sentence, replacing whatever is currently being read. */
export function speak(text: string, lang = 'vi-VN', rate = 0.95) {
  try {
    stopSpeaking();
    utter(text, lang, rate);
  } catch {
    /* speech is a convenience; never break the game over it */
  }
}

/** Read a question, then each option with its letter. Letters are spoken in Vietnamese-neutral form. */
export function speakQuestion(
  text: string,
  options: string[],
  lang = 'vi-VN',
  onComplete?: (result: QuestionSpeechResult) => void,
  speech?: QuestionSpeech
) {
  stopSpeaking();
  let settled = false;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const finish = (result: QuestionSpeechResult) => {
    if (settled) return;
    settled = true;
    clearTimeout(watchdog);
    if (activeQuestionFinish === finish) activeQuestionFinish = null;
    onComplete?.(result);
  };

  try {
    const engine = synth();
    if (!engine || typeof SpeechSynthesisUtterance === 'undefined') {
      finish('unavailable');
      return;
    }
    // Voices may arrive asynchronously. A timed automatic read must not leave its clock pending
    // when none are available; the manual read button can retry once voices have loaded.
    if (onComplete && engine.getVoices().length === 0) {
      finish('unavailable');
      return;
    }
    const parts = [
      ...(speech?.segments??[{text,lang}]).map(p=>({...p,rate:0.92})),
      ...(speech?.readOptions===false?[]:options.flatMap((option,i)=>{
        const segments=speech?.optionSegments?.[option];
        return segments?[{text:LETTERS[i]+'.',lang,rate:0.95},...segments.map(p=>({...p,rate:0.95}))]:[{text:LETTERS[i]+'. '+option,lang,rate:0.95}];
      })),
    ].filter(p=>p.text.trim());
    if(!parts.length){finish('unavailable');return;}
    activeQuestionFinish=finish;
    watchdog=setTimeout(()=>finish('error'),Math.min(120000,30000+parts.reduce((n,p)=>n+p.text.length,0)*180));
    let index=0;
    const next=()=>{
      if(settled)return;
      if(index===parts.length){finish('ended');return;}
      const p=parts[index++];
      try{utter(p.text,p.lang,p.rate,next,()=>finish('error'));}catch{finish('error');}
    };
    next();
  } catch {
    finish('error');
  }
}

// Some browsers load voices asynchronously; touching the list early makes the first read reliable.
try {
  synth()?.getVoices();
} catch {
  /* ignore */
}
