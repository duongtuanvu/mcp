// Dedicated local camera-game engine. Does not read or modify study banks.
export const MOVEMENT_QUESTION_SECONDS=10;
const recent=new Map();
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const pick=(r,a)=>a[int(r,0,a.length-1)];
const shuffle=(r,a)=>{for(let i=a.length-1;i>0;i--){const j=int(r,0,i);[a[i],a[j]]=[a[j],a[i]];}return a;};
export const movementSubject=s=>s===2?2:0;
export function generateMovementQuestions(grade,count=5,r=Math.random,subject=0,{remember=true}={}){
 if(!Number.isInteger(grade)||grade<1||grade>5||!Number.isInteger(count)||count<1||count>20)throw Error('MM_MOVEMENT_INVALID_ARGUMENT');
 subject=movementSubject(subject);const key=grade+':'+subject,history=remember?(recent.get(key)||[]):[],seen=new Set(),out=[];
 const mediumCount=Math.floor(count*.3)+(r()<count*.3%1?1:0);
 for(const medium of shuffle(r,Array.from({length:count},(_,i)=>i<mediumCount))){
  let q;
  for(let retry=0;retry<160;retry++){
   const op=pick(r,grade===1?['+','−']:['+','−','×',':']);let a,b,v;
   if(op==='+'||op==='−'){const max=grade===1?(medium?20:10):grade===2?(medium?100:30):grade===3?(medium?100:50):grade===4?(medium?500:100):(medium?1000:200);a=int(r,2,max-1);b=int(r,1,max-a);if(op==='−'){a+=b;v=a-b;}else v=a+b;}
   else{const table=grade===2?(medium?5:2):grade===3?(medium?int(r,6,9):int(r,2,5)):int(r,2,9),factor=int(r,2,grade>=4&&medium?20:grade===2?10:9);if(op==='×'){a=table;b=factor;v=a*b;}else{a=table*factor;b=table;v=factor;}}
   const eq=a+' '+op+' '+b;if(seen.has(eq)||(retry<80&&history.includes(eq)))continue;
   const values=[v];for(const d of shuffle(r,[1,-1,2,-2,3,-3,4,-4,5,-5])){if(v+d>=0)values.push(v+d);if(values.length===4)break;}
   const options=shuffle(r,values.map(String)),en=subject===2;
   const shortContext={
    '+':en?'Have '+a+', add '+b+'. Total?':'Có '+a+', thêm '+b+'. Tất cả?',
    '−':en?'Have '+a+', lose '+b+'. Left?':'Có '+a+', bớt '+b+'. Còn lại?',
    '×':en?a+' bags, '+b+' each. Total?':a+' túi, mỗi túi '+b+'. Tất cả?',
    ':':en?a+' items in '+b+' equal groups. Each?':a+' món chia đều '+b+' nhóm. Mỗi nhóm?'
   };
   const text=r()<.1?shortContext[op]:eq+' = ?';
   const spoken=a+' '+({'+' : en?'plus':'cộng','−':en?'minus':'trừ','×':en?'times':'nhân',':':en?'divided by':'chia'}[op])+' '+b+' '+(en?'equals what?':'bằng bao nhiêu?');
   q={subject,text,options,correct:options.indexOf(String(v)),explanation:eq+' = '+v,topic:'arithmetic',category:'arithmetic',effort:'mental',speech:{segments:[{lang:en?'en-US':'vi-VN',text:spoken}],readOptions:false}};seen.add(eq);break;
  }
  if(!q)throw Error('MM_MOVEMENT_QUESTION_SHORTAGE');out.push(q);
 }
 if(remember)recent.set(key,[...history,...seen].slice(-30));return out;
}
export function movementMissions(missions,grade,r=Math.random){
 const qs=generateMovementQuestions(grade,missions.filter(m=>m.topic!=='road_safety').length,r);let i=0;
 return missions.map(m=>{if(m.topic==='road_safety')return m;const q=qs[i++];return {...m,topic:q.topic,prompt:q.text,options:q.options,correct:q.correct,explanation:q.explanation,visual:undefined,sourceId:undefined,sourceBankKey:undefined};});
}

/** Pure monotonic-clock step; UI owns scheduling and lifecycle. */
export function stepMovementClock(remainingMs,elapsedMs,paused=false){
 if(!Number.isFinite(remainingMs)||!Number.isFinite(elapsedMs)||remainingMs<0||elapsedMs<0)throw Error('MM_MOVEMENT_CLOCK_INVALID');
 return Math.max(0,remainingMs-(paused?0:elapsedMs));
}
