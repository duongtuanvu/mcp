import { chooseQuestions, shuffleOptions, questionContentKey } from './game/rules.mjs';
import {CURRICULUM_LABELS} from './game/curriculum-index.mjs';
export const LETTERS=['A','B','C','D'];
const LABELS={
 'word-problem':'Toán có lời văn',reasoning:'Tư duy và suy luận',geometry:'Hình học',vocabulary:'Từ vựng',grammar:'Ngữ pháp / từ loại',punctuation:'Dấu câu',
 'contextual-vocabulary':'Từ vựng theo ngữ cảnh','subject-verb-agreement':'Hòa hợp chủ ngữ và động từ','reading-inference':'Đọc hiểu và suy luận','event-order':'Trình tự sự việc',questions:'Câu hỏi','reading-reasoning':'Đọc hiểu và lập luận','timeline-inference':'Suy luận thời gian','grammar-in-context':'Ngữ pháp theo ngữ cảnh','multi-sentence-reading':'Đọc hiểu nhiều câu','cause-effect-reading':'Đọc hiểu nguyên nhân – kết quả'
};
// Labels for independently authored static Vietnamese banks. Keep the generated curriculum index untouched.
const AUTHORED_VI_LABELS=Object.freeze({
 'vi-g1-phonics-b01':'Âm và chữ','vi-g1-spelling':'Chính tả','vi-g1-sentences':'Từ và câu',
 'vi-g2-spelling':'Chính tả','vi-g2-word-objects':'Từ chỉ sự vật, hoạt động, đặc điểm',
 'vi-g2-sentence-types':'Kiểu câu','vi-g2-punctuation':'Dấu câu',
 'vi-g3-spelling':'Chính tả','vi-g4-spelling':'Chính tả','vi-g5-spelling':'Chính tả',
 'vi-g3-vocabulary':'Mở rộng vốn từ','vi-g4-vocabulary':'Mở rộng vốn từ','vi-g5-vocabulary':'Mở rộng vốn từ',
 'vi-g3-word-classes':'Từ loại và thành phần câu','vi-g4-word-classes':'Từ loại và thành phần câu',
 'vi-g5-word-classes':'Liên kết câu','vi-g3-comparison':'So sánh',
 'vi-g4-personification':'Nhân hóa','vi-g5-connectives':'Kết từ',
 ...Object.fromEntries([1,2,3,4,5].map(g=>['vi-g'+g+'-reading-theme01','Đọc hiểu']))
});
export const topicLabel=key=>Object.hasOwn(AUTHORED_VI_LABELS,key)?AUTHORED_VI_LABELS[key]:CURRICULUM_LABELS[key]||LABELS[key]||String(key||'Khác').replace(/-/g,' ');
export function distinctQuestions(bank,topic=''){
 const seen=new Set();
 return bank.filter(q=>{
  if(topic&&q.category!==topic)return false;
  const key=questionContentKey(q);
  if(seen.has(key))return false;
  seen.add(key);return true;
 });
}
export function listTopics(bank){
 const counts=new Map();
 for(const q of distinctQuestions(bank))if(q.category)counts.set(q.category,(counts.get(q.category)||0)+1);
 return [...counts].map(([key,count])=>({key,count,label:topicLabel(key)})).sort((a,b)=>a.label.localeCompare(b.label,'vi'));
}
export function createWorksheet(bank,{topic='',count=10}={},rand=Math.random){
 if(![5,10,15,20,30,40,50].includes(count))throw Error('Số câu không hợp lệ.');
 const pool=distinctQuestions(bank,topic);
 if(pool.length<count)throw Error('Chủ đề chỉ có '+pool.length+' câu khác nhau. Hãy giảm số câu hoặc chọn tất cả chủ đề.');
 const questions=chooseQuestions(pool,count,rand).map(q=>shuffleOptions(q,rand));
 if(questions.length!==count)throw Error('Không đủ câu hỏi khác nhau.');
 return questions;
}
export function gradeWorksheet(questions,answers){
 let correct=0,answered=0;
 const items=questions.map((q,i)=>{
  const value=answers[i],selected=Number.isInteger(value)&&value>=0&&value<4?value:null;
  if(selected!==null)answered++;
  const ok=selected===q.correct;if(ok)correct++;
  return {selected,correct:q.correct,ok};
 });
 return {correct,answered,total:questions.length,percent:questions.length?Math.round(correct*100/questions.length):0,items};
}

/** One immutable attempt; paging never shuffles questions or loses answers. */
export function worksheetSession(questions=[]) {
 return {questions:questions.slice(),answers:Array(questions.length).fill(null),flags:[],index:0,submitted:false};
}
export function updateWorksheetSession(state,event) {
 const validIndex=i=>Number.isInteger(i)&&i>=0&&i<state.questions.length;
 if(event.type==='go')return validIndex(event.index)?{...state,index:event.index}:state;
 if(state.submitted)return state;
 if(event.type==='answer'&&validIndex(event.index)&&Number.isInteger(event.answer)&&event.answer>=0&&event.answer<state.questions[event.index].options.length){
  return {...state,answers:state.answers.map((a,i)=>i===event.index?event.answer:a)};
 }
 if(event.type==='flag'&&validIndex(event.index))return {...state,flags:state.flags.includes(event.index)?state.flags.filter(i=>i!==event.index):[...state.flags,event.index]};
 if(event.type==='submit'&&state.questions.length)return {...state,submitted:true};
 return state;
}
