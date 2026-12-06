// Integer comparison and ordering tasks. Difficulty increases by the relations to satisfy.
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
function sample(r,min,max,count){const out=new Set();while(out.size<count)out.add(int(r,min,max));return [...out];}
const bi=(en,a,b)=>en?a:b;
export function numberFamily(suffix,numericOptions){
 const match=/^(compare|sequence)(10|100|1000|10000|100000|999999999)$/.exec(suffix);
 if(!match)return null;
 const max=Number(match[2]);
 return {forms:3,generate(level,form,r,en){
  const f=(a,b)=>bi(en,a,b);let text,answer,wrong,kind,values;
  const low=max>100?(level===0?0:level===1?Math.floor(max/10):Math.floor(max/2)):0;
  const high=max>100?(level===0?Math.floor(max/10):level===1?Math.floor(max/2):max):max;
  if(match[1]==='compare'){
   if(level<2){
    // Medium: two-number comparison. Hard: order three close numbers.
    values=level===0?sample(r,low,high,2):sample(r,low,high,3);
    if(level===1){const base=int(r,low,high-4);values=sample(r,base,base+4,3);}
    const sorted=[...values].sort((a,b)=>a-b);
    if(form===0){kind='maximum';answer=sorted.at(-1);text=f(`Which is the largest: ${values.join(', ')}?`,`Số nào lớn nhất trong các số ${values.join(', ')}?`);}
    else if(form===1){kind='minimum';answer=sorted[0];text=f(`Which is the smallest: ${values.join(', ')}?`,`Số nào bé nhất trong các số ${values.join(', ')}?`);}
    else if(level===0){
     kind='greater-than';const bound=int(r,low+2,high-1);answer=int(r,bound+1,high);
     values=[bound,answer];wrong=sample(r,low,bound,3).map(String);
     text=f(`Which number is greater than ${bound}? Choose from ${[answer,...wrong].sort((a,b)=>Number(a)-Number(b)).join(', ')}.`,`Trong các số ${[answer,...wrong].sort((a,b)=>Number(a)-Number(b)).join(', ')}, số nào lớn hơn ${bound}?`);
     return {text,answer,wrong,explanation:f(`${answer} is greater than ${bound}.`,`${answer} lớn hơn ${bound}.`),audit:{kind:'number',task:kind,values,magnitude:answer,reasoning:1}};
    }else{kind='second-largest';answer=sorted[1];text=f(`Put ${values.join(', ')} in order from largest to smallest. Which is second?`,`Sắp xếp ${values.join(', ')} từ lớn đến bé. Số đứng thứ hai là số nào?`);}
    wrong=numericOptions(answer,max,values.filter(v=>v!==answer),r);
   }else{
    if(form===0){
     kind='between-options';const bound=int(r,low+1,high-3);answer=bound+1;const upper=bound+2;
     values=[bound,upper];wrong=[bound,upper,bound-1].map(String);
     if(r()<0.5)wrong[2]=String(upper+1);
     text=f(`Which number in ${[answer,...wrong].sort((a,b)=>Number(a)-Number(b)).join(', ')} is greater than ${bound} and less than ${upper}?`,`Trong các số ${[answer,...wrong].sort((a,b)=>Number(a)-Number(b)).join(', ')}, số nào lớn hơn ${bound} và bé hơn ${upper}?`);
    }else{
     values=sample(r,low,high,4);const sorted=[...values].sort((a,b)=>a-b);const rank=form===1?1:2;answer=sorted[rank];kind='rank';
     text=f(`Order ${values.join(', ')} from smallest to largest. Which number is in position ${rank+1}?`,`Xếp ${values.join(', ')} từ bé đến lớn. Số ở vị trí thứ ${rank+1} là số nào?`);
     wrong=values.filter(v=>v!==answer).map(String);
     return {text,answer,wrong,explanation:f(`The order is ${sorted.join(', ')}. The answer is ${answer}.`,`Thứ tự là ${sorted.join(', ')}. Số cần tìm là ${answer}.`),audit:{kind:'number',task:kind,values,rank,magnitude:Math.max(...values),reasoning:3}};
    }
   }
   return {text,answer,wrong,explanation:f(`Compare the numbers in order. The required number is ${answer}.`,`So sánh các số theo thứ tự. Số cần tìm là ${answer}.`),audit:{kind:'number',task:kind,values,magnitude:Math.max(...values),reasoning:level+1}};
  }
  const a=int(r,Math.max(2,low+2),high-3),b=a+1,c=a+2;
  values=[a,b,c];
  if(level===0){kind=form===0?'next':form===1?'previous':'gap';answer=form===0?b:form===1?a:b;text=form===0?f(`What comes just after ${a}?`,`Số liền sau của ${a} là số nào?`):form===1?f(`What comes just before ${b}?`,`Số liền trước của ${b} là số nào?`):f(`Fill the gap: ${a}, ?, ${c}. Count up by one.`,`Điền số: ${a}, ?, ${c}. Dãy tăng từng đơn vị.`);}
  else if(level===1){kind=form===0?'next2':form===1?'previous2':'gap2';answer=form===0?c:form===1?a:b;text=form===0?f(`Count forward two numbers from ${a}. Where do you stop?`,`Đếm tiến hai số từ ${a}. Con dừng ở số nào?`):form===1?f(`Count back two numbers from ${c}. Where do you stop?`,`Đếm lùi hai số từ ${c}. Con dừng ở số nào?`):f(`Count down by one: ${c}, ?, ${a}. Fill the gap.`,`Đếm lùi từng đơn vị: ${c}, ?, ${a}. Điền số còn thiếu.`);}
  else{kind=form===0?'after-before':form===1?'previous3':'next3';answer=form===0?b:form===1?a-1:c+1;values=form===0?[a,c]:form===1?[c,a-1]:[a,c+1];text=form===0?f(`Find the whole number immediately after ${a} and before ${c}.`,`Tìm số liền sau ${a} và liền trước ${c}.`):form===1?f(`Count back from ${c}: ${c-1}, ${c-2}, ?.`,`Đếm lùi từ ${c}: ${c-1}, ${c-2}, ?.`):f(`Count up from ${a}: ${a+1}, ${a+2}, ?.`,`Đếm tiến từ ${a}: ${a+1}, ${a+2}, ?.`);}
  wrong=numericOptions(answer,max,[a,b,c],r);
  return {text,answer,wrong,explanation:f(`Count in steps of one. The required number is ${answer}.`,`Đếm từng đơn vị theo đúng chiều. Số cần tìm là ${answer}.`),audit:{kind:'number',task:kind,values,magnitude:Math.max(...values),reasoning:level+1}};
 }};
}
