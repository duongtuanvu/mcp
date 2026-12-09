import {loadStudyQuestions} from '../game/question-bank-source.mjs';
import {QuestionVisual} from '../components/QuestionVisual';
import {speakQuestion,stopSpeaking,speechSupported} from '../game/speech';
import { useEffect, useRef, useState } from 'react';
import type { Difficulty, Question } from '../types';
import type { AssessmentRecord } from './types';
import { ASSESSMENT_COUNT, createAssessment, summarizeAssessment, topicBand, practiceHref } from './core.mjs';
import { GRADES, SUBJECTS, LEVELS, bankVersionForSubject } from '../game/rules.mjs';
import { TOPIC_LABELS } from '../learning/types';
import './assessment.css';

type Settings={grade:number; subject:number; level:Difficulty};
type Props={initial?:Settings; fixedGrade?:boolean; onSave?:(record:AssessmentRecord)=>boolean};
const labels:Record<string,string>={strong:'Làm tốt trong bài này',review:'Nên ôn lại',developing:'Đang củng cố',insufficient:'Chưa đủ câu để nhận xét'};
const subjectName=(subject:number)=>SUBJECTS.find((s:{id:number})=>s.id===subject)?.name||'Môn học';
export const levelName=(level:Difficulty)=>LEVELS.find((l:{id:string})=>l.id===level)?.name||level;
const topicName=(key:string)=>TOPIC_LABELS[key]||(key==='other'?'Khác':key.replace(/-/g,' '));

export function AssessmentSummary({record,links=true}:{record:AssessmentRecord;links?:boolean}){
 const rows=[...record.topics].sort((a,b)=>a.correct/a.total-b.correct/b.total||a.key.localeCompare(b.key));
 const review=rows.filter(t=>topicBand(t)==='review');
 const current=record.questionSource==='json'||record.bankVersion===bankVersionForSubject(record.subject);
 return <div className="assessment-summary">
  <p className="assessment-kicker">Lớp {record.grade} · {subjectName(record.subject)} · {levelName(record.level)} · {record.questionSource==='json'?'Bộ câu hỏi JSON':'Bank v'+record.bankVersion}</p>
   {!current&&<p className="assessment-note">Ngân hàng cũ; hãy đánh giá lại để nhận gợi ý hiện tại.</p>}
  <div className="assessment-score"><strong>{record.correct}/{record.total}</strong><span>{Math.round(100*record.correct/record.total)}% câu đúng</span></div>
  <h3>Kết quả từng chủ đề</h3>
  <div className="assessment-topics">{rows.map(t=><article key={t.key} className="assessment-topic">
   <div><strong>{topicName(t.key)}</strong><span>{t.correct}/{t.total} câu đúng</span></div>
   <progress max={t.total} value={t.correct} aria-label={topicName(t.key)+': '+t.correct+'/'+t.total} />
   <p>{labels[topicBand(t)]}</p>
   {links&&current&&topicBand(t)!=='strong'&&<a href={practiceHref(record,t.key)} target="_blank" rel="noopener noreferrer">Luyện thêm chủ đề này (mở tab mới)</a>}
  </article>)}</div>
  {links&&current&&<div className="assessment-advice"><h3>Gợi ý cho lần học tiếp theo</h3>
   <p>{review.length?'Ưu tiên chủ đề có tỷ lệ đúng thấp trong lần làm này.':'Chưa có chủ đề đủ dữ liệu để xác định cần ưu tiên ôn; tiếp tục luyện và thử lại bằng đề khác.'}</p>
   <a className="assessment-button" href={practiceHref(record)} target="_blank" rel="noopener noreferrer">Tạo đề luyện tập tổng hợp</a>
  </div>}
  <p className="assessment-note">Nhận xét dựa trên số câu của lần làm này: ít nhất 4 câu mỗi chủ đề; từ 80% là làm tốt, dưới 60% nên ôn lại. Không phải kết luận năng lực chuẩn hóa và không tự thay đổi độ khó của bé.</p>
 </div>;
}
export function AssessmentPanel({initial,fixedGrade=false,onSave}:Props){
 const [settings,setSettings]=useState<Settings>(initial||{grade:3,subject:0,level:'medium'});
 const [questions,setQuestions]=useState<Question[]>([]);
 const [answers,setAnswers]=useState<Array<number|null>>([]);
 const [index,setIndex]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const questionSource=useRef<'json'|'generated'>('generated');
 const [record,setRecord]=useState<AssessmentRecord|null>(null),[saved,setSaved]=useState(false);
 const controller=useRef<AbortController|null>(null);
 const heading=useRef<HTMLHeadingElement|null>(null);
 const working=questions.length>0&&!record;
 useEffect(()=>()=>{controller.current?.abort();stopSpeaking();},[]);
 useEffect(()=>{stopSpeaking();},[index,record,questions.length]);
 useEffect(()=>{if(questions.length)heading.current?.focus();},[index,questions.length,record]);
 async function start(){
  if(loading||working)return;
  controller.current?.abort();const ctrl=new AbortController();controller.current=ctrl;
  const timer=setTimeout(()=>ctrl.abort(),15000);
  setLoading(true);setError('');
  try{
   const {source,questions:bank}=await loadStudyQuestions(settings.grade,settings.level,settings.subject,{signal:ctrl.signal});
   const selected=createAssessment(bank) as Question[];
   if(ctrl.signal.aborted||controller.current!==ctrl)return;
   questionSource.current=source==='json'?'json':'generated';
   setQuestions(selected);setAnswers(Array(selected.length).fill(null));setIndex(0);setRecord(null);setSaved(false);
  }catch(e){if(controller.current===ctrl)setError(e instanceof Error&&e.name!=='AbortError'?e.message:'Tải câu hỏi bị gián đoạn. Hãy thử lại.');}
  finally{clearTimeout(timer);if(controller.current===ctrl){controller.current=null;setLoading(false);}}
 }
 function submit(){
  if(!working)return;
  const missing=answers.findIndex(a=>a===null);
  if(missing!==-1){setError('Còn câu chưa trả lời. Hãy hoàn thành trước khi nộp.');setIndex(missing);return;}
  try{
   const id=crypto.randomUUID();
   setRecord(summarizeAssessment(questions,answers,{...settings,id,createdAt:Date.now(),questionSource:questionSource.current}) as AssessmentRecord);setError('');
  }catch(e){setError(e instanceof Error?e.message:'Không thể chấm bài.');}
 }
 function cancel(){
  if(!window.confirm('Dừng bài đánh giá? Các câu trả lời hiện tại sẽ bị bỏ.'))return;
  setQuestions([]);setAnswers([]);setIndex(0);setError('');
 }
 const q=questions[index];
 return <div className="assessment-panel">
  <h2 ref={heading} tabIndex={-1}>{record?'Báo cáo lần đánh giá':working?'Bài đánh giá của con':'Chọn bài đánh giá'}</h2>
  {!working&& !record && <><div className="assessment-fields">
   <label>Khối lớp<select disabled={loading||fixedGrade} value={settings.grade} onChange={e=>setSettings(s=>({...s,grade:Number(e.target.value)}))}>{GRADES.map((g:number)=><option key={g} value={g}>Lớp {g}</option>)}</select></label>
   <label>Môn học<select disabled={loading} value={settings.subject} onChange={e=>setSettings(s=>({...s,subject:Number(e.target.value)}))}>{SUBJECTS.map((s:{id:number;name:string})=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <label>Độ khó<select disabled={loading} value={settings.level} onChange={e=>setSettings(s=>({...s,level:e.target.value as Difficulty}))}>{LEVELS.map((l:{id:string;name:string})=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
  </div><p>20 câu; chọn 5 chủ đề, 4 câu/chủ đề, không đại diện toàn bộ chương trình lớp. Không giới hạn thời gian; có thể xem lại trước khi nộp bài.</p><button type="button" className="assessment-button" disabled={loading} onClick={()=>void start()}>{loading?'Đang tải…':'Bắt đầu đánh giá'}</button></>}
  {working&&q&&<>
   <p role="status">Câu {index+1}/{ASSESSMENT_COUNT} · Đã trả lời {answers.filter(a=>a!==null).length}/{ASSESSMENT_COUNT}</p>
   <progress max={ASSESSMENT_COUNT} value={answers.filter(a=>a!==null).length} aria-label="Số câu đã trả lời" />
   <fieldset className="assessment-question"><legend>{q.speech?.fallbackText||q.text}</legend>{q.context&&<p className="assessment-note">{q.context}</p>}<QuestionVisual visual={q.visual} study/>{q.speech&&speechSupported()&&<button type="button" className="assessment-button secondary" onClick={()=>speakQuestion(q.text,q.options,[1,2].includes(q.subject)?'en-US':'vi-VN',undefined,q.speech)}>Nghe câu hỏi</button>}
    {q.options.map((option,i)=><label key={i} className="assessment-option"><input type="radio" name="assessment-answer" checked={answers[index]===i} onChange={()=>{setAnswers(a=>a.map((v,n)=>n===index?i:v));setError('');}} />{String.fromCharCode(65+i)}. {option}</label>)}
   </fieldset>
   <div className="assessment-actions"><button type="button" className="assessment-button secondary" disabled={index===0} onClick={()=>setIndex(i=>i-1)}>Câu trước</button><button type="button" className="assessment-button" disabled={index===questions.length-1} onClick={()=>setIndex(i=>i+1)}>Câu sau</button><button type="button" className="assessment-button" onClick={submit}>Nộp bài</button><button type="button" className="assessment-button secondary" onClick={cancel}>Dừng bài</button></div>
  </>}
  {record&&<><AssessmentSummary record={record}/>
   <details><summary>Xem lại câu sai và lời giải</summary><ol className="assessment-review">{questions.map((question,i)=>answers[i]===question.correct?null:<li key={i}><strong>Câu {i+1}. {question.speech?.fallbackText||question.text}</strong><QuestionVisual visual={question.visual} study/><p>Đáp án của con: {question.options[answers[i]??0]}</p><p>Đáp án đúng: {question.options[question.correct]}. {question.explanation}</p></li>)}{record.correct===record.total&&<li>Tất cả câu đều đúng.</li>}</ol></details>
   <div className="assessment-actions">{onSave&&<button type="button" className="assessment-button" disabled={saved} onClick={()=>{if(onSave(record)){setSaved(true);setError('');}else setError('Không thể lưu vào hồ sơ đang chọn.');}}>{saved?'Đã lưu trên thiết bị':'Lưu vào hồ sơ bé'}</button>}<button type="button" className="assessment-button secondary" onClick={()=>{setRecord(null);setQuestions([]);setAnswers([]);setSaved(false);setError('');}}>Đánh giá lại</button></div>
   {saved&&<p className="assessment-note" role="status">Đã lưu bản tổng hợp trên thiết bị. Hệ thống sẽ thử đồng bộ theo cơ chế hồ sơ hiện có; chưa có xác nhận lưu trên máy chủ.</p>}
  </>}
  {error&&<p className="assessment-error" role="alert">{error}</p>}
 </div>;
}
