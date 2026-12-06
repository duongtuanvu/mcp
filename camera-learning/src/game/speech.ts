// Reads questions aloud with the browser's built-in voices (no audio leaves or enters the device).
// Younger children cannot read 100-character questions from TV distance; hearing them fixes that.

import type { QuestionSpeech } from '../types';

const LETTERS = ['A', 'B', 'C', 'D'];

/** A spoken version of mathematical notation; the visible question stays unchanged. */
export function spokenQuestionText(text: string, lang = 'vi-VN'): string {
  const vi = lang.toLowerCase().startsWith('vi');
  if (!vi && !lang.toLowerCase().startsWith('en')) return text;
  const word = (vietnamese: string, english: string) => vi ? vietnamese : english;
  const units: Record<string, string> = {
    mm: word('mi-li-mét', 'millimetres'), cm: word('xăng-ti-mét', 'centimetres'),
    dm: word('đề-xi-mét', 'decimetres'), m: word('mét', 'metres'),
    km: word('ki-lô-mét', 'kilometres'), mg: word('mi-li-gam', 'milligrams'),
    kg: word('ki-lô-gam', 'kilograms'), g: word('gam', 'grams'),
    ml: word('mi-li-lít', 'millilitres'), l: word('lít', 'litres'),
    ha: word('héc-ta', 'hectares'),
  };
  const unit = (name: string, power = '') => {
    const base = units[name.toLowerCase()];
    return power === '²' ? word(base + ' vuông', 'square ' + base)
      : power === '³' ? word(base + ' khối', 'cubic ' + base) : base;
  };
  let spoken = text.normalize('NFC');
  // Keep 6 413 a single number. Do not join separate numbers in lists or expressions.
  spoken = spoken.replace(/\b\d{1,3}(?:[ \u00a0\u202f]\d{3})+\b/g, s => s.replace(/\s/g, ''));
  // An unspaced colon with two minute digits denotes a clock, not a division sign.
  spoken = spoken.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g,
    (_, hour, minute) => `${Number(hour)} ${word('giờ', 'hours')} ${Number(minute)} ${word('phút', 'minutes')}`);
  spoken = spoken.replace(/(\d+(?:[.,]\d+)?)\s*(km|dm|cm|mm|m|kg|mg|g|ml|l|ha)([²³]?)(?![\p{L}\d])/giu,
    (_, number, name, power) => `${number} ${unit(name, power)}`);
  // Multi-letter unit symbols are unambiguous, including a bare unit in an answer.
  spoken = spoken.replace(/(?<![\p{L}\d])(km|dm|cm|mm|kg|mg|ml|ha)([²³]?)(?![\p{L}\d])/giu,
    (_, name, power) => unit(name, power));
  spoken = spoken.replace(/\((m|g|l)([²³]?)\)/gi, (_, name, power) => unit(name, power));
  spoken = spoken.replace(/(\d+)\s*\/\s*(\d+)/g, `$1 ${word('phần', 'over')} $2`);
  spoken = spoken.replace(/(\d|\?)\s*:\s*(?=\d|\?)/g, `$1 ${word('chia', 'divided by')} `);
  if (vi) {
    spoken = spoken.replace(/(\d),(?=\d)/g, '$1 phẩy ');
    const names: Record<string, string> = {
      A: 'a', B: 'bê', C: 'xê', D: 'dê', E: 'e', F: 'ép', G: 'giê', H: 'hát',
      I: 'i', J: 'giây', K: 'ca', L: 'e lờ', M: 'em mờ', N: 'en nờ', O: 'ô',
      P: 'pê', Q: 'quy', R: 'e rờ', S: 'ét', T: 'tê', U: 'u', V: 'vê',
      W: 'vê kép', X: 'ích', Y: 'i dài', Z: 'dét',
    };
    spoken = spoken.replace(/(?<![\p{L}\d])[A-Z]{1,4}(?![\p{L}\d])/gu,
      name => [...name].map(letter => names[letter]).join(' '));
  }
  spoken = spoken.replace(/(?<![\p{L}\d])\?(?=\s*(?:[+\-×÷:=<>]|[.,]|$))/gu, word('số cần tìm', 'the missing number'));
  if (/\([^()]*\d/.test(spoken)) spoken = spoken.replace(/\(/g, word(' mở ngoặc ', ' open parenthesis ')).replace(/\)/g, word(' đóng ngoặc ', ' close parenthesis '));
  const operators: Record<string, string> = {
    '+': word('cộng', 'plus'), '-': word('trừ', 'minus'), '−': word('trừ', 'minus'),
    '×': word('nhân', 'times'), '÷': word('chia', 'divided by'), '=': word('bằng', 'equals'),
    '<': word('bé hơn', 'less than'), '>': word('lớn hơn', 'greater than'),
    '≤': word('bé hơn hoặc bằng', 'less than or equal to'), '≥': word('lớn hơn hoặc bằng', 'greater than or equal to'),
    '%': word('phần trăm', 'percent'), '°': word('độ', 'degrees'),
  };
  // Hyphens inside unit names (xăng-ti-mét) are syllable separators, not subtraction.
  spoken = spoken.replace(/(?<!\p{L})-|-(?!\p{L})|[+−×÷=<>≤≥%°]/gu, sign => ` ${operators[sign]} `);
  spoken = spoken.replace(/\.\.\./g, word(' chỗ trống ', ' blank '));
  spoken = spoken.replace(/(^|[=+×÷:\s])\?(?=\s*[=+×÷:]|\s*\d|\s*[.,]?\s*$)/g,
    (_, before) => before + word('số cần tìm', 'the missing number'));
  return spoken.replace(/\s+/g, ' ').trim();
}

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
      ...(speech?.segments??[{text:spokenQuestionText(text,lang),lang}]).map(p=>({...p,rate:0.92})),
      ...(speech?.readOptions===false?[]:options.flatMap((option,i)=>{
        const segments=speech?.optionSegments?.[option];
        return segments?[{text:LETTERS[i]+'.',lang,rate:0.95},...segments.map(p=>({...p,rate:0.95}))]:[{text:LETTERS[i]+'. '+spokenQuestionText(option,lang),lang,rate:0.95}];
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
