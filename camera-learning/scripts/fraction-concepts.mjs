// Exact fraction concepts, not floating-point arithmetic or fake difficulty suffixes.
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const pick=(r,a)=>a[int(r,0,a.length-1)];
const gcd=(a,b)=>b?gcd(b,a%b):Math.abs(a);
const reduce=([a,b])=>{const k=gcd(a,b);return [a/k,b/k];};
const cmp=([a,b],[c,d])=>Math.sign(a*d-c*b);
const show=([a,b])=>`${a}/${b}`;
const bi=en=>(a,b)=>en?a:b;
function basic(r,max=15){for(let tries=0;tries<100;tries++){const b=int(r,3,max),a=int(r,1,b-1);if(gcd(a,b)===1)return [a,b];}throw Error('BANK_FRAC_PAIR');}
function fractionWrong(answer,candidates){const out=[];for(const v of candidates){if(v[0]>=0&&v[1]>0&&cmp(answer,v)!==0&&!out.some(x=>cmp(x,v)===0))out.push(v);if(out.length===3)break;}if(out.length!==3)throw Error('BANK_FRAC_OPTIONS');return out.map(show);}
function result(text,answer,wrong,explanation,task,values,level){return {text,answer:Array.isArray(answer)?show(answer):answer,wrong,explanation,audit:{kind:'fraction-concept',task,values,reasoning:level+1}};}
function equivalent(opts){return {forms:2,flexForms:true,generate(level,form,r,en){
 const f=bi(en),[a,b]=basic(r,[9,14,20][level]),k=int(r,2,[3,7,12][level]),c=a*k,d=b*k;let task,text,answer,wrong,values=[a,b,k];
 if(level===0&&form===0){task='equiv-numerator';answer=c;text=f(`Multiply both parts of ${a}/${b} by ${k}. What is the new numerator?`,`Nhân cả tử và mẫu của ${a}/${b} với ${k}. Tử số mới là bao nhiêu?`);}
 else if(level===0){task='equiv-denominator';answer=d;text=f(`Multiply both parts of ${a}/${b} by ${k}. What is the new denominator?`,`Nhân cả tử và mẫu của ${a}/${b} với ${k}. Mẫu số mới là bao nhiêu?`);}
 else if(level===1&&form===0){task='equiv-missing-top';answer=c;text=f(`Fill in the numerator: ${a}/${b} = ?/${d}.`,`Điền tử số: ${a}/${b} = ?/${d}.`);}
 else if(level===1){task='equiv-missing-bottom';answer=d;text=f(`Fill in the denominator: ${a}/${b} = ${c}/?.`,`Điền mẫu số: ${a}/${b} = ${c}/?.`);}
 else if(form===0){task='equiv-select';answer=[c,d];text=f(`Which fraction equals ${a}/${b}?`,`Phân số nào bằng ${a}/${b}?`);wrong=fractionWrong(answer,[[a,d],[c,b],[c+1,d],[Math.max(0,c-1),d],[a+1,b]]);}
 else{task='equiv-correct-error';answer=[c,d];text=f(`Hoa multiplied only the numerator of ${a}/${b} by ${k}, getting ${c}/${b}. Which fraction should she write?`,`Hoa chỉ nhân tử số của ${a}/${b} với ${k}, được ${c}/${b}. Phân số đúng phải viết là gì?`);wrong=fractionWrong(answer,[[c,b],[a,d],[c+1,d],[c-1,d]]);}
 if(!wrong)wrong=opts(answer,999999999,[a,b,c,d],r);
 return result(text,answer,wrong,f(`Multiply both numerator and denominator by ${k}: ${a}/${b} = ${c}/${d}.`,`Nhân cả tử và mẫu với ${k}: ${a}/${b} = ${c}/${d}.`),task,values,level);
 }};}
function simplification(opts){return {forms:2,flexForms:true,generate(level,form,r,en){
 const f=bi(en),[a,b]=basic(r,[9,15,20][level]),k=level===0?int(r,2,5):int(r,2,7)*int(r,2,5),c=a*k,d=b*k;
 let task,text,answer,wrong;const values=[c,d,k];
 if(level===0&&form===0){task='simplify-top';answer=a;text=f(`Reduce ${c}/${d} by dividing both parts by ${k}. New numerator?`,`Rút gọn ${c}/${d} bằng cách chia cả tử và mẫu cho ${k}. Tử số mới?`);}
 else if(level===0){task='simplify-bottom';answer=b;text=f(`Reduce ${c}/${d} by dividing both parts by ${k}. New denominator?`,`Rút gọn ${c}/${d} bằng cách chia cả tử và mẫu cho ${k}. Mẫu số mới?`);}
 else if(level===1&&form===0){task='simplify-fraction';answer=[a,b];text=f(`Reduce ${c}/${d} to simplest form.`,`Rút gọn ${c}/${d} đến phân số tối giản.`);}
 else if(level===1){task='simplify-after-step';const h=Array.from({length:k-2},(_,i)=>i+2).find(x=>k%x===0);answer=[a,b];text=f(`First divide both parts of ${c}/${d} by ${h}. Then reduce ${c/h}/${d/h} to simplest form.`,`Chia cả tử và mẫu của ${c}/${d} cho ${h}, được ${c/h}/${d/h}. Rút gọn tiếp đến phân số tối giản.`);}
 else if(form===0){task='simplify-correct-error';answer=[a,b];text=f(`Nam divided only the numerator of ${c}/${d} by ${k}. What is the correct simplest fraction?`,`Nam chỉ chia tử của ${c}/${d} cho ${k}. Phân số tối giản đúng là gì?`);}
 else{task='simplify-missing-divisor';answer=k;text=f(`To get ${a}/${b} from ${c}/${d}, divide both numerator and denominator by what number?`,`Để từ ${c}/${d} được ${a}/${b}, phải chia cả tử và mẫu cho số nào?`);}
 wrong=Array.isArray(answer)?fractionWrong(answer,[[a,d],[c,b],[a+1,b],[a,b+1],[Math.max(0,a-1),b]]):opts(answer,999999999,[a,b,k,c,d],r);
 return result(text,answer,wrong,f(`Divide both numerator and denominator by ${k}: ${c}/${d} = ${a}/${b}.`,`Chia cả tử và mẫu cho ${k}: ${c}/${d} = ${a}/${b}.`),task,values,level);
 }};}
function common(opts){return {forms:2,flexForms:true,generate(level,form,r,en){
 const f=bi(en),b=int(r,2,level===0?7:12),d=level===0?b*int(r,2,4):pick(r,Array.from({length:12},(_,i)=>i+2).filter(x=>x!==b&&x%b!==0&&b%x!==0));
 const a=int(r,1,b-1),c=int(r,1,d-1),l=b*d/gcd(b,d),A=a*l/b,C=c*l/d;let task,text,answer,wrong;
 const values=[a,b,c,d,l];
 if(level===0&&form===0){task='common-first-top';answer=A;text=f(`Rewrite ${a}/${b} with denominator ${d} to match ${c}/${d}. New numerator?`,`Quy đồng ${a}/${b} với ${c}/${d}, chọn mẫu ${d}. Tử số mới của phân số thứ nhất?`);}
 else if(level===0){task='common-second-top';answer=A;text=f(`Use denominator ${d} for ${c}/${d} and ${a}/${b}. What numerator goes with the second fraction?`,`Quy đồng ${c}/${d} và ${a}/${b} về mẫu ${d}. Tử mới của phân số thứ hai?`);}
 else if(level===1&&form===0){task='common-numerator-a';answer=A;text=f(`Use common denominator ${l} for ${a}/${b} and ${c}/${d}. First numerator?`,`Quy đồng ${a}/${b} và ${c}/${d} với mẫu ${l}. Tử mới của phân số thứ nhất?`);}
 else if(level===1){task='common-numerator-c';answer=C;text=f(`Use common denominator ${l} for ${a}/${b} and ${c}/${d}. Second numerator?`,`Quy đồng ${a}/${b} và ${c}/${d} với mẫu ${l}. Tử mới của phân số thứ hai?`);}
 else if(form===0){task='common-denominator';answer=l;const candidates=[b,d,l+1,l-1].filter(x=>x>0&&(x%b!==0||x%d!==0));wrong=[...new Set(candidates)].slice(0,3).map(String);text=f(`Which number can be a common denominator of ${a}/${b} and ${c}/${d}?`,`Số nào có thể là mẫu số chung của ${a}/${b} và ${c}/${d}?`);}
 else{task='common-correct-pair';answer=`${A}/${l}; ${C}/${l}`;wrong=[`${a}/${l}; ${C}/${l}`,`${A}/${l}; ${c}/${l}`,`${a}/${l}; ${c}/${l}`];text=f(`Choose the correct pair after using common denominator ${l} for ${a}/${b} and ${c}/${d}.`,`Chọn cặp phân số đúng sau khi quy đồng ${a}/${b} và ${c}/${d} về mẫu ${l}.`);}
 if(!wrong)wrong=opts(answer,999999999,[a,b,c,d,l,A,C],r);
 return result(text,answer,wrong,f(`With denominator ${l}, the fractions are ${A}/${l} and ${C}/${l}.`,`Chọn mẫu ${l}; nhân cả tử và mẫu mỗi phân số với số thích hợp, được ${A}/${l} và ${C}/${l}.`),task,values,level);
 }};}
function compare(){return {forms:2,flexForms:true,generate(level,form,r,en){
 const f=bi(en),count=4,values=[];const d=int(r,5,15);
 while(values.length<count){const b=level===0?d:values.length===1?pick(r,Array.from({length:[15,15,24][level]-2},(_,i)=>i+3).filter(x=>x!==values[0][1])):int(r,3,[15,15,24][level]),v=[int(r,1,b-1),b];if(!values.some(x=>cmp(x,v)===0))values.push(v);}
 const sorted=[...values].sort(cmp);let task,text,answer,wrong;
 if(level===0){task=form===0?'fraction-largest-same-den':'fraction-smallest-same-den';answer=form===0?sorted[3]:sorted[0];text=form===0?f(`Which fraction is largest: ${values.map(show).join(', ')}?`,`Phân số nào lớn nhất: ${values.map(show).join(', ')}?`):f(`Which fraction is smallest: ${values.map(show).join(', ')}?`,`Phân số nào bé nhất: ${values.map(show).join(', ')}?`);}
 else if(level===1){task=form===0?'fraction-largest':'fraction-smallest';answer=form===0?sorted[3]:sorted[0];text=form===0?f(`Compare the different fractions. Which is greatest: ${values.map(show).join(', ')}?`,`So sánh các phân số khác mẫu. Số nào lớn nhất: ${values.map(show).join(', ')}?`):f(`Compare the different fractions. Which is least: ${values.map(show).join(', ')}?`,`So sánh các phân số khác mẫu. Số nào bé nhất: ${values.map(show).join(', ')}?`);}
 else{task=form===0?'fraction-second-smallest':'fraction-second-largest';answer=sorted[form===0?1:2];text=form===0?f(`Order ${values.map(show).join(', ')} from smallest to largest. Which is second?`,`Xếp ${values.map(show).join(', ')} từ bé đến lớn. Phân số thứ hai là gì?`):f(`Order ${values.map(show).join(', ')} from largest to smallest. Which is second?`,`Xếp ${values.map(show).join(', ')} từ lớn đến bé. Phân số thứ hai là gì?`);}
 wrong=values.filter(x=>x!==answer).map(show);
 return result(text,answer,wrong,f(`The increasing order is ${sorted.map(show).join(' < ')}. The answer is ${show(answer)}.`,`So sánh bằng quy đồng khi cần: ${sorted.map(show).join(' < ')}. Đáp án là ${show(answer)}.`),task,values,level);
 }};}
export function fractionConceptFamily(suffix,opts){
 if(suffix==='fracequiv4')return equivalent(opts);
 if(suffix==='simplify4')return simplification(opts);
 if(suffix==='common4')return common(opts);
 if(suffix==='fraccompare4')return compare();
 return null;
}
