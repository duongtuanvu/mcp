import {diagramDataUrl} from './game/question-visual.mjs';
import {accessibleQuestionText} from './game/question-content.mjs';
import {GRADES, LEVELS, SUBJECTS, bankUrl, validateBank, bankVersionForSubject} from './game/rules.mjs';
import {LETTERS, topicLabel, listTopics, distinctQuestions, createWorksheet, gradeWorksheet, worksheetSession, updateWorksheetSession} from './practice-core.mjs';
import {speakQuestion, stopSpeaking, speechSupported} from './game/speech';
import './practice.css';
const root=document.querySelector('[data-practice]');
if(root)initialize(root);
function initialize(root){
 const get=id=>root.querySelector('#practice-'+id);
 const grade=get('grade'),subject=get('subject'),level=get('level'),topic=get('topic'),count=get('count');
 const status=root.querySelector('[data-practice-status]'),output=root.querySelector('[data-practice-output]'),actions=root.querySelector('[data-practice-actions]'),result=root.querySelector('[data-practice-result]'),generate=root.querySelector('[data-practice-generate]');
 const mode=root.dataset.practice,settings=root.querySelector('.practice-controls');
 let bank=[],questions=[],answers=[],submitted=false,page=0,pending=null,revision=0,exporting=false,meta=null,session=worksheetSession(),view='setup';
 const query=new URLSearchParams(location.search),segments=new Map();
 const pick=(select,value)=>{if(value!==null&&[...select.options].some(o=>o.value===value))select.value=value;};
 pick(grade,query.get('grade'));pick(subject,query.get('subject'));pick(level,query.get('level'));if(count)pick(count,query.get('count'));
 const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 const button=(text,cls,action)=>{const node=el('button',cls,text);node.type='button';node.onclick=action;return node;};
 const say=text=>{status.textContent=text;};
 const diagram=q=>{const img=el('img','practice-diagram');img.src=diagramDataUrl(q.visual);img.alt='Hình minh họa câu hỏi';return img;};
 const metadata=()=>({grade:Number(grade.value),subject:SUBJECTS.find(s=>s.id===Number(subject.value)).name,level:LEVELS.find(l=>l.id===level.value).name,topic:topic.value?topicLabel(topic.value):'Tổng hợp'});
 const title=m=>'Lớp '+m.grade+' · '+m.subject+' · '+m.level;
 const answerText=q=>LETTERS[q.correct]+'. '+q.options[q.correct]+' — '+q.explanation;
 const dispatch=event=>{session=updateWorksheetSession(session,event);({questions,answers,submitted}=session);};
 const newSession=items=>{session=worksheetSession(items);({questions,answers,submitted}=session);};
 function setView(next){view=next;root.dataset.view=next;settings.hidden=next==='preview'||next==='work';document.body.classList.toggle('practice-solving',next==='work');if(next==='preview'){output.before(actions);actions.prepend(status);}else if(next==='work'){output.after(actions);actions.prepend(status);}else{output.after(actions);settings.append(status);}stopSpeaking();}
 function clear(){newSession([]);meta=null;setView('setup');output.replaceChildren();actions.hidden=true;result.textContent='';}
 function focusOutput(){(view==='preview'?root:output).scrollIntoView({block:'start'});output.focus({preventScroll:true});}
 function syncSegments(){
  for(const [select,group] of segments)group.querySelectorAll('button').forEach((b,i)=>{b.setAttribute('aria-pressed',String(select.value===select.options[i].value));b.disabled=select.disabled||select.options[i].disabled;});
  const summary=root.querySelector('[data-practice-summary]');
  if(summary){const m=metadata();summary.replaceChildren(el('strong',null,'Đề của con'),el('p',null,title(m)+' · '+count.value+' câu'),el('small',null,m.topic));}
 }
 // Real selects remain the source of truth and the no-JS fallback.
 for(const select of [grade,subject,...(mode==='create'?[level,count]:[])]){
  const group=el('div','practice-segments segments-'+select.id.replace('practice-',''));group.setAttribute('role','group');group.setAttribute('aria-label',select.labels[0]?.textContent||'Chọn');
  for(const option of select.options)group.append(button(option.textContent,'',()=>{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));syncSegments();}));
  select.after(group);select.hidden=true;segments.set(select,group);
 }
 const updateCounts=()=>{if(!count)return;const max=distinctQuestions(bank,topic.value).length;for(const option of count.options)option.disabled=Number(option.value)>max;if(count.selectedOptions[0]?.disabled){const valid=[...count.options].filter(o=>!o.disabled);if(valid.length)count.value=valid.at(-1).value;}syncSegments();};
 const controls=ready=>{topic.disabled=!ready;if(generate)generate.disabled=!ready;syncSegments();};
 function card(q,i,kind){
  const interactive=kind==='work',art=el('article','portal-card practice-question');
  if(q.context)art.append(el('p','practice-context',q.context));
  const field=el('fieldset','practice-question-field');field.append(el('legend',null,(interactive?'':'Câu '+(i+1)+'. ')+accessibleQuestionText(q)));if(q.visual)field.append(diagram(q));
  const options=el('div','practice-options');if(q.options.some(o=>String(o).length>32))options.classList.add('options-long');
  q.options.forEach((option,index)=>{
   const label=el(interactive?'label':'div','practice-option');
   if(interactive){const input=el('input');input.type='radio';input.name='practice-q-'+i;input.value=String(index);input.checked=answers[i]===index;input.disabled=submitted;input.addEventListener('change',()=>{dispatch({type:'answer',index:i,answer:index});updateNavigator();});label.append(input);}
   label.append(el('span','practice-letter',LETTERS[index]),el('span','practice-option-text',option));
   if(interactive&&submitted){if(index===q.correct)label.classList.add('correct');else if(index===answers[i])label.classList.add('incorrect');}
   options.append(label);
  });field.append(options);art.append(field);
  if(kind==='library'){const detail=el('details','practice-explanation');detail.append(el('summary',null,'Xem đáp án và lời giải'),el('p',null,answerText(q)));art.append(detail);}
  else if(interactive&&submitted){art.append(el('p','practice-answer-status',answers[i]===q.correct?'Đúng rồi!':answers[i]===null?'Con chưa trả lời câu này.':'Cùng xem lại cách giải nhé.'),el('p','practice-explanation',answerText(q)));}
  return art;
 }
 function renderLibrary(){
  clear();page=Math.max(0,page);const m=metadata();
  if(!topic.value){
   const header=el('div','section-heading');header.append(el('h2',null,m.subject+' lớp '+m.grade));output.append(header);
   const label=el('label','topic-search-label','Tìm chủ đề'),search=el('input','topic-search');search.type='search';search.placeholder='Ví dụ: phép nhân, hình học';search.id='topic-search';label.htmlFor=search.id;output.append(label,search);
   const list=el('div','practice-topic-list'),empty=el('p','exam-meta','Không tìm thấy chủ đề. Thử từ khóa khác nhé.');empty.hidden=true;
   const rows=listTopics(bank).map((t,i)=>{const b=button('','practice-topic-row',()=>{topic.value=t.key;topic.dispatchEvent(new Event('change',{bubbles:true}));focusOutput();});const icon=el('span','topic-symbol', ['×','÷','＋','▱'][i%4]);icon.setAttribute('aria-hidden','true');const copy=el('span','topic-copy');copy.append(el('strong',null,t.label),el('small',null,'Xem câu hỏi và lời giải'));b.append(icon,copy,el('span','topic-count',t.count+' câu'));list.append(b);return {b,label:t.label};});
   const normalize=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/đ/g,'d').toLowerCase();
   search.addEventListener('input',()=>{let n=0;for(const row of rows){row.b.hidden=!normalize(row.label).includes(normalize(search.value.trim()));if(!row.b.hidden)n++;}empty.hidden=n>0;});
   output.append(list,empty);const shortcut=el('aside','practice-summary');shortcut.append(el('strong',null,'Muốn ôn tổng hợp?'));const a=el('a','cta','Tạo đề 10 câu');a.href='/tao-de-thi/?'+new URLSearchParams({grade:grade.value,subject:subject.value,level:level.value});shortcut.append(a);output.append(shortcut);return;
  }
  const pool=distinctQuestions(bank,topic.value),pages=Math.max(1,Math.ceil(pool.length/10));page=Math.min(page,pages-1);
  output.append(button('Tất cả chủ đề','text-action',()=>{topic.value='';page=0;renderLibrary();focusOutput();}),el('h2',null,m.topic),el('p','exam-meta',title(m)+' · '+pool.length+' câu · Trang '+(page+1)+'/'+pages));
  pool.slice(page*10,page*10+10).forEach((q,i)=>output.append(card(q,page*10+i,'library')));
  actions.hidden=!pool.length;actions.querySelector('[data-practice-prev]').disabled=page===0;actions.querySelector('[data-practice-next]').disabled=page>=pages-1;actions.querySelector('[data-practice-page]').textContent=(page+1)+' / '+pages;
  actions.querySelector('[data-practice-create]').href='/tao-de-thi/?'+new URLSearchParams({grade:grade.value,subject:subject.value,level:level.value,topic:topic.value});
 }
 function updateNavigator(){
  const answered=answers.filter(a=>a!==null).length;
  result.textContent=submitted?'Kết quả: '+gradeWorksheet(questions,answers).correct+'/'+questions.length+' câu đúng.':answered+'/'+questions.length+' câu đã trả lời';
  output.querySelectorAll('[data-question-index]').forEach(b=>{const i=Number(b.dataset.questionIndex);b.className='question-dot'+(answers[i]!==null?' answered':'')+(session.flags.includes(i)?' flagged':'')+(submitted?(answers[i]===questions[i].correct?' is-correct':' is-incorrect'):'');b.setAttribute('aria-current',String(i===session.index));b.setAttribute('aria-label','Câu '+(i+1)+(answers[i]!==null?', đã trả lời':', chưa trả lời')+(session.flags.includes(i)?', đã đánh dấu':'')+(submitted?(answers[i]===questions[i].correct?', đúng':', cần xem lại'):''));});
 }
 function renderWorksheet(){
  output.replaceChildren();actions.hidden=false;actions.querySelector('[data-practice-start]').hidden=view==='work';actions.querySelector('[data-practice-submit]').hidden=view!=='work'||submitted||session.index===questions.length-1;actions.querySelector('.practice-export').hidden=view==='work'&&!submitted;
  if(view==='preview'){
   output.append(el('p','portal-eyebrow','Đề đã sẵn sàng'),el('h2',null,title(meta)),el('p','exam-meta',meta.topic+' · '+questions.length+' câu. Xem trước một vài câu ở dưới.'));
   questions.slice(0,3).forEach((q,i)=>output.append(card(q,i,'preview')));
   if(questions.length>3)output.append(el('p','exam-meta','Đang xem trước 3/'+questions.length+' câu. PDF chứa đầy đủ đề.'));
   result.textContent='';return;
  }
  const i=session.index,q=questions[i],top=el('div','practice-work-heading');
  top.append(button('Về xem đề','text-action',()=>{setView('preview');renderWorksheet();focusOutput();}),el('span','exam-meta',title(meta)));
  if(speechSupported())top.append(button('Nghe câu hỏi','practice-speak',()=>speakQuestion(accessibleQuestionText(q),q.options,Number(subject.value)===2?'en-US':'vi-VN',undefined,q.speech)));
  output.append(top);
  if(submitted){const score=gradeWorksheet(questions,answers);const scoreBox=el('section','practice-score');scoreBox.append(el('strong',null,score.correct+'/'+score.total+' câu đúng'),el('span',null,'Cùng xem lời giải để hiểu bài hơn nhé.'));output.append(scoreBox);}
  output.append(el('h2','practice-current-title','Câu '+(i+1)+' / '+questions.length));
  const progress=el('progress','practice-progress');progress.value=i+1;progress.max=questions.length;progress.setAttribute('aria-label','Vị trí câu hỏi');output.append(progress,el('span','practice-topic-tag',topicLabel(q.category)),card(q,i,'work'));
  if(!submitted){const flag=button(session.flags.includes(i)?'Đã đánh dấu để xem lại':'Đánh dấu để xem lại','practice-flag',()=>{dispatch({type:'flag',index:i});flag.textContent=session.flags.includes(i)?'Đã đánh dấu để xem lại':'Đánh dấu để xem lại';flag.setAttribute('aria-pressed',String(session.flags.includes(i)));updateNavigator();});flag.setAttribute('aria-pressed',String(session.flags.includes(i)));output.append(flag);}
  const nav=el('nav','question-navigator');nav.setAttribute('aria-label','Chuyển đến câu hỏi');
  questions.forEach((_,j)=>{const b=button(String(j+1),'question-dot',()=>go(j));b.dataset.questionIndex=String(j);nav.append(b);});output.append(nav);
  const footer=el('div','practice-question-nav');const previous=button('Câu trước','cta secondary',()=>go(i-1));previous.disabled=i===0;footer.append(previous);
  if(i<questions.length-1)footer.append(button('Câu tiếp','cta',()=>go(i+1)));else if(!submitted)footer.append(button('Nộp bài','cta',submit));else footer.append(button('Xem lại từ đầu','cta',()=>go(0)));
  output.append(footer);updateNavigator();
 }
 function go(index){dispatch({type:'go',index});stopSpeaking();renderWorksheet();focusOutput();}
 function submit(){
  if(submitted||!questions.length)return;const score=gradeWorksheet(questions,answers);
  if(score.answered<score.total&&!window.confirm('Còn '+(score.total-score.answered)+' câu chưa trả lời. Nộp bài?'))return;
  dispatch({type:'submit'});renderWorksheet();focusOutput();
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
   pick(topic,query.get('topic'));query.delete('topic');updateCounts();controls(true);say('Có '+distinctQuestions(bank,topic.value).length+' câu khác nhau.');if(mode==='library')renderLibrary();
  }catch{if(rev!==revision)return;say('Không tải được bài tập. Kiểm tra mạng và thử lại.');output.replaceChildren(button('Thử lại','cta secondary',()=>void load()));}
  finally{clearTimeout(timer);if(pending===controller)pending=null;}
 }
 [grade,subject,level].forEach(n=>n.addEventListener('change',()=>void load()));
 topic.addEventListener('change',()=>{page=0;updateCounts();say('Có '+distinctQuestions(bank,topic.value).length+' câu khác nhau.');if(mode==='library')renderLibrary();else clear();syncSegments();});
 if(mode==='library'){
  actions.querySelector('[data-practice-prev]').onclick=()=>{page--;renderLibrary();focusOutput();};
  actions.querySelector('[data-practice-next]').onclick=()=>{page++;renderLibrary();focusOutput();};
 }else{
  count.addEventListener('change',()=>{clear();syncSegments();});
  generate.onclick=()=>{if(!bank.length)return;try{const next=createWorksheet(bank,{topic:topic.value,count:Number(count.value)});clear();newSession(next);meta=metadata();setView('preview');renderWorksheet();focusOutput();say('Đề đã sẵn sàng.');}catch(error){say(error.message);}};
  actions.querySelector('[data-practice-start]').onclick=()=>{say('');setView('work');renderWorksheet();focusOutput();};
  actions.querySelector('[data-practice-submit]').onclick=submit;
  actions.querySelector('[data-practice-edit]').onclick=()=>{if(!submitted&&answers.some(a=>a!==null)&&!window.confirm('Sửa thiết lập sẽ bỏ bài làm hiện tại. Tiếp tục?'))return;clear();syncSegments();settings.scrollIntoView({block:'start'});generate.focus();};
  window.addEventListener('beforeunload',event=>{if(!submitted&&answers.some(a=>a!==null)){event.preventDefault();event.returnValue='';}});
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
  }; }
 syncSegments();void load();
}
