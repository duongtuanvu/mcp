import {diagramDataUrl} from './game/question-visual.mjs';
import {accessibleQuestionText} from './game/question-content.mjs';
import { GRADES, LEVELS, SUBJECTS, bankUrl, validateBank, bankVersionForSubject } from './game/rules.mjs';
import { LETTERS,topicLabel,listTopics,distinctQuestions,createWorksheet,gradeWorksheet } from './practice-core.mjs';
import './practice.css';
const root=document.querySelector('[data-practice]');
if(root)initialize(root);
function initialize(root){
 const get=id=>root.querySelector('#practice-'+id);
 const grade=get('grade'),subject=get('subject'),level=get('level'),topic=get('topic'),count=get('count');
 const status=root.querySelector('[data-practice-status]'),output=root.querySelector('[data-practice-output]'),actions=root.querySelector('[data-practice-actions]'),result=root.querySelector('[data-practice-result]'),generate=root.querySelector('[data-practice-generate]');
 const mode=root.dataset.practice;
 let bank=[],questions=[],answers=[],submitted=false,page=0,pending=null,revision=0,exporting=false,meta=null;
 const query=new URLSearchParams(location.search);
 const pick=(select,value)=>{if(value!==null&&[...select.options].some(o=>o.value===value))select.value=value;};
 pick(grade,query.get('grade'));pick(subject,query.get('subject'));pick(level,query.get('level'));if(count)pick(count,query.get('count'));
 const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 const say=text=>{status.textContent=text;};
 const diagram=q=>{const img=el('img','practice-diagram');img.src=diagramDataUrl(q.visual);img.alt='Hình minh họa câu hỏi';img.style.cssText='display:block;max-width:100%;width:520px;height:auto;margin:8px auto;';return img;};
 const updateCounts=()=>{if(!count)return;const max=distinctQuestions(bank,topic.value).length;for(const option of count.options)option.disabled=Number(option.value)>max;if(count.selectedOptions[0]?.disabled){const valid=[...count.options].filter(o=>!o.disabled);if(valid.length)count.value=valid.at(-1).value;}};
 const metadata=()=>({grade:Number(grade.value),subject:SUBJECTS.find(s=>s.id===Number(subject.value)).name,level:LEVELS.find(l=>l.id===level.value).name,topic:topic.value?topicLabel(topic.value):'Tổng hợp'});
 const title=m=>'Luyện tập lớp '+m.grade+' · '+m.subject+' · '+m.level+' · '+m.topic;
 const clear=()=>{questions=[];answers=[];submitted=false;meta=null;output.replaceChildren();actions.hidden=true;result.textContent='';};
 const controls=ready=>{topic.disabled=!ready;if(generate)generate.disabled=!ready;};
 const answerText=q=>LETTERS[q.correct]+'. '+q.options[q.correct]+' — '+q.explanation;
 function card(q,i,interactive){
  const art=el('article','portal-card practice-question');
  if(q.context)art.append(el('p','exam-meta',q.context));
  const field=el('fieldset','practice-question-field');
  field.append(el('legend',null,'Câu '+(i+1)+'. '+accessibleQuestionText(q)));if(q.visual)field.append(diagram(q));
  const options=el('div','practice-options');
  q.options.forEach((option,index)=>{
   const label=el(interactive?'label':'div','practice-option');
   if(interactive){
    const input=el('input');input.type='radio';input.name='practice-q-'+i;input.value=String(index);input.checked=answers[i]===index;input.disabled=submitted;
    input.addEventListener('change',()=>{if(!submitted){answers[i]=index;result.textContent=answers.filter(a=>a!==null).length+'/'+questions.length+' câu đã trả lời';}});
    label.append(input);
   }
   label.append(el('span',null,LETTERS[index]+'. '+option));
   if(interactive&&submitted){if(index===q.correct)label.classList.add('correct');else if(index===answers[i])label.classList.add('incorrect');}
   options.append(label);
  });
  field.append(options);art.append(field);
  if(!interactive){const detail=el('details','practice-explanation');detail.append(el('summary',null,'Xem đáp án và lời giải'),el('p',null,answerText(q)));art.append(detail);}
  else if(submitted)art.append(el('p','practice-explanation',answerText(q)));
  return art;
 }
 function renderLibrary(){
  clear();const pool=distinctQuestions(bank,topic.value),pages=Math.max(1,Math.ceil(pool.length/10));page=Math.min(Math.max(0,page),pages-1);
  output.append(el('h2',null,title(metadata())),el('p','exam-meta',pool.length+' câu khác nhau · Trang '+(page+1)+'/'+pages));
  pool.slice(page*10,page*10+10).forEach((q,i)=>output.append(card(q,page*10+i,false)));
  actions.hidden=!pool.length;actions.querySelector('[data-practice-prev]').disabled=page===0;actions.querySelector('[data-practice-next]').disabled=page>=pages-1;actions.querySelector('[data-practice-page]').textContent=(page+1)+' / '+pages;
  actions.querySelector('[data-practice-create]').href='/tao-de-thi/?'+new URLSearchParams({grade:grade.value,subject:subject.value,level:level.value,topic:topic.value});
 }
 function renderWorksheet(){
  output.replaceChildren();output.append(el('h2',null,title(meta)),el('p','exam-meta',questions.length+' câu trắc nghiệm · Chọn một đáp án mỗi câu'));
  questions.forEach((q,i)=>output.append(card(q,i,true)));actions.hidden=false;actions.querySelector('[data-practice-submit]').disabled=submitted;
 }
 async function load(){
  const rev=++revision;pending?.abort();const controller=new AbortController();pending=controller;const timer=setTimeout(()=>controller.abort(),15000);
  bank=[];page=0;clear();controls(false);say('Đang tải bộ câu hỏi…');
  try{
   const g=Number(grade.value),s=Number(subject.value),l=level.value;
   if(!GRADES.includes(g)||!LEVELS.some(x=>x.id===l)||!SUBJECTS.some(x=>x.id===s))throw Error('Thiết lập không hợp lệ.');
   const res=await fetch(bankUrl(g,l,s),{signal:controller.signal,credentials:'omit'});if(!res.ok)throw Error('Không tải được bộ câu hỏi.');
   const data=await res.json();if(data.version!==bankVersionForSubject(s))throw Error('Phiên bản câu hỏi chưa khớp.');
   const loaded=validateBank(data,g,l,s);if(rev!==revision)return;
   bank=loaded;topic.replaceChildren(new Option('Tất cả chủ đề',''),...listTopics(bank).map(t=>new Option(t.label+' ('+t.count+')',t.key)));
   pick(topic,query.get('topic'));query.delete('topic');updateCounts();controls(true);say('Có '+distinctQuestions(bank,topic.value).length+' câu khác nhau.');
   if(mode==='library')renderLibrary();
  }catch{if(rev!==revision)return;say('Không tải được bài tập. Kiểm tra mạng và thử lại.');const retry=el('button','cta secondary','Thử lại');retry.type='button';retry.onclick=()=>void load();output.replaceChildren(retry);}
  finally{clearTimeout(timer);if(pending===controller)pending=null;}
 }
 [grade,subject,level].forEach(n=>n.addEventListener('change',()=>void load()));
 topic.addEventListener('change',()=>{page=0;updateCounts();say('Có '+distinctQuestions(bank,topic.value).length+' câu khác nhau.');if(mode==='library')renderLibrary();else clear();});
 if(mode==='library'){
  actions.querySelector('[data-practice-prev]').onclick=()=>{page--;renderLibrary();output.scrollIntoView({block:'start'});};
  actions.querySelector('[data-practice-next]').onclick=()=>{page++;renderLibrary();output.scrollIntoView({block:'start'});};
 }else{
  count.addEventListener('change',clear);
  generate.onclick=()=>{if(!bank.length)return;try{const next=createWorksheet(bank,{topic:topic.value,count:Number(count.value)});clear();questions=next;answers=Array(next.length).fill(null);meta=metadata();renderWorksheet();result.textContent='0/'+questions.length+' câu đã trả lời';say('Đề đã sẵn sàng.');}catch(error){say(error.message);}};
  actions.querySelector('[data-practice-submit]').onclick=()=>{
   if(submitted||!questions.length)return;const score=gradeWorksheet(questions,answers);
   if(score.answered<score.total&&!window.confirm('Còn '+(score.total-score.answered)+' câu chưa trả lời. Nộp bài?'))return;
   submitted=true;renderWorksheet();result.textContent='Kết quả: '+score.correct+'/'+score.total+' câu đúng ('+score.percent+'%). Đã trả lời '+score.answered+'/'+score.total+'.';result.scrollIntoView({block:'nearest'});
  };
  const model=()=>({meta:{...meta},questions:questions.slice(),includeKey:actions.querySelector('[data-practice-key]').checked});
  actions.querySelector('[data-practice-print]').onclick=async()=>{
   if(!questions.length)return;const m=model(),print=el('section','practice-print');
   print.append(el('h1',null,'MONSTER MATH — PHIẾU LUYỆN TẬP'),el('p',null,title(m.meta)),el('p',null,'Họ tên: ________________________   Ngày: ______________'));
   m.questions.forEach((q,i)=>{const block=el('div','practice-print-question');block.append(el('h3',null,'Câu '+(i+1)+'. '+accessibleQuestionText(q)));if(q.visual)block.append(diagram(q));q.options.forEach((o,j)=>block.append(el('p',null,LETTERS[j]+'. '+o)));print.append(block);});
   if(m.includeKey){const key=el('section','practice-print-key');key.append(el('h2',null,'Đáp án và lời giải'));m.questions.forEach((q,i)=>key.append(el('p','practice-print-answer',(i+1)+'. '+answerText(q))));print.append(key);}
   document.querySelectorAll('.practice-print').forEach(n=>n.remove());document.body.append(print);
   try{await Promise.all([...print.querySelectorAll('img')].map(img=>img.decode()));window.addEventListener('afterprint',()=>print.remove(),{once:true});window.print();}catch{print.remove();say('BANK_DIAGRAM_PRINT: Không tải được hình để in.');}
  };
  const pdf=actions.querySelector('[data-practice-pdf]');
  pdf.onclick=async()=>{if(exporting||!questions.length)return;exporting=true;pdf.disabled=true;const m=model();
   try{const {exportWorksheetPdf}=await import('./practice-pdf.mjs');await exportWorksheetPdf(m);say('Đã tạo PDF; kiểm tra mục tải xuống của trình duyệt.');}
   catch{say('Chưa tạo được PDF. Dùng In / lưu PDF để thay thế.');}
   finally{exporting=false;pdf.disabled=false;}
  };
 }
 void load();
}
