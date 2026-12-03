// Integer structure, counting, place value and rounding. No curriculum fallbacks.
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const choose=(r,a)=>a[int(r,0,a.length-1)];
const bi=en=>(a,b)=>en?a:b;
const pow=n=>10**n;
const digit=(n,p)=>Math.floor(n/p)%10;
const wordsVi=['không','một','hai','ba','bốn','năm','sáu','bảy','tám','chín','mười'];
const wordsEn=['zero','one','two','three','four','five','six','seven','eight','nine','ten'];
const icons=['●','▲','■','★','♥','◆','☀','☁','✿','○','□','△'];
const row=(s,n)=>Array(n).fill(s).join(' ')||'[ ]';
const placeNames=[['ones','đơn vị'],['tens','chục'],['hundreds','trăm'],['thousands','nghìn'],['ten thousands','chục nghìn'],['hundred thousands','trăm nghìn'],['millions','triệu'],['ten millions','chục triệu'],['hundred millions','trăm triệu']];
function numeric(text,answer,max,errors,task,values,r,en,opts,extra={}){
 const f=bi(en);
 return {text,answer,wrong:opts(answer,max,errors,r),explanation:extra.explanation??f(`The required number is ${answer}.`,`Số cần tìm là ${answer}.`),audit:{kind:'integer-structure',task,values,reasoning:extra.reasoning??1,magnitude:Math.max(answer,...values),...extra.audit}};
}
function counting(max,opts){return {forms:2,flexForms:true,generate(level,form,r,en){
 const f=bi(en),lo=max===5?0:6;
 const n=int(r,lo,max),s=choose(r,icons),t=choose(r,icons.filter(x=>x!==s));
 let text,answer,task,values,reasoning=level+1,explanation;
 if(level===0&&form===0){task='count-symbols';answer=n;values=[n];text=f(`How many ${s} are in this row? ${row(s,n)}`,`Hàng này có bao nhiêu hình ${s}? ${row(s,n)}`);explanation=f(`Count each ${s} once: ${n}.`,`Đếm mỗi hình ${s} một lần, được ${n}.`);}
 else if(level===0){task='number-word';answer=n;values=[n];text=f(`Which number is “${wordsEn[n]}”?`,`Số “${wordsVi[n]}” viết bằng chữ số nào?`);explanation=f(`“${wordsEn[n]}” is written ${n}.`,`“${wordsVi[n]}” viết là ${n}.`);}
 else if(level===1&&form===0){task='count-target';answer=n;const m=int(r,1,max);values=[n,m];const a=[...Array(n).fill(s),...Array(m).fill(t)];for(let i=a.length-1;i>0;i--){const j=int(r,0,i);[a[i],a[j]]=[a[j],a[i]];}text=f(`Count only ${s}: ${a.join(' ')}. How many?`,`Chỉ đếm hình ${s}: ${a.join(' ')}. Có bao nhiêu?`);explanation=f(`Ignore ${t}; there are ${n} symbols ${s}.`,`Không đếm hình ${t}. Có ${n} hình ${s}.`);}
 else if(level===1){task='count-second-row';answer=n;const m=int(r,0,max);values=[m,n];text=f(`First row: ${row(t,m)}. Second row: ${row(s,n)}. How many in the second row?`,`Hàng đầu: ${row(t,m)}. Hàng sau: ${row(s,n)}. Hàng sau có bao nhiêu hình?`);explanation=f(`Count the second row only: ${n}.`,`Chỉ đếm hàng sau: ${n} hình.`);}
 else if(form===0){task='between-counts';answer=int(r,Math.max(1,lo),max-1);values=[answer-1,answer+1];text=f(`Row A: ${row(s,values[0])}. Row B: ${row(t,values[1])}. Which number is between their counts?`,`Hàng A: ${row(s,values[0])}. Hàng B: ${row(t,values[1])}. Số nào nằm giữa số hình của hai hàng?`);explanation=f(`The counts are ${values[0]} and ${values[1]}; ${answer} is between them.`,`Hai hàng có ${values[0]} và ${values[1]} hình. Số ở giữa là ${answer}.`);}
 else{task='count-next';const m=int(r,Math.max(1,lo-1),max-1);answer=m+1;values=[m];text=f(`Count the ${s}: ${row(s,m)}. Which number comes just after that count?`,`Đếm các hình ${s}: ${row(s,m)}. Số liền sau số vừa đếm là số nào?`);explanation=f(`There are ${m}; the next number is ${answer}.`,`Có ${m} hình; số liền sau là ${answer}.`);}
 return numeric(text,answer,max,values,task,values,r,en,opts,{reasoning,explanation});
 }};}
function compose10(opts){return {forms:2,flexForms:true,generate(level,form,r,en){
 const f=bi(en),total=int(r,level===0?2:level===1?4:6,10),a=int(r,1,total-1),b=total-a,s=choose(r,icons),t=choose(r,icons.filter(x=>x!==s));let task,text,answer,values;
 if(level===0&&form===0){task='combine-parts';answer=total;values=[a,b];text=f(`Join ${row(s,a)} and ${row(t,b)}. How many shapes together?`,`Gộp ${row(s,a)} với ${row(t,b)}. Có tất cả bao nhiêu hình?`);}
 else if(level===0){task='split-visible';answer=b;values=[total,a];text=f(`There are ${total} shapes in two groups: ${row(s,a)} and ${row(t,b)}. How many in the second group?`,`Có ${total} hình, tách thành hai nhóm ${row(s,a)} và ${row(t,b)}. Nhóm thứ hai có bao nhiêu hình?`);}
 else if(level===1&&form===0){task='hidden-part';answer=b;values=[total,a];text=f(`There are ${total} counters. You see ${a}; the rest are hidden. How many are hidden?`,`Có ${total} quân đếm. Nhìn thấy ${a}, còn lại bị che. Có bao nhiêu quân bị che?`);}
 else if(level===1){task='complete-part';answer=b;values=[total,a];text=f(`A box needs ${total} cards. There are ${a} in it. How many more are needed?`,`Hộp cần đủ ${total} thẻ. Đã có ${a} thẻ. Cần thêm bao nhiêu thẻ?`);}
 else if(form===0){task='move-one-part';answer=b+1;values=[total,a];text=f(`Two groups contain ${total} counters. The first has ${a}. Move one from the first to the second. How many in the second now?`,`Hai nhóm có ${total} quân đếm, nhóm đầu có ${a}. Chuyển một quân từ nhóm đầu sang nhóm sau. Nhóm sau có bao nhiêu?`);}
 else{task='split-two-conditions';const x=int(r,1,Math.floor((total-1)/2));answer=total-x;values=[total,x];text=f(`Split ${total} shapes into two groups. The smaller group has ${x}. How many are in the larger group?`,`Tách ${total} hình thành hai nhóm. Nhóm ít hơn có ${x} hình. Nhóm nhiều hơn có bao nhiêu hình?`);}
 const explanation=task==='move-one-part'?f(`The second group had ${b}; after moving one it has ${answer}.`,`Nhóm sau có ${total} bớt ${a} là ${b}; thêm một quân thành ${answer}.`):f(`The two parts make ${total}. The required number is ${answer}.`,`Hai phần gộp thành ${total}. Số cần tìm là ${answer}.`);
 return numeric(text,answer,10,values,task,values,r,en,opts,{reasoning:level+1,explanation});
 }};}
function placeFamily(max,opts,grade){return {forms:2,flexForms:true,generate(level,form,r,en){
 const f=bi(en),digits=Math.log10(max+1)>=9?9:Math.floor(Math.log10(max)),hi=digits===2?99:pow(digits)-1;
 const low=pow(digits-1),n0=int(r,low,hi);let n=n0;
 if(max===100&&level===0&&form===0&&r()<0.12){
  return numeric(f('Ten tens make which number?','Mười chục bằng số nào?'),100,100,[10,90,99],'expanded-to-number',[100],r,en,opts,{explanation:f('Ten tens make 100.','Mười chục bằng một trăm.')});
 }
 // Higher grades focus on the newly introduced highest place rather than repeating earlier ranges.
 if(level===1&&digits>=2){const p=pow(int(r,0,digits-2));n=n-digit(n,p)*p;}
 const j=int(r,0,digits-1),p=pow(j),v=digit(n,p),name=f(...placeNames[j]);
 let task,text,answer,values,explanation;
 const parts=Array.from({length:digits},(_,i)=>digit(n,pow(i))*pow(i)).filter(Boolean).reverse();
 if(level===0&&form===0){task='expanded-to-number';answer=n;values=parts;text=f(`Write the number made from ${parts.join(' + ')}.`,`Viết số gồm ${parts.join(' + ')}.`);explanation=f(`Combine the place values to get ${n}.`,`Gộp các giá trị theo hàng được ${n}.`);}
 else if(level===0){task='read-place-digit';answer=v;values=[n,p];text=f(`In ${n}, which digit is in the ${name} place?`,`Trong số ${n}, chữ số ở hàng ${name} là số nào?`);explanation=f(`The ${name} digit is ${v}.`,`Chữ số hàng ${name} là ${v}.`);}
 else if(level===1&&form===0){task='zero-place-digit';answer=v;values=[n,p];text=f(`Read ${n} carefully. Which digit is in the ${name} place?`,`Đọc kĩ số ${n}. Chữ số hàng ${name} là số nào?`);explanation=f(`Keep zero placeholders. The digit is ${v}.`,`Giữ đúng vị trí cả chữ số 0. Chữ số cần tìm là ${v}.`);}
 else if(level===1){task='place-value';answer=v*p;values=[n,p];text=f(`What is the value of the ${name} digit in ${n}?`,`Chữ số hàng ${name} trong ${n} có giá trị bao nhiêu?`);explanation=f(`The digit ${v} in the ${name} place represents ${answer}.`,`Chữ số ${v} ở hàng ${name} có giá trị ${answer}.`);}
 else if(form===0){task='rebuild-place';answer=n;values=[n-v*p,p,v];text=f(`A number has the same digits as ${n-v*p} except its ${name} digit is ${v}. What is the number?`,`${[null,'Thẻ số','Số trên bảng','Mã tủ sách','Mã cuốn sách','Mã hồ sơ'][grade]} đang ghi ${n-v*p}. Đổi chữ số hàng ${name} thành ${v}, giữ các hàng khác. Số mới là bao nhiêu?`);explanation=f(`Replace the ${name} digit to get ${n}.`,`Thay đúng chữ số hàng ${name} được ${n}.`);}
 else{task='change-place';const w=choose(r,Array.from({length:10},(_,i)=>i).filter(x=>x!==v&&(j!==digits-1||x>0)));answer=n+(w-v)*p;values=[n,p,w];text=f(`Change only the ${name} digit of ${n} to ${w}. What number results?`,`Chỉ đổi chữ số hàng ${name} của ${n} thành ${w}. Được số nào?`);explanation=f(`Keep the other digits unchanged. The new number is ${answer}.`,`Giữ nguyên các hàng còn lại. Số mới là ${answer}.`);}
 // Digit questions use digit distractors, not unrelated multi-digit choices.
 const cap=['read-place-digit','zero-place-digit'].includes(task)?9:max;
 return numeric(text,answer,cap,values,task,values,r,en,opts,{reasoning:level+1,explanation});
 }};}
const roundingSpecs={round1003:[10000,[10,100]],round100003:[100000,[1000,10000]],round1000004:[999999999,[100000]]};
function rounding(suffix,opts){return {forms:2,flexForms:true,generate(level,form,r,en){
 const [max,units]=roundingSpecs[suffix],p=choose(r,units),f=bi(en),name=f(...placeNames[Math.log10(p)]),k=int(r,1,Math.min(Math.floor(max/p)-1,[35,120,800][level])),base=k*p;
 let task,text,answer,values;
 if(level===0){const rest=choose(r,Array.from({length:p<=100? p-1:30},(_,i)=>p<=100?i+1:Math.floor((i+1)*p/31)).filter(x=>Math.floor(x/(p/10))!==5));const n=base+rest;answer=Math.floor((n+p/2)/p)*p;values=[n,p];task=form===0?'round-direct':'round-estimate';text=form===0?f(`Round ${n} to the nearest ${name}.`,`Làm tròn ${n} đến hàng ${name}.`):f(`A school counted ${n} items. Estimate to the nearest ${name}.`,`Trường đếm được ${n} đồ dùng. Ước lượng đến hàng ${name}.`);}
 else if(level===1){const n=base+p/2+(form===0?0:choose(r,[-1,1]));answer=Math.floor((n+p/2)/p)*p;values=[n,p];task=form===0?'round-midpoint':'round-near-midpoint';text=f(`Round ${n} to the nearest ${name}.`,`Làm tròn ${n} đến hàng ${name}.`);}
 else if(form===0){task='round-inverse';answer=base+int(r,-p/2,p/2-1);values=[base,p,answer];const wrong=[base-p/2-1,base+p/2,base+p];text=f(`Which of ${[answer,...wrong].sort((a,b)=>a-b).join(', ')} rounds to ${base} at the ${name} place?`,`Trong các số ${[answer,...wrong].sort((a,b)=>a-b).join(', ')}, số nào làm tròn đến hàng ${name} được ${base}?`);return {text,answer,wrong:wrong.map(String),explanation:f(`Numbers from ${base-p/2} to ${base+p/2-1} round to ${base}.`,`Các số từ ${base-p/2} đến ${base+p/2-1} làm tròn được ${base}.`),audit:{kind:'integer-structure',task,values,reasoning:3,magnitude:answer}};}
 else{task='round-upper-bound';answer=base+p/2-1;values=[base,p];text=f(`What is the greatest whole number that rounds to ${base} at the ${name} place?`,`Số tự nhiên lớn nhất làm tròn đến hàng ${name} được ${base} là số nào?`);}
 return numeric(text,answer,max,[base,base+p,base-p,answer+p,answer-p],task,values,r,en,opts,{reasoning:level+1,explanation:task==='round-upper-bound'?f(`The next midpoint is ${base+p/2}; one less is ${answer}.`,`Mốc giữa kế tiếp là ${base+p/2}; bớt một được ${answer}.`):f(`Compare with the midpoint ${base+p/2}. The rounded number is ${answer}.`,`So sánh với mốc giữa ${base+p/2}. Số làm tròn là ${answer}.`)});
 }};}
export function integerStructureFamily(grade,suffix,opts){
 if(grade===1&&suffix==='num5')return counting(5,opts);
 if(grade===1&&suffix==='num10')return counting(10,opts);
 if(grade===1&&suffix==='compose10')return compose10(opts);
 if(suffix==='compose1000')return placeFamily(1000,opts,grade);
 if(suffix==='place4')return placeFamily(1000000,opts,grade);
 if(roundingSpecs[suffix])return rounding(suffix,opts);
 const m=/^num(100|1000|10000|100000|1000000|999999999)$/.exec(suffix);
 return m?placeFamily(Number(m[1]),opts,grade):null;
}
