// Numeric distractors derived from explicit, reproducible mistakes.
// Preserve the curriculum domain; never force impossible same-digit options at a boundary.
const digits=n=>String(Math.abs(n)).length;
const digitAt=(n,p)=>Math.floor(n/p)%10;
function shuffle(items,r){const out=[...items];for(let i=out.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;}
function withoutCarry(a,b,op){
 let n=0,p=1;while(a||b){const x=a%10,y=b%10;n+=(op==='+'?(x+y)%10:Math.abs(x-y))*p;a=Math.floor(a/10);b=Math.floor(b/10);p*=10;}return n;
}
export function arithmeticDistractors({answer,max,op,left,right,text,r}){
 const candidates=new Map(),prompt=new Set((text.match(/\d+/g)||[]).map(Number));
 const add=(n,reason,explicit=false)=>{
  if(!Number.isSafeInteger(n)||n<0||n>max||n===answer||candidates.has(n)||(!explicit&&prompt.has(n)))return;
  candidates.set(n,{value:String(n),reason});
 };
 if(op==='+'){
  add(Math.abs(left-right),'confuse-addition-with-subtraction',true);
  add(withoutCarry(left,right,'+'),'omit-column-carry');
 }else if(op==='-'){
  add(left+right,'confuse-subtraction-with-addition',true);
  add(withoutCarry(left,right,'-'),'subtract-smaller-digit-without-borrowing');
 }else if(op==='×'){
  add(left+right,'add-instead-of-multiply',true);
  for(const [a,b] of [[left,right],[right,left]]){
   const units=b%10,tens=b-units;
   if(tens){add(a*units,'omit-tens-partial-product');add(a*tens+a*units/10,'misalign-units-partial-product');add(a*units+a*(tens/10),'omit-tens-place-shift');}
   add(a*(b-1),'one-group-too-few');add(a*(b+1),'one-group-too-many');
  }
 }else if(op==='÷'){
  if(right!==0){add(Math.floor(left/(right+1)),'divide-by-next-number');if(right>1)add(Math.floor(left/(right-1)),'divide-by-previous-number');}
  add(Math.abs(left-right),'subtract-once-instead-of-divide',true);
  add(left*right,'multiply-instead-of-divide',true);
 }
 // A slip at a specific column changes just that place. The named error
 // describes the actual transformation, not an unexplained random offset.
 for(let p=1;p<=Math.max(answer,10);p*=10){
  const old=digitAt(answer,p);
  for(const k of [1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,8,-8,9,-9]){
   if(old+k>=0&&old+k<=9)add(answer+k*p,'column-digit-misread-at-'+p);
  }
  if(p>1){add(answer+p,'extra-carry-at-'+p);add(answer-p,'missing-carry-at-'+p);}
 }
 for(let p=1;p<answer;p*=10){const a=digitAt(answer,p),b=digitAt(answer,p*10);if(a!==b)add(answer+(a-b)*9*p,'transpose-adjacent-digits-at-'+p);}
 // Only use explicit prompt operands for a documented misconception.
 add(left,'copy-left-operand-instead-of-result',true);
 add(right,'copy-right-operand-instead-of-result',true);
 const all=shuffle([...candidates.values()],r),same=all.filter(v=>digits(Number(v.value))===digits(answer));
 const isNear=v=>Math.abs(Number(v.value)-answer)===1;
 const enough=pool=>pool.filter(v=>!isNear(v)).length+Math.min(1,pool.filter(isNear).length)>=3;
 const pool=enough(same)?same:all;
 const preserveLast=answer>=10&&['+','-','×'].includes(op);
 const sameLast=v=>Number(v.value)%10===answer%10;
 const requiredLast=preserveLast?Math.min(3,pool.filter(sameLast).length):0;
 if(!enough(pool))return null;
 const low=pool.filter(v=>Number(v.value)<answer),high=pool.filter(v=>Number(v.value)>answer);
 const order=r()<0.5?[low,high]:[high,low];
 const valid=selected=>selected.length===3&&selected.filter(isNear).length<=1&&selected.filter(sameLast).length>=requiredLast;
 const pickFrom=base=>{
   const selected=[];
   for(const v of [...base.filter(sameLast).slice(0,requiredLast),...base]){
    if(selected.length===3)break;
    if(!selected.includes(v)&&(!isNear(v)||!selected.some(isNear)))selected.push(v);
   }
   return valid(selected)?selected:null;
 };
 let selected=r()<0.65?(pickFrom(order[0])??pickFrom(order[1])):null;
 selected??=pickFrom(pool);
 if(!selected)return null;
 return {wrong:shuffle(selected,r).map(v=>v.value),reasons:selected,
  constraints:{sameDigitsFeasible:enough(same),lastDigitFeasible:preserveLast&&pool.filter(sameLast).length>=2}};
}
export function computationForAudit(a){
 if(a.kind==='arithmetic'){
  if(['missing-first','unknown-start'].includes(a.form))return a.op==='+'?['-',a.c,a.b]:['+',a.c,a.b];
  if(['missing-second','unknown-change'].includes(a.form))return a.op==='+'?['-',a.c,a.a]:['-',a.a,a.c];
  if(a.form==='inverse-relation')return a.op==='+'?['-',a.c,a.b]:['-',a.a,a.c];
  return [a.op,a.a,a.b];
 }
 if(a.kind==='multiplicative'){
  if(a.task.startsWith('division-role-'))return null;
  if(['missing-total','context-missing-total'].includes(a.task))return ['×',a.factor,a.groups];
  if(['missing-factor','context-missing-factor'].includes(a.task))return ['÷',a.total,a.groups];
  if(['missing-group','context-missing-group','inverse'].includes(a.task)||a.op==='div')return ['÷',a.total,a.factor];
  return ['×',a.factor,a.groups];
 }
 return null;
}
