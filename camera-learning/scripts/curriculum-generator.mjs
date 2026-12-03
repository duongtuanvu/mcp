import { priorityGeometryFamily } from './priority-geometry-topics.mjs';
import { prioritySpatialFamily } from './priority-spatial-topics.mjs';
import { priorityConceptFamily } from './priority-math-concepts.mjs';
import { priorityMathFamily } from './priority-math-topics.mjs';
import { basicMeasurementFamily } from './basic-measurement-topics.mjs';
import { earlyEnglishFamily } from './early-english-topics.mjs';
import { coreMathFamily } from './core-math-topics.mjs';
import { readFileSync } from 'node:fs';
import { integerStructureFamily } from './integer-structure-topics.mjs';
import { fractionConceptFamily } from './fraction-concepts.mjs';
import { rationalFamily } from './rational-topics.mjs';
import { numberFamily } from './number-topics.mjs';
import { multiplicativeFamily } from './multiplicative-topics.mjs';
import { vietnameseFamily } from './vietnamese-topics.mjs';
import { englishFamily } from './english-topics.mjs';
import { appliedMathFamily } from './applied-math-topics.mjs';
import { classifyEffort, mentalLimit } from './camera-effort.mjs';
import { listeningContentKey, mixedEnglishSpeech } from '../src/game/question-content.mjs';
import { arithmeticDistractors, computationForAudit } from './distractor-quality.mjs';

// Draft: do not wire this module into the production build until the coverage gate passes.
export const curriculum = JSON.parse(readFileSync(new URL('../data/curriculum.json', import.meta.url), 'utf8'));
export const LEVELS = Object.freeze(['medium', 'hard', 'very-hard']);
export const QUESTIONS_PER_TOPIC = 32; // exactly 8 correct answers at each A–D position
export const TARGET_BANK_VERSION = 7;

function hash(value) {
  let h = 2166136261;
  for (const c of value) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}
export function seededRandom(seed) {
  let a = hash(String(seed));
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
const integer = (r, min, max) => min + Math.floor(r() * (max - min + 1));
const textKey = s => s.normalize('NFC').trim().replace(/\s+/gu, ' ');
export const questionContentKey = q => textKey(q.text)+(q.visual?'|'+JSON.stringify(q.visual):'')+listeningContentKey(q);
const fail = (code, details) => { throw new Error(`${code}: ${details}`); };
const bilingual = (en, vi, english) => english ? en : vi;

function numericOptions(answer, max, errors, random) {
  if (!Number.isSafeInteger(answer) || answer < 0 || answer > max || max < 3)
    fail('BANK_INVALID_ANSWER', `${answer} in 0..${max}`);
  const good = value => Number.isSafeInteger(value) && value >= 0 && value <= max && value !== answer;
  const candidates = [...new Set([...errors,answer-1,answer+1,answer-2,answer+2,answer-3,answer+3,
    answer-10,answer+10,answer-20,answer+20,0,max].filter(good))];
  const near=v=>Math.abs(v-answer)===1;
  const choose=pool=>{
    const wrong=[];
    for(const v of pool){if(wrong.length===3)break;if(!near(v)||!wrong.some(near))wrong.push(v);}
    return wrong.length===3?wrong:null;
  };
  const same=candidates.filter(v=>String(v).length===String(answer).length);
  const pool=choose(same)?same:candidates;
  const sides=[pool.filter(v=>v<answer),pool.filter(v=>v>answer)];
  if(random()<0.5)sides.reverse();
  let wrong=random()<0.65?(choose(sides[0])??choose(sides[1])):null;
  wrong??=choose(pool);
  if(!wrong)fail('BANK_DISTRACTOR_SHORTAGE', `${answer} in 0..${max}`);
  return shuffle(wrong,random).map(String);
}

// Registry describes only implemented topic families. Unknown topics never fall back to another lesson.
function arithmeticSpec(grade, suffix) {
  const narrow = /^(carryadd|borrow|add|sub)(21|22)$/.exec(suffix);
  if (narrow && grade <= 2) return { op: /add/.test(narrow[1]) ? '+' : '-', max: 100,
    digits: [2, Number(narrow[2][1])], regroup: /carry|borrow/.test(narrow[1]), min: 10 };
  const broad = /^(add|sub)(10|20|1000|10000|100000|999999999)(plain|carry|borrow)?$/.exec(suffix);
  if (!broad) return null;
  const max = Number(broad[2]);
  return { op: broad[1] === 'add' ? '+' : '-', max,
    regroup: max === 20 ? true : broad[3] === 'plain' ? false : broad[3] ? true : null,
    acrossTen: max === 20, min: 0 };
}
function regrouped(a, b, op) {
  while (a || b) {
    if (op === '+' ? a % 10 + b % 10 >= 10 : a % 10 < b % 10) return true;
    a = Math.floor(a / 10); b = Math.floor(b / 10);
  }
  return false;
}
function validPair(a, b, spec) {
  const c = spec.op === '+' ? a + b : a - b;
  if (a < 0 || b < 0 || c < 0 || a > spec.max || b > spec.max || c > spec.max) return false;
  if (spec.digits && (String(a).length !== spec.digits[0] || String(b).length !== spec.digits[1])) return false;
  if (spec.acrossTen) return spec.op === '+' ? a < 10 && b < 10 && c > 10 : a > 10 && b < 10 && c < 10;
  return spec.regroup === null || regrouped(a, b, spec.op) === spec.regroup;
}
function samplePair(spec, level, random) {
  const max = spec.max;
  // Tiny domains are sampled exhaustively by the caller; higher grades scale operand magnitude.
  const bounds = max <= 100 ? [max, max, max] : [Math.floor(max / 10), Math.floor(max / 2), max];
  const hi = spec.digits ? max : bounds[level];
  for (let tries = 0; tries < 500; tries++) {
    let a, b;
    if (spec.digits) {
      a = integer(random, 10, 99);
      b = integer(random, spec.digits[1] === 1 ? 0 : 10, spec.digits[1] === 1 ? 9 : 99);
    } else {
      a = integer(random, 0, hi);
      b = integer(random, 0, hi);
    }
    if (!validPair(a, b, spec)) continue;
    const c = spec.op === '+' ? a + b : a - b;
    const magnitude = Math.max(a,b,c);
    if (max === 10 && (level === 0 ? magnitude > 7 : magnitude < 6)) continue;
    if (max === 100 && spec.digits && level > 0 && (spec.op === '+' ? a%10+b%10 < 6 : a%10-b%10 > 3)) continue;
    if (max > 100 && magnitude < (level === 0 ? 0 : level === 1 ? Math.floor(max / 10) : Math.floor(max / 2))) continue;
    return [a,b,c];
  }
  fail('BANK_PAIR_EXHAUSTED', JSON.stringify({spec,level}));
}

const objects = [['pencils','bút chì'],['books','quyển sách'],['balls','quả bóng'],['stickers','nhãn dán'],['marbles','viên bi'],['cards','tấm thẻ']];
function arithmeticQuestion(spec, level, template, random, en, grade, effortTarget) {
  const cap=mentalLimit(grade);
  const sampleSpec=effortTarget==='paper'?spec:{...spec,max:Math.min(spec.max,cap)};
  const [a,b,c] = samplePair(sampleSpec, level, random);
  const op = spec.op, add = op === '+';
  const f = (english, vietnamese) => bilingual(english,vietnamese,en);
  const [objEn,objVi] = objects[integer(random,0,objects.length-1)];
  const eq = `${a} ${op} ${b} = ${c}`;
  let text, answer, form;
  // Three different tasks per level: calculation, a real context, missing terms, verification.
  // Context is part of the mathematical task, not an irrelevant scene label.
  if (level === 0) {
    answer = c;
    if (template === 0) { form='compute'; text=f(`${a} ${op} ${b} = ?`, `Tính: ${a} ${op} ${b} = ?`); }
    else if (template === 1) { form='quantity-change'; text=add ? f(`Mai has ${a} ${objEn} and gets ${b} more. How many now?`, `Mai có ${a} ${objVi}. Mai được tặng thêm ${b} ${objVi}. Hỏi Mai có tất cả bao nhiêu ${objVi}?`) : f(`Mai has ${a} ${objEn} and gives away ${b}. How many are left?`, `Mai có ${a} ${objVi}. Mai cho bạn ${b} ${objVi}. Hỏi Mai còn lại bao nhiêu ${objVi}?`); }
    else { form='read-operation'; text=add ? f(`What is ${a} plus ${b}?`, `Cộng ${a} với ${b} được số nào?`) : f(`Take ${b} away from ${a}. What remains?`, `Bớt ${b} khỏi ${a} còn bao nhiêu?`); }
  } else if (level === 1) {
    if (template === 0) { form='missing-second'; answer=b; text=f(`${a} ${op} ? = ${c}`, `Điền số: ${a} ${op} ? = ${c}`); }
    else if (template === 1) { form='missing-first'; answer=a; text=f(`? ${op} ${b} = ${c}`, `Điền số: ? ${op} ${b} = ${c}`); }
    else { form='check-result'; answer=c; text=f(`Nam says ${a} ${op} ${b} = ${c === spec.max ? c-1 : c+1}. What is the correct result?`, `Nam viết ${a} ${op} ${b} = ${c === spec.max ? c-1 : c+1}. Kết quả đúng là bao nhiêu?`); }
  } else {
    if (template === 0) { form='unknown-change'; answer=b; text=add ? f(`Lan has ${a} ${objEn}. After getting more, she has ${c}. How many did she get?`, `Ban đầu, Lan có ${a} ${objVi}. Sau khi được tặng thêm một số ${objVi}, Lan có tất cả ${c} ${objVi}. Hỏi Lan được tặng thêm bao nhiêu ${objVi}?`) : f(`Lan has ${a} ${objEn}. After giving some away, she has ${c}. How many did she give away?`, `Ban đầu, Lan có ${a} ${objVi}. Sau khi cho bạn một số ${objVi}, Lan còn lại ${c} ${objVi}. Hỏi Lan đã cho bạn bao nhiêu ${objVi}?`); }
    else if (template === 1) { form='unknown-start'; answer=a; text=add ? f(`An gets ${b} more ${objEn} and now has ${c}. How many did An have at first?`, `Sau khi được tặng thêm ${b} ${objVi}, An có tất cả ${c} ${objVi}. Hỏi lúc đầu An có bao nhiêu ${objVi}?`) : f(`An gives away ${b} ${objEn} and has ${c} left. How many did An have at first?`, `Sau khi cho bạn ${b} ${objVi}, An còn lại ${c} ${objVi}. Hỏi lúc đầu An có bao nhiêu ${objVi}?`); }
    else { form='inverse-relation'; answer=add ? a : b; text=add ? f(`If ${a} + ${b} = ${c}, then ${c} - ${b} = ?`, `Biết ${a} + ${b} = ${c}. Vậy ${c} - ${b} = ?`) : f(`If ${a} - ${b} = ${c}, then ${a} - ${c} = ?`, `Biết ${a} - ${b} = ${c}. Vậy ${a} - ${c} = ?`); }
  }
  const [solutionOp,left,right]=computationForAudit({kind:'arithmetic',op,a,b,c,form});
  const solution=`${left} ${solutionOp} ${right} = ${answer}`;
  const explanation = form==='compute'||form==='read-operation'||form==='quantity-change'||form==='check-result'
    ? f(`Calculate ${solution}.`,`Thực hiện phép tính: ${solution}.`)
    : f(`Use the inverse operation: ${solution}.`,`Dùng phép tính ngược để tìm số chưa biết: ${solution}.`);
  return {text,answer,explanation,wrong:numericOptions(answer,spec.max,[add ? Math.abs(a-b) : a+b, a, b, c],random),
    audit:{kind:'arithmetic',op,a,b,c,form,max:spec.max,regroup:spec.regroup,acrossTen:!!spec.acrossTen,digits:spec.digits??null, magnitude:Math.max(a,b,c),reasoning:level+1}};
}

function family(grade, topicId) {
  const suffix = topicId.replace(/^math(?:-en)?-g[1-5]-/u,'');
  const spec = arithmeticSpec(grade,suffix);
  return spec ? {generate:(level,template,r,en,effortTarget)=>arithmeticQuestion(spec,level,template,r,en,grade,effortTarget), forms:3} : rationalFamily(suffix) ?? fractionConceptFamily(suffix,numericOptions) ?? integerStructureFamily(grade,suffix,numericOptions) ?? numberFamily(suffix,numericOptions) ?? multiplicativeFamily(grade,suffix,numericOptions) ?? appliedMathFamily(grade,suffix,numericOptions) ?? coreMathFamily(grade,suffix,numericOptions) ?? basicMeasurementFamily(grade,suffix,numericOptions) ?? priorityMathFamily(grade,suffix,numericOptions) ?? priorityConceptFamily(grade,suffix,numericOptions) ?? prioritySpatialFamily(grade,suffix,numericOptions) ?? priorityGeometryFamily(grade,suffix,numericOptions);
}

export function coverageReport() {
  const rows=[];
  for (const subject of Object.values(curriculum.subjects)) for (const grade of Object.values(subject.grades)) {
    const mapped = new Set(Object.values(grade.semesters).flatMap(s=>s.lessons.flatMap(l=>l.topicIds)));
    for (const topic of Object.values(grade.topics)) {
      const supported = subject.id===1 ? !!(earlyEnglishFamily(topic.id) ?? englishFamily(topic.id)) : subject.id===3 ? !!vietnameseFamily(topic.id) : (subject.id===0 || subject.id===2) && !!family(grade.grade,topic.id);
      rows.push({subject:subject.id,grade:grade.grade,topic:topic.id,semester:topic.semester,
        status:!mapped.has(topic.id)?'unmapped':supported?'implemented':'missing',needsReview:!!topic.needsReview});
    }
  }
  return rows;
}
export function assertReleaseReady() {
  const blocked = coverageReport().filter(t=>t.status!=='implemented');
  if (blocked.length) fail('BANK_CURRICULUM_INCOMPLETE', `${blocked.length} topics unavailable; do not replace v3 banks`);
}

export function generateTopic({subject,grade,topicId,level,seed=curriculum.curriculumVersion,excludeContent=null}) {
  if (!LEVELS.includes(level)) fail('BANK_INVALID_LEVEL', level);
  const g=curriculum.subjects[String(subject)]?.grades[String(grade)];
  const topic=g?.topics[topicId];
  if (!topic) fail('BANK_UNKNOWN_TOPIC',topicId);
  if (!Object.values(g.semesters).some(s=>s.lessons.some(l=>l.topicIds.includes(topicId)))) fail('BANK_UNMAPPED_TOPIC',topicId);
  const handler=subject===1?(earlyEnglishFamily(topicId) ?? englishFamily(topicId)):subject===3?vietnameseFamily(topicId):(subject===0||subject===2)&&family(grade,topicId);
  if (!handler) fail('BANK_TOPIC_NOT_IMPLEMENTED',topicId);
  const r=seededRandom(`${seed}|${subject}|${grade}|${topicId}|${level}`);
  const levelIndex=LEVELS.indexOf(level), seen=new Set(), semanticSeen=new Set(), out=[];
  let mentalCount=0, rejectedForSlot=0;
  const correctSlots=shuffle(Array.from({length:QUESTIONS_PER_TOPIC},(_,i)=>i%4),r);
  // Independent of ordering in JSON, stable within this curriculum and fixed seed.
  const idBase=hash(`${curriculum.curriculumVersion}|${topicId}|${level}`)*100;
  for(let attempts=0;out.length<QUESTIONS_PER_TOPIC && attempts<10000;attempts++) {
    const math=subject===0||subject===2;
    const effortTarget=mentalCount<30&&out.length<30?'mental':'paper';
    const draft=handler.generate(levelIndex,(handler.flexForms||math ? attempts : out.length)%handler.forms,r,subject===2,effortTarget);
    const effort=math?classifyEffort(grade,topicId,draft):'mental';
    draft.text=draft.text.replace(/^\p{Ll}/u,c=>c.toLocaleUpperCase(subject===2||subject===1?'en':'vi'));
    if(math&&effortTarget==='mental'&&effort==='paper'&&rejectedForSlot++<120)continue;
    if(math){
      const computation=computationForAudit(draft.audit);
      if(computation){
        const [op,left,right]=computation;
        const max=effort==='mental'?Math.min(draft.audit.max,mentalLimit(grade)):draft.audit.max;
        const replacement=arithmeticDistractors({answer:Number(draft.answer),max,op,left,right,text:draft.text,r});
        if(!replacement)continue;
        draft.wrong=replacement.wrong;
        draft.audit.distractorReasons=replacement.reasons;
        draft.audit.distractorConstraints=replacement.constraints;
      }
    }
    if(subject===1&&!draft.speech)draft.speech=mixedEnglishSpeech(draft);
    const key=questionContentKey(draft);
    if(seen.has(key)||excludeContent?.has(key)||draft.audit.semanticKey&&semanticSeen.has(draft.audit.semanticKey)) continue;
    seen.add(key);rejectedForSlot=0;if(effort==='mental')mentalCount++;
    if(draft.audit.semanticKey) semanticSeen.add(draft.audit.semanticKey);
    const correct=correctSlots[out.length],options=[...draft.wrong];
    options.splice(correct,0,String(draft.answer));
    if(options.length!==4||new Set(options).size!==4) fail('BANK_INVALID_OPTIONS',topicId);
    out.push({id:idBase+out.length,subject,topic:topic.id,topicName:topic.name,semester:topic.semester,
      text:draft.text,options,correct,effort,explanation:draft.explanation,category:topic.id,...(draft.speech?{speech:draft.speech}:{}),...(draft.visual?{visual:draft.visual}:{}),audit:draft.audit});
  }
  if(out.length!==QUESTIONS_PER_TOPIC) fail('BANK_UNIQUE_SHORTAGE',`${topicId}/${level}: ${out.length}`);
  return out;
}

// Production generation is deliberately blocked. The preview command uses generateTopic only.
export function generateGradeBank(grade,level) {
  assertReleaseReady();
  const questions=[];
  for(const subject of Object.values(curriculum.subjects)) {
    for(const topic of Object.values(subject.grades[String(grade)].topics)) {
      questions.push(...generateTopic({subject:subject.id,grade,topicId:topic.id,level}));
    }
  }
  if(new Set(questions.map(q=>q.id)).size!==questions.length) fail('BANK_ID_COLLISION', `${grade}/${level}`);
  return {grade,level,version:TARGET_BANK_VERSION,curriculumVersion:curriculum.curriculumVersion,questions};
}

// Preview-only mixed-version release candidate for the three priority subjects.
// Runtime v4 and diagram presentation must be integrated before enabling production.
export function generatePriorityPreviewBank(grade,level,subject,{seed=curriculum.curriculumVersion}={}){
 if(![0,1,2].includes(subject)) fail('BANK_SUBJECT_NOT_IN_PRIORITY',subject);
 const g=curriculum.subjects[String(subject)]?.grades[String(grade)];
 if(!g||!LEVELS.includes(level)) fail('BANK_INVALID_SELECTION',`${grade}/${level}/${subject}`);
 const blocked=coverageReport().filter(r=>r.subject===subject&&r.grade===grade&&r.status!=='implemented');
 if(blocked.length) fail('BANK_CURRICULUM_INCOMPLETE',blocked.map(r=>r.topic).join(','));
 const questions=[],used=new Set(),ids=new Set();
 for(const topic of Object.values(g.topics)){
  const group=generateTopic({subject,grade,topicId:topic.id,level,seed,excludeContent:used});
  for(const q of group){const k=questionContentKey(q);if(used.has(k))fail('BANK_DUPLICATE_CONTENT',topic.id);if(ids.has(q.id))fail('BANK_ID_COLLISION',q.id);ids.add(q.id);used.add(k);questions.push(q);}
 }
 return {grade,level,subject,version:TARGET_BANK_VERSION,curriculumVersion:curriculum.curriculumVersion,questions};
}
