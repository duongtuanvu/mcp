export const GRADES=[1,2,3,4,5];
export const LEVELS=[{id:'medium',name:'Vừa sức',icon:'🌱'},{id:'hard',name:'Nâng cao',icon:'🔥'},{id:'very-hard',name:'Thử thách',icon:'⚡'}];
export const SUBJECTS=[{id:0,name:'Toán',icon:'✖',label:'Toán học'},{id:1,name:'Tiếng Anh',icon:'Aa',label:'English'},{id:2,name:'Toán tiếng Anh',icon:'∑',label:'Math in English'},{id:3,name:'Tiếng Việt',icon:'V',label:'Tiếng Việt'}];
export function validateBank(bank,grade,level,subject){
 if(!bank||bank.grade!==grade||bank.level!==level||bank.subject!==subject||!Array.isArray(bank.questions)||bank.questions.length!==500)throw Error('Bộ câu hỏi không đúng lớp / cấp độ');
 if(!bank.questions.every(q=>q.subject===subject&&typeof q.text==='string'&&q.options?.length===4&&new Set(q.options).size===4&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4))throw Error('Bộ câu hỏi có đáp án không hợp lệ');
 return bank.questions;
}
export function chooseQuestions(bank,count=5,rand=Math.random){
 const copy=bank.slice(),out=[];
 while(out.length<count&&copy.length){const at=Math.floor(rand()*copy.length);out.push(copy.splice(at,1)[0])}
 return out;
}
export function calculateRewards(firstTryCorrect,questionsTotal,mistakes){
 return {coins:firstTryCorrect*20+Math.max(0,questionsTotal-firstTryCorrect)*10,stars:mistakes===0?3:mistakes<=2?2:1};
}
export function gradeLabel(grade){return 'Lớp '+grade}
