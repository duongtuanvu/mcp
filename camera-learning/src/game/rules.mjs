import {CURRICULUM_VERSION,TOPIC_CATALOG} from './curriculum-index.mjs';
import {diagramDataUrl} from './question-visual.mjs';
import {listeningContentKey} from './question-content.mjs';
export const GRADES = [1, 2, 3, 4, 5];
export const LEVELS = [
  { id: 'medium', name: 'Vừa sức', icon: '🌱' },
  { id: 'hard', name: 'Nâng cao', icon: '🔥' },
  { id: 'very-hard', name: 'Thử thách', icon: '⚡' },
];
export const SUBJECTS = [
  { id: 0, name: 'Toán', icon: '✖', label: 'Toán học' },
  { id: 1, name: 'Tiếng Anh', icon: 'Aa', label: 'English' },
  { id: 2, name: 'Toán tiếng Anh', icon: '∑', label: 'Math in English' },
  { id: 3, name: 'Tiếng Việt', icon: 'V', label: 'Tiếng Việt' },
];
export const MODE_LABELS = {
  arena: { name: 'Đấu trường', icon: '⚔️' },
  builder: { name: 'Xây nhà', icon: '🏗️' },
  dance: { name: 'Nhảy múa', icon: '💃' },
  driving: { name: 'Lái xe', icon: '🚗' },
  football: { name: 'Sân bóng Monster', icon: '⚽' },
  market: { name: 'Siêu thị nhí', icon: '🛒' },
  cooking: { name: 'Vua đầu bếp', icon: '🍳' },
  farm: { name: 'Nông trại vui vẻ', icon: '🌾' },
  detective: { name: 'Thám tử Monster', icon: '🔎' },
  space: { name: 'Trạm vũ trụ', icon: '🚀' },
};

/** Bumped whenever the generated banks change shape; also busts the HTTP/service-worker cache. */
export const BANK_VERSION = 9;
export const bankVersionForSubject=subject=>subject===3?3:BANK_VERSION;
export const questionTopic=q=>q.topic||q.category||'general';
export const questionContentKey=q=>typeof q?.text==='string'?q.text.normalize('NFC').trim().replace(/\s+/gu,' ')+(q.visual?'|'+JSON.stringify(q.visual):'')+listeningContentKey(q):null;
export const questionIdentity=q=>Number.isSafeInteger(q?.id)?(q.sourceBankKey||'')+':'+q.id:null;
const CURRENT_BANK_KEY_PATTERN=new RegExp('^(?:[1-5]-(?:medium|hard|very-hard)-3|[1-5]-(?:medium|hard|very-hard)-[0-2]-v'+BANK_VERSION+')$');
export const isCurrentBankKey=key=>typeof key==='string'&&CURRENT_BANK_KEY_PATTERN.test(key);
export function cleanBankIdMap(value,perBank,maxBanks=24){
 const entries=Object.entries(value&&typeof value==='object'?value:{}).filter(([k,v])=>isCurrentBankKey(k)&&Array.isArray(v)).slice(-maxBanks);
 return Object.fromEntries(entries.map(([k,v])=>[k,[...new Set(v.filter(n=>Number.isSafeInteger(n)&&n>=0))].slice(0,perBank)]));
}

export function bankUrl(grade, level, subject) {
  return '/banks/grade-' + grade + '-' + level + '-subject-' + subject + '.json?v=' + bankVersionForSubject(subject);
}

/** Language a question should be read aloud in. */
export function subjectLang(subject) {
  return subject === 1 || subject === 2 ? 'en-US' : 'vi-VN';
}

export function bankKey(grade, level, subject) {
  return grade+'-'+level+'-'+subject+(subject===3?'':'-v'+bankVersionForSubject(subject));
}

export function validateBank(bank, grade, level, subject) {
  if (
    !bank ||
    bank.grade !== grade ||
    bank.level !== level ||
    bank.subject !== subject ||
    bank.version!==bankVersionForSubject(subject) || !Array.isArray(bank.questions) ||
    (subject===3?bank.questions.length!==500:bank.curriculumVersion!==CURRICULUM_VERSION||!bank.questions.length)
  )
    throw Error('BANK_METADATA_MISMATCH: Bộ câu hỏi không đúng lớp, cấp độ hoặc phiên bản');
  if (
    !bank.questions.every(
      (q) =>
        q.subject === subject &&
        typeof q.text === 'string' &&
        q.options?.length === 4 &&
        new Set(q.options).size === 4 &&
        Number.isInteger(q.correct) &&
        q.correct >= 0 &&
        q.correct < 4
    )
  )
    throw Error('BANK_INVALID_OPTIONS: Bộ câu hỏi có đáp án không hợp lệ');
  if(subject!==3){
    const expected=new Map((TOPIC_CATALOG[grade+'-'+subject]||[]).map(t=>[t.id,t.semester]));
    const counts=new Map(),mentalCounts=new Map(),ids=new Set(),content=new Set();
    if(!expected.size)throw Error('BANK_UNKNOWN_CURRICULUM');
    for(const q of bank.questions){
      if(!expected.has(q.topic)||q.category!==q.topic||q.semester!==expected.get(q.topic)||!Number.isSafeInteger(q.id)||q.id<0||ids.has(q.id)||!q.text.trim()||!Array.isArray(q.options)||!q.options.every(o=>typeof o==='string'&&o.trim())||typeof q.explanation!=='string'||!q.explanation.trim())throw Error('BANK_INVALID_QUESTION: '+q.id);
      const key=questionContentKey(q);if(content.has(key))throw Error('BANK_DUPLICATE_CONTENT: '+q.id);
      if(q.visual)diagramDataUrl(q.visual);
      if(q.effort!=='mental'&&q.effort!=='paper')throw Error('BANK_INVALID_EFFORT: '+q.id);
      if(subject===1&&grade<=2&&!q.speech)throw Error('BANK_SPEECH_REQUIRED: '+q.id);
      if(q.speech){
        const s=q.speech,validSegment=x=>x&&['vi-VN','en-US'].includes(x.lang)&&typeof x.text==='string'&&x.text.trim()&&x.text.length<=2000;
        if(!Array.isArray(s.segments)||!s.segments.length||!s.segments.every(validSegment)||typeof s.readOptions!=='boolean')throw Error('BANK_INVALID_SPEECH: '+q.id);
        if(s.mode&&(!s.fallbackText||!s.optionLabels||!q.options.every(o=>typeof s.optionLabels[o]==='string')))throw Error('BANK_INVALID_LISTENING: '+q.id);
        if(s.optionSegments&&!q.options.every(o=>Array.isArray(s.optionSegments[o])&&s.optionSegments[o].length&&s.optionSegments[o].every(validSegment)))throw Error('BANK_INVALID_OPTION_SPEECH: '+q.id);
      }
      ids.add(q.id);content.add(key);counts.set(q.topic,(counts.get(q.topic)||0)+1);
      if(q.effort==='mental')mentalCounts.set(q.topic,(mentalCounts.get(q.topic)||0)+1);
    }
    for(const topic of expected.keys()){
      if((counts.get(topic)||0)<30)throw Error('BANK_TOPIC_SHORTAGE: '+topic);
      if((mentalCounts.get(topic)||0)<30)throw Error('BANK_MENTAL_TOPIC_SHORTAGE: '+topic+' / '+(mentalCounts.get(topic)||0));
    }
  }
  return bank.questions;
}

/**
 * Pick `count` questions for one session.
 * - `reviewIds`: questions the child missed before; up to `maxReview` of them come back first.
 * - `avoidIds`: recently asked questions, skipped while the bank still has enough others.
 * Two questions with the same visible text never appear in one session.
 */
export const isCameraQuestion=q=>q?.effort==='mental'||(q?.subject===3&&q.effort===undefined);
export function chooseQuestions(bank,count=5,rand=Math.random,options={}){
 const {reviewIds=[],reviewQuestions=[],avoidIds=[],avoidKeys=[],maxReview=2,topics=[],weakTopicStats={}}=options;
 const selected=[...new Set(Array.isArray(topics)?topics:[])].slice(0,3),focus=new Set(selected);
 const out=[],objects=new Set(),ids=new Set(),texts=new Set();
 const byId=new Map(bank.filter(q=>Number.isSafeInteger(q?.id)).map(q=>[q.id,q]));
 const pending=[...reviewQuestions,...reviewIds.map(id=>byId.get(id)).filter(Boolean)].filter(q=>!options.mentalOnly||isCameraQuestion(q));
 const pendingIds=new Set(pending.map(questionIdentity).filter(Boolean)),avoid=new Set(avoidIds),avoidK=new Set(avoidKeys);
 const eligible=q=>!!q&&(!options.mentalOnly||isCameraQuestion(q))&&!objects.has(q)&&(!questionIdentity(q)||!ids.has(questionIdentity(q)))&&(questionContentKey(q)===null||!texts.has(questionContentKey(q)));
 const fresh=q=>!avoidK.has(questionIdentity(q))&&!avoid.has(q.id);
 function take(q){if(out.length>=count||!eligible(q))return false;objects.add(q);const id=questionIdentity(q),text=questionContentKey(q);if(id)ids.add(id);if(text!==null)texts.add(text);out.push(q);return true;}
 function draw(pool){const p=pool.filter(eligible);return p.length?take(p[Math.floor(rand()*p.length)]):false;}
 // Randomized rounding: three or four focused questions in a five-question battle.
 const raw=count*.7,quota=focus.size?Math.floor(raw)+(rand()<raw%1?1:0):0,reviewLimit=Math.min(count,focus.size?count-quota:maxReview);
 if(focus.size){
  const rotation=Math.floor(rand()*selected.length),order=selected.slice(rotation).concat(selected.slice(0,rotation));
  let focused=0,progress=true;
  while(focused<quota&&progress){progress=false;for(const t of order){if(focused>=quota)break;if(draw(bank.filter(q=>questionTopic(q)===t&&fresh(q)&&!pendingIds.has(questionIdentity(q))))){focused++;progress=true;}}}
 }
 let reviewed=0;for(const q of pending){if(reviewed>=reviewLimit)break;if(take(q))reviewed++;}
 const rate=q=>{const t=questionTopic(q),s=weakTopicStats['s'+q.subject+':'+t]??weakTopicStats[t];return s&&Number.isFinite(s.total)&&s.total>0&&Number.isFinite(s.correct)?s.correct/s.total:Infinity;};
 if(focus.size){
  let remaining=reviewLimit-reviewed;
  while(remaining>0&&out.length<count){
   const outside=bank.filter(q=>eligible(q)&&fresh(q)&&!focus.has(questionTopic(q)));
   const known=outside.filter(q=>Number.isFinite(rate(q)));
   const pool=known.length?known:bank.filter(q=>eligible(q)&&fresh(q)&&Number.isFinite(rate(q)));
   if(pool.length){const weakest=Math.min(...pool.map(rate));if(!draw(pool.filter(q=>rate(q)===weakest)))break;}
   else if(!draw(outside)&&!draw(bank.filter(fresh)))break;
   remaining--;
  }
 }
 while(out.length<count&&draw(bank.filter(fresh))){}
 while(out.length<count&&draw(bank)){}
 for(let i=out.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
 return out;
}

/** Re-shuffle the four options each time a question is asked so positions cannot be memorised. */
export function shuffleOptions(question, rand = Math.random) {
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [order[i], order[k]] = [order[k], order[i]];
  }
  return {
    ...question,
    options: order.map((i) => question.options[i]),
    correct: order.indexOf(question.correct),
  };
}

/** Wrong picks before the correct answer: 0 = first try, 1 = second try. */
export function answerCoins(misses, firstTryCoins = 20) {
  return misses === 0 ? firstTryCoins : misses === 1 ? 10 : 0;
}

export function correctAnswerFeedback(misses) {
  return misses === 0 ? 'Chính xác! ' : 'Đúng rồi! Lần sau con thử đọc kỹ đề nhé. ';
}

export function isFastAnswer(grade, misses, elapsedMs) {
  return grade >= 3 && grade <= 5 && misses === 0 && elapsedMs >= 0 && elapsedMs <= 12000;
}

/** The movement/completion reward is independent of the English quiz. */
export function danceSessionCoins(hits, quizCoins) {
  return Math.max(20, hits * 12) + quizCoins;
}

/** Count second-try answers explicitly: total mistakes cannot distinguish two misses on one question. */
export function calculateRewards(firstTryCorrect, secondTryCorrect, mistakes, bonusCoins = 0) {
  return {
    coins: firstTryCorrect * answerCoins(0) + secondTryCorrect * answerCoins(1) + Math.max(0, bonusCoins),
    stars: mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1,
  };
}

export const LEVEL_ORDER = ['medium', 'hard', 'very-hard'];

/**
 * Automatic difficulty for one subject. `state` is `{ base, level, recent }`:
 * - `base`  the level the parent chose; changing it restarts adaptation from there,
 * - `level` the level currently played,
 * - `recent` first-try rates of the latest battles at this level.
 *
 * Up one level after two battles in a row at 80%+ first try; down one level after two in a row at
 * 40% or less, or immediately after a battle at 20% or less. A change clears `recent`, so the
 * child always gets at least two battles to settle in before the next move.
 */
export function adaptLevel(state, base, firstTryCorrect, asked) {
  const current =
    state && state.base === base && LEVEL_ORDER.includes(state.level)
      ? { base, level: state.level, recent: Array.isArray(state.recent) ? state.recent.slice(-2) : [] }
      : { base, level: LEVEL_ORDER.includes(base) ? base : 'medium', recent: [] };
  if (!(asked > 0)) return { state: current, change: null };

  const rate = Math.max(0, Math.min(1, firstTryCorrect / asked));
  const recent = [...current.recent, rate].slice(-2);
  const index = LEVEL_ORDER.indexOf(current.level);
  const settled = recent.length >= 2;

  if (settled && recent.every((r) => r >= 0.8) && index < LEVEL_ORDER.length - 1)
    return { state: { base, level: LEVEL_ORDER[index + 1], recent: [] }, change: 'up' };
  if (((settled && recent.every((r) => r <= 0.4)) || rate <= 0.2) && index > 0)
    return { state: { base, level: LEVEL_ORDER[index - 1], recent: [] }, change: 'down' };
  return { state: { base, level: current.level, recent }, change: null };
}

/** Level to play: the adapted one when auto-level is on and still based on the parent's choice. */
export function effectiveLevel(profile, levels, subject) {
  const state = levels?.[subject];
  if (profile.autoLevel && state && state.base === profile.difficulty && LEVEL_ORDER.includes(state.level))
    return state.level;
  return profile.difficulty;
}

export function gradeLabel(grade) {
  return 'Lớp ' + grade;
}
