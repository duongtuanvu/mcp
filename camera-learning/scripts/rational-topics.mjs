// Exact rational arithmetic. All generated integers stay well below MAX_SAFE_INTEGER.
const gcd=(a,b)=>b?gcd(b,a%b):Math.abs(a);
export function rational(n,d=1){
 if(!Number.isSafeInteger(n)||!Number.isSafeInteger(d)||d<=0)throw Error('BANK_RATIONAL_INVALID');
 const g=gcd(n,d);return [n/g,d/g];
}
export function evaluateRational(op,[a,b],[c,d]){
 switch(op){case '+':return rational(a*d+c*b,b*d);case '-':return rational(a*d-c*b,b*d);case '×':return rational(a*c,b*d);case '÷':return rational(a*d,b*c);default:throw Error('BANK_RATIONAL_OPERATION');}
}
const cmp=(a,b)=>Math.sign(a[0]*b[1]-b[0]*a[1]);
const frac=([a,b])=>b===1?String(a):`${a}/${b}`;
function decimal([n,d],en){
 let result=String(Math.floor(n/d)),r=n%d;
 if(r){result+=en?'.':',';for(let i=0;r&&i<8;i++){r*=10;result+=Math.floor(r/d);r%=d;}if(r)throw Error('BANK_NONTERMINATING_DECIMAL');}
 return result;
}
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const positive=v=>v[0]>0;
export function rationalFamily(suffix){
 const match=/^(frac|decimal)(add|sub|mul|div)[45]$/.exec(suffix);
 if(!match)return null;
 const isDecimal=match[1]==='decimal',op={add:'+',sub:'-',mul:'×',div:'÷'}[match[2]];
 return {forms:3,generate(level,form,r,en,effortTarget){
  const f=(a,b)=>en?a:b;
  let a,b,c;
  for(let i=0;i<100;i++){
   if(isDecimal){
    const scale=effortTarget==='paper'?[10,100,1000][level]:[10,10,100][level];
    a=rational(int(r,level===0?11:scale,scale*(level+4)),scale);
    b=rational(int(r,1,scale*(level+2)),scale);
    if(op==='÷')a=evaluateRational('×',a,b); // exact finite quotient by construction
   }else{
    const d=int(r,level===0?3:5,effortTarget==='paper'?(level===0?9:level===1?15:25):9);
    const e=(op==='+'||op==='-')&&level===0?d:int(r,level===0?2:5,effortTarget==='paper'?(level===0?9:level===1?15:25):9);
    a=rational(int(r,1,d-1),d); b=rational(int(r,1,e-1),e);
    if((op==='+'||op==='-')&&((level===0&&a[1]!==b[1])||(level>0&&a[1]===b[1])))continue;
   }
   if(op==='-'&&cmp(a,b)<0)[a,b]=[b,a];
   c=evaluateRational(op,a,b);
   if(positive(c)&&positive(a)&&positive(b))break;
   c=null;
  }
  if(!c)throw Error('BANK_RATIONAL_PAIR_EXHAUSTED');
  const show=v=>isDecimal?decimal(v,en):frac(v);
  const A=show(a),B=show(b),C=show(c),eq=`${A} ${op} ${B} = ${C}`;
  let answer=c,text,kind;
  if(level===0){
   if(form===0){kind='compute';text=f(`${A} ${op} ${B} = ?`,`Tính: ${A} ${op} ${B} = ?`);}
   else if(form===1){kind='context-result';text=context(op,A,B,f);}
   else {kind='verify';const bad=show(evaluateRational('+',c,isDecimal?[1,10]:[1,1]));text=f(`Minh writes ${A} ${op} ${B} = ${bad}. Correct the result.`,`Minh viết ${A} ${op} ${B} = ${bad}. Hãy sửa kết quả.`);}
  }else if(level===1){
   if(form===0){kind='missing-first';answer=a;text=f(`? ${op} ${B} = ${C}`,`Tìm số còn thiếu: ? ${op} ${B} = ${C}`);}
   else if(form===1){kind='missing-second';answer=b;text=f(`${A} ${op} ? = ${C}`,`Tìm số còn thiếu: ${A} ${op} ? = ${C}`);}
   else {kind='context-result';text=context(op,A,B,f);}
  }else{
   if(form===0){kind='context-result';text=context(op,A,B,f);}
   else if(form===1){kind='context-unknown-first';answer=a;
    text=op==='+'?f(`A rope is joined to a ${B} m rope to make ${C} m. How long was the first rope?`,`Nối một sợi dây với sợi dài ${B} m được ${C} m. Sợi dây đầu dài bao nhiêu mét?`):op==='-'?f(`After cutting off ${B} m, a rope has ${C} m left. How long was it?`,`Cắt đi ${B} m dây, còn ${C} m. Ban đầu dây dài bao nhiêu mét?`):op==='×'?f(`A ribbon is ${C} m, which is ${B} of the original length. What was the original length in metres?`,`Một đoạn ruy băng dài ${C} m, bằng ${B} độ dài ban đầu. Ruy băng ban đầu dài bao nhiêu mét?`):f(`A ribbon measures ${C} units, each unit ${B} m long. How many metres is the ribbon?`,`Một sợi dây gồm ${C} đơn vị độ dài ${B} m (có thể có phần lẻ). Dây dài bao nhiêu mét?`);
   }else{kind='context-unknown-second';answer=b;
    text=op==='+'?f(`A ${A} m rope is extended to ${C} m. How many metres are added?`,`Dây dài ${A} m được nối thêm thành ${C} m. Nối thêm bao nhiêu mét?`):op==='-'?f(`A ${A} m rope has ${C} m left after a cut. How many metres were cut?`,`Dây dài ${A} m, sau khi cắt còn ${C} m. Đã cắt bao nhiêu mét?`):op==='×'?f(`A ribbon is ${A} m long. A part is ${C} m. What fraction or decimal factor of the original is that part?`,`Ruy băng dài ${A} m. Một đoạn dài ${C} m. Đoạn đó bằng bao nhiêu lần độ dài ban đầu?`):f(`A ${A} m ribbon contains ${C} units of equal length. What is the length of one unit in metres?`,`Dây dài ${A} m gồm ${C} đơn vị độ dài bằng nhau. Một đơn vị dài bao nhiêu mét?`);
   }
  }
  // Exact values, normalized before rendering: no equivalent duplicate fractions.
  const delta=isDecimal?rational(1,10**(level+1)):rational(1,answer[1]);
  const candidates=[evaluateRational('-',answer,delta),evaluateRational('+',answer,delta),a,b,
   evaluateRational('+',answer,evaluateRational('+',delta,delta)),rational(0),rational(1),rational(2)];
  const wrong=[];
  const unique=v=>v[0]>=0&&cmp(v,answer)!==0&&!wrong.some(w=>cmp(w,v)===0);
  for(const side of [-1,1]){const v=candidates.find(x=>unique(x)&&cmp(x,answer)===side);if(v)wrong.push(v);}
  for(const v of candidates)if(wrong.length<3&&unique(v))wrong.push(v);
  if(wrong.length!==3)throw Error('BANK_RATIONAL_DISTRACTOR_SHORTAGE');
  const explanation=f(`Use the equation ${eq} to find ${show(answer)}.`,`Ta có ${eq}. Số cần tìm là ${show(answer)}.`);
  return {text,answer:show(answer),wrong:wrong.map(show),explanation,
   audit:{kind:'rational',op,a,b,c,form:kind,decimal:isDecimal,magnitude:Math.max(a[1],b[1],a[0],b[0]),reasoning:level+1}};
 }};
}
function context(op,A,B,f){
 if(op==='+')return f(`A ribbon of ${A} m is joined to a ribbon of ${B} m. Total length in metres?`,`Nối hai sợi dây dài ${A} m và ${B} m. Tổng độ dài là bao nhiêu mét?`);
 if(op==='-')return f(`A ribbon of ${A} m is shortened by ${B} m. How many metres remain?`,`Dây dài ${A} m, cắt đi ${B} m. Còn bao nhiêu mét?`);
 if(op==='×')return f(`A ribbon is ${A} m long. A new ribbon is ${B} times as long. What is its length in metres?`,`Dây dài ${A} m. Dây mới dài bằng ${B} lần dây đó. Dây mới dài bao nhiêu mét?`);
 return f(`A rope of ${A} m is measured in units of ${B} m. How many units (including a possible part of a unit) is it?`,`Dây dài ${A} m được đo bằng đơn vị dài ${B} m. Dây dài bao nhiêu đơn vị (có thể có phần lẻ)?`);
}
