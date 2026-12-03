// Additional curriculum-specific numerical topics. No arbitrary cross-topic fallback.
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const pick=(r,values)=>values[int(r,0,values.length-1)];
const add=(...v)=>['+',...v],sub=(a,b)=>['-',a,b],mul=(...v)=>['×',...v],div=(a,b)=>['÷',a,b],floor=(a,b)=>['floor',a,b];
const evaluate=e=>typeof e==='number'?e:(({'+':v=>v.reduce((a,b)=>a+b,0),'-':v=>v[0]-v[1],'×':v=>v.reduce((a,b)=>a*b,1),'÷':v=>v[0]/v[1],floor:v=>Math.floor(v[0]/v[1]),'%':v=>v[0]%v[1]})[e[0]])(e.slice(1).map(evaluate));
const bi=en=>(a,b)=>en?a:b;
const handler=generate=>({forms:2,flexForms:true,generate});
const format=(e,en)=>typeof e==='number'?String(e):e[0]==='floor'?`${en?'whole quotient of':'thương nguyên của'} ${format(e[1],en)} / ${format(e[2],en)}`:`(${e.slice(1).map(v=>format(v,en)).join(` ${e[0]} `)})`;
function result(text,expr,task,r,en,opts,level,{max=999999999,errors=[],scale=1,explanation}={}){
 const answer=evaluate(expr);if(!Number.isSafeInteger(answer)||answer<0||answer>max)throw Error(`BANK_PRIORITY_RANGE: ${task}: ${answer}`);
 const show=n=>scale===1?String(n):(n/scale).toFixed(Math.log10(scale)).replace('.',en?'.':',');
 const wrong=opts(answer,max,errors,r).map(x=>show(Number(x)));
 return {text,answer:show(answer),wrong,explanation:explanation??(en?`Calculate ${format(expr,en)} = ${answer}${scale===1?'':`; in decimal form: ${show(answer)}`}.`:`Tính ${format(expr,en)} = ${answer}${scale===1?'':`; viết dưới dạng thập phân: ${show(answer)}`}.`),audit:{kind:'priority-math',expr,scale,task,reasoning:level+1}};
}
function roundNumbers(suffix,opts){return handler((level,form,r,en)=>{
 const f=bi(en),a=10*int(r,1,90),b=int(r,1,9),n=a+b,c=100*int(r,1,9),base=10*int(r,1,9);
 let text,expr,task;
 if(suffix==='roundnum1000'){
  if(level===0){task=form?'round-hundred-value':'round-ten-value';const p=form?100:10,k=int(r,1,Math.floor(1000/p));text=f(`Write ${k} ${form?'hundreds':'tens'} as a number.`,`Viết ${k} ${form?'trăm':'chục'} thành số.`);expr=mul(k,p);}
  else if(level===1){task=form?'round-tens-in-hundred':'round-count-tens';text=form?f(`What round ten is ${base} more than ${c}, but not a round hundred?`,`Số tròn chục nào lớn hơn ${c} đúng ${base} và không tròn trăm?`):f(`How many tens are in ${a}?`,`Số ${a} gồm bao nhiêu chục?`);expr=form?add(c,base):div(a,10);}
  else {task=form?'round-hundred-between':'round-ten-between';const p=form?100:10,k=form?int(r,1,9)*100:int(r,1,99)*10;const d=int(r,1,p-1),e=int(r,1,p-1);text=f(`Find the only multiple of ${p} strictly between ${Math.max(0,k-d)} and ${Math.min(1000,k+e)}.`,`Tìm số tròn ${form?'trăm':'chục'} duy nhất lớn hơn ${Math.max(0,k-d)} và nhỏ hơn ${Math.min(1000,k+e)}.`);expr=k;}
 }else{
  const vals=level===0?[100,200,300,400].map(x=>x+100*int(r,0,5)):Array.from({length:4},(_,i)=>100*(i+1)+10*int(r,0,9));const unique=[...new Set(vals)];if(unique.length<4)return roundNumbers(suffix,opts).generate(level,form,r,en);const sorted=unique.sort((a,b)=>a-b);const order=[...sorted];const offset=int(r,0,3);const shown=order.slice(offset).concat(order.slice(0,offset));const rank=level===2?(form?2:1):form?0:3;task=`round-compare-${level}-${form}`;text=f(`From ${shown.join(', ')}, choose the ${rank===0?'smallest':rank===3?'largest':rank===1?'second smallest':'second largest'} number.`,`Trong các số ${shown.join(', ')}, chọn số ${rank===0?'bé nhất':rank===3?'lớn nhất':rank===1?'bé thứ hai':'lớn thứ hai'}.`);expr=sorted[rank];return {text,answer:String(expr),wrong:sorted.filter(v=>v!==expr).map(String),explanation:f(`Increasing order: ${sorted.join(', ')}.`,`Thứ tự tăng dần: ${sorted.join(', ')}.`),audit:{kind:'priority-choice',rule:'rank',values:shown,rank,task,reasoning:level+1}};
 }
 return result(text,expr,task,r,en,opts,level,{max:1000,errors:[n,a,b,c]});
});}
function numericSequence(suffix,opts){return handler((level,form,r,en)=>{
 const f=bi(en),n=int(r,[10,1000,10000][level],[9999,999999,99999999][level]),even=n-n%2;let text,expr,task;
 if(suffix==='parity4'){
  const parity=form?1:0,offset=parity===n%2?2:1;
  task=`parity-${level}-${form}`;
  if(level===0){text=f(`Find the first ${form?'odd':'even'} number after ${n}.`,`Tìm số ${form?'lẻ':'chẵn'} đầu tiên sau ${n}.`);expr=add(n,offset);}
  else if(level===1){text=f(`Find the last ${form?'odd':'even'} number before ${n}.`,`Tìm số ${form?'lẻ':'chẵn'} liền trước ${n} (gần nhất).`);expr=sub(n,offset);}
  else{const a=even+parity;const vals=[a-1,a,a+1,a+3];text=f(`Which ${form?'odd':'even'} number is greater than ${a-2} and less than ${a+2}: ${vals.join(', ')}?`,`Số ${form?'lẻ':'chẵn'} nào lớn hơn ${a-2} và bé hơn ${a+2}: ${vals.join(', ')}?`);return {text,answer:String(a),wrong:vals.filter(x=>x!==a).map(String),explanation:f(`${a} satisfies both bounds and has the required last digit.`,`${a} nằm trong khoảng đã cho và có chữ số tận cùng phù hợp.`),audit:{kind:'priority-choice',rule:'parity-range',values:vals,min:a-2,max:a+2,parity,task,reasoning:level+1}};}
 }else{task=`natural-${level}-${form}`;if(level===0){text=f(`What is the ${form?'previous':'next'} natural number of ${n}?`,`Số liền ${form?'trước':'sau'} của ${n} là gì?`);expr=add(n,form?-1:1);}else if(level===1){text=f(`Fill in: ${form?`${n-1}, ?, ${n+1}, ${n+2}`:`${n-2}, ${n-1}, ?, ${n+1}`}.`,`Điền số vào dãy: ${form?`${n-1}, ?, ${n+1}, ${n+2}`:`${n-2}, ${n-1}, ?, ${n+1}`}.`);expr=n;}else{const d=int(r,2,8);text=f(`Start at ${n}. Move ${d} natural-number positions ${form?'backward':'forward'}. Which number?`,`Bắt đầu từ ${n}. Đếm ${form?'lùi':'tiến'} ${d} số tự nhiên liên tiếp. Đến số nào?`);expr=add(n,form?-d:d);}}
 return result(text,expr,task,r,en,opts,level,{errors:[n,even,n+10,n-10]});
});}
const months=[31,28,31,30,31,30,31,31,30,31,30,31];
const daysEn=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const daysVi=['thứ Hai','thứ Ba','thứ Tư','thứ Năm','thứ Sáu','thứ Bảy','Chủ nhật'];
function calendar(opts){return handler((level,form,r,en)=>{
 const f=bi(en),m=int(r,1,11),length=months[m-1],start=int(r,0,6),d=int(r,2,length-1),days=en?daysEn:daysVi;let text,task,expr;
 if(level===0){task=form?'calendar-weekday':'calendar-date';if(form){text=f(`The first day of month ${m} is ${days[start]}. What day of the week is date ${d}?`,`Ngày 1 tháng ${m} là ${days[start]}. Ngày ${d} là thứ mấy?`);const idx=(start+d-1)%7;return {text,answer:days[idx],wrong:[1,2,3].map(x=>days[(idx+x)%7]),explanation:f(`Count forward ${d-1} days from the first.`,`Đếm tiếp ${d-1} ngày kể từ ngày 1.`),audit:{kind:'priority-choice',rule:'weekday',start,offset:d-1,days,task,reasoning:level+1}};}text=f(`The calendar of month ${m} ends on date ${length}. What is the date immediately before the last day?`,`Lịch tháng ${m} kết thúc vào ngày ${length}. Ngày ngay trước ngày cuối tháng là ngày nào?`);expr=sub(length,1);}
 else if(level===1){const offset=int(r,1,Math.min(d-1,length-d));task=form?'calendar-before':'calendar-after';text=f(`In month ${m}, what is the date ${offset} days ${form?'before':'after'} date ${d}?`,`Trong tháng ${m}, ${form?'trước':'sau'} ngày ${d} đúng ${offset} ngày là ngày nào?`);expr=add(d,form?-offset:offset);}
 else {const remaining=int(r,0,5),end=length-remaining,next=int(r,1,8);task=form?'calendar-cross-distance':'calendar-cross-date';text=form?f(`Month ${m} ends on date ${length}. How many days from ${end}/${m} to ${next}/${m+1}?`,`Tháng ${m} có ${length} ngày. Từ ${end}/${m} đến ${next}/${m+1} cách bao nhiêu ngày?`):f(`Month ${m} ends on date ${length}. Start at ${end}/${m} and count forward ${remaining+next} days. What is the date in month ${m+1}?`,`Tháng ${m} có ${length} ngày. Từ ${end}/${m} đếm tiếp ${remaining+next} ngày. Đến ngày bao nhiêu của tháng ${m+1}?`);expr=form?add(remaining,next):sub(remaining+next,remaining);}
 return result(text,expr,task,r,en,opts,level,{max:31,errors:[d,length,d-1,d+1]});
});}
function money(grade,opts){return handler((level,form,r,en)=>{
 const f=bi(en),unit=100,max=grade===2?1000:100000;const a=int(r,1,grade===2?4:100)*unit,b=int(r,1,grade===2?4:100)*unit,extra=int(r,1,grade===2?2:20)*unit,total=a+b,paid=total+extra;let text,expr,task;
 if(level===0){task=form?'money-two-prices':'money-two-amounts';text=form?f(`A pencil costs ${a} dong and an eraser costs ${b} dong. Total cost in dong?`,`Bút chì giá ${a} đồng, tẩy giá ${b} đồng. Tổng giá bao nhiêu đồng?`):f(`Two envelopes contain ${a} dong and ${b} dong. How much altogether?`,`Hai phong bì có ${a} đồng và ${b} đồng. Tổng cộng bao nhiêu đồng?`);expr=add(a,b);}
 else if(level===1){task=form?'money-missing-amount':'money-change';text=form?f(`You have ${a} dong and need ${total} dong. How much more?`,`Có ${a} đồng, cần ${total} đồng. Cần thêm bao nhiêu?`):f(`An item costs ${a} dong. You give ${a+b} dong. Change?`,`Món hàng giá ${a} đồng. Trả ${a+b} đồng. Tiền thừa bao nhiêu?`);expr=sub(total,a);}
 else{task=form?'money-missing-price':'money-two-item-change';text=form?f(`Two things cost ${total} dong in all. One costs ${b} dong. How much is the other?`,`Hai món giá tổng cộng ${total} đồng. Một món giá ${b} đồng. Món kia bao nhiêu?`):f(`You have ${paid} dong. Buy two things costing ${a} and ${b} dong. How much remains?`,`Có ${paid} đồng. Mua hai món giá ${a} và ${b} đồng. Còn bao nhiêu?`);expr=form?sub(total,b):sub(paid,add(a,b));}
 const scaled=opts(evaluate(expr)/100,max/100,[a/100,b/100,total/100,paid/100],r).map(v=>String(Number(v)*100));return {text,answer:String(evaluate(expr)),wrong:scaled,explanation:f(`Use the given prices: ${format(expr,en)} = ${evaluate(expr)} dong.`,`Dựa vào số tiền đã cho: ${format(expr,en)} = ${evaluate(expr)} đồng.`),audit:{kind:'priority-math',expr,scale:1,task,reasoning:level+1}};
});}
function data(suffix,grade,opts){return handler((level,form,r,en)=>{
 const f=bi(en),names=['A','B','C','D'],max=grade===2?10:grade===3?25:90,vals=[];while(vals.length<4){const v=int(r,2,max);if(!vals.includes(v))vals.push(v);}let display=names.map((n,i)=>`${n}: ${vals[i]}`).join(' | ');
 if(suffix==='picturechart2')display=names.map((n,i)=>`${n}: ${'●'.repeat(vals[i])}`).join(' | ');
 if(suffix==='data2'){const items=names.flatMap((n,i)=>Array(vals[i]).fill(n));for(let i=items.length-1;i>0;i--){const j=int(r,0,i);[items[i],items[j]]=[items[j],items[i]];}display=items.join(' ');}
 if(suffix==='barchart4'){vals.splice(0,4,...[1,2,3,4].map(x=>x+int(r,0,1)*4));if(new Set(vals).size!==4)return data(suffix,grade,opts).generate(level,form,r,en);display=names.map((n,i)=>`${n}: ${'■'.repeat(vals[i])}`).join(' | ');}
 const chart=suffix==='picturechart2'||suffix==='barchart4';const intro=suffix==='data2'?f(`Sort these cards by letter: ${display}.`,`Phân loại các thẻ theo chữ: ${display}.`):chart?f(`Each symbol represents 1 item. ${display}.`,`Mỗi kí hiệu ứng với 1 vật. ${display}.`):f(`Number of books: ${display}.`,`Số quyển sách: ${display}.`);const v=vals;let text,expr,task;
 if(level===0){const i=int(r,0,3);task=form?'data-read-largest':'data-read-group';text=intro+' '+(form?f('What is the largest count?','Số lượng lớn nhất là bao nhiêu?'):f(`How many are in group ${names[i]}?`,`Nhóm ${names[i]} có bao nhiêu?`));expr=form?Math.max(...v):v[i];}
 else if(level===1){const i=int(r,0,3),j=(i+int(r,1,3))%4;task=form?'data-difference':'data-sum-two';text=intro+' '+(form?f(`What is the difference between ${names[i]} and ${names[j]}?`,`Chênh lệch giữa nhóm ${names[i]} và ${names[j]} là bao nhiêu?`):f(`How many in ${names[i]} and ${names[j]} together?`,`Hai nhóm ${names[i]} và ${names[j]} có tất cả bao nhiêu?`));expr=form?sub(Math.max(v[i],v[j]),Math.min(v[i],v[j])):add(v[i],v[j]);}
 else {const i=int(r,0,3),other=v.filter((_,j)=>j!==i);task=form?'data-missing':'data-total-except';if(form){const total=v.reduce((x,y)=>x+y);const visible=names.map((n,j)=>`${n}: ${j===i?'?':v[j]}`).join(' | ');text=f(`Total is ${total}. ${visible}. Find ${names[i]}.`,`Tổng là ${total}. ${visible}. Tìm số lượng nhóm ${names[i]}.`);expr=sub(total,add(...other));}else{text=intro+' '+f(`How many items are there outside group ${names[i]}?`,`Có bao nhiêu vật không thuộc nhóm ${names[i]}?`);expr=add(...other);}}
 return result(text,expr,task,r,en,opts,level,{max:grade===2?100:1000,errors:v});
});}
function temperature(opts){return handler((level,form,r,en)=>{
 const f=bi(en),a=int(r,10,39),b=int(r,0,a-1),c=int(r,0,9);let text,expr,task=`temperature-${level}-${form}`;
 if(level===0){const marks=Array.from({length:4},(_,i)=>a-6+i*2);text=form?f(`The pointer is at ${a} on a Celsius thermometer. What is the temperature in °C?`,`Kim nhiệt kế chỉ vạch ${a}. Nhiệt độ là bao nhiêu °C?`):f(`Thermometer marks: ${marks.join(' | ')} ← pointer at the last mark. Read °C.`,`Các vạch nhiệt kế: ${marks.join(' | ')} ← kim chỉ vạch cuối. Đọc số °C.`);expr=a;}
 else if(level===1){text=f(`Morning: ${a}°C, evening: ${b}°C. What is the ${form?'lower':'higher'} temperature in °C?`,`Buổi sáng: ${a}°C, buổi tối: ${b}°C. Nhiệt độ ${form?'thấp':'cao'} hơn là bao nhiêu °C?`);expr=form?b:a;}
 else{text=form?f(`The temperature falls by ${c}°C from ${a}°C. What is it now?`,`Nhiệt độ giảm ${c}°C từ ${a}°C. Bây giờ là bao nhiêu °C?`):f(`At noon it is ${a}°C; in the morning ${b}°C. By how many degrees did it rise?`,`Buổi trưa ${a}°C, buổi sáng ${b}°C. Tăng bao nhiêu độ?`);expr=form?sub(a,c):sub(a,b);}
 return result(text,expr,task,r,en,opts,level,{max:50,errors:[a,b,c]});
});}
function areaUnit(opts){return handler((level,form,r,en)=>{const f=bi(en),a=int(r,2,8),b=int(r,2,8),c=int(r,1,5),total=a+b;let text,expr,task=`area-units-${level}-${form}`;
 if(level===0){text=f(`Each shaded square is 1 cm². ${form?'Row A':'Row B'}: ${'■'.repeat(a)} | ${form?'Row B':'Row A'}: ${'■'.repeat(b)}. Total area in cm²?`,`Mỗi ô tô màu là 1 cm². ${form?'Hàng A':'Hàng B'}: ${'■'.repeat(a)} | ${form?'Hàng B':'Hàng A'}: ${'■'.repeat(b)}. Tổng diện tích bao nhiêu cm²?`);expr=add(a,b);}
 else if(level===1){text=f(`Shape A has ${a} whole unit squares and shape B has ${b}. What is the ${form?'larger area':'difference in area'} in cm²?`,`Hình A có ${a} ô vuông 1 cm², hình B có ${b} ô. ${form?'Diện tích lớn hơn':'Chênh lệch diện tích'} là bao nhiêu cm²?`);expr=form?Math.max(a,b):sub(Math.max(a,b),Math.min(a,b));}
 else{text=form?f(`A shape covers ${total+c} unit squares. Remove ${c} squares. What is its remaining area in cm²?`,`Hình có ${total+c} ô vuông 1 cm². Bỏ ${c} ô. Diện tích còn lại bao nhiêu cm²?`):f(`Shape A covers ${total} unit squares. Shape B covers ${a}. How many unit squares must be added to B to match A?`,`Hình A phủ ${total} ô vuông 1 cm², hình B phủ ${a} ô. Cần thêm bao nhiêu ô vào B để bằng A?`);expr=form?sub(total+c,c):sub(total,a);}
 return result(text,expr,task,r,en,opts,level,{max:100,errors:[a,b,total,c]});});}
function time(suffix,opts){return handler((level,form,r,en)=>{
 const f=bi(en),h=int(r,1,7+level*3),m=int(r,1,59),n=int(r,1,59),k=int(r,2,8);let text,expr,task=`${suffix}-${level}-${form}`;
 if(suffix==='time4'){
  const year=int(r,level===0?100:1000,2026),century=Math.floor((year-1)/100)+1;
  if(level===0){text=form?f(`${h} minutes equal how many seconds?`,`${h} phút bằng bao nhiêu giây?`):f(`Which century contains year ${year}?`,`Năm ${year} thuộc thế kỉ thứ mấy?`);expr=form?mul(h,60):century;}
  else if(level===1){text=form?f(`${h} minutes ${m} seconds = how many seconds?`,`${h} phút ${m} giây = bao nhiêu giây?`):f(`Century ${century} begins in which year?`,`Thế kỉ ${century} bắt đầu vào năm nào?`);expr=form?add(mul(h,60),m):add(mul(sub(century,1),100),1);}
  else{text=form?f(`A task takes ${h} minutes ${m} seconds. Another takes ${n} seconds more. Total time of the second task in seconds?`,`Việc thứ nhất mất ${h} phút ${m} giây. Việc thứ hai lâu hơn ${n} giây. Việc thứ hai mất bao nhiêu giây?`):f(`The year ${year} and the year ${year+100} are one century apart. Which century is the later year in?`,`Năm ${year} và năm ${year+100} cách nhau một thế kỉ. Năm sau thuộc thế kỉ thứ mấy?`);expr=form?add(mul(h,60),m,n):add(century,1);}
 }else if(suffix==='timeadd5'){
  if(level===0){text=f(`${h} ${form?'hours':'minutes'} ${form?'+':'-'} ${form?k:1} ${form?'hours':'minutes'} = ? (${form?'hours':'minutes'})`,`${h} ${form?'giờ':'phút'} ${form?'+':'-'} ${form?k:1} ${form?'giờ':'phút'} = ? (${form?'giờ':'phút'})`);expr=form?add(h,k):sub(h,1);if(h===1&&form===0)text=f(`A ${h} minute pause minus 1 minute leaves how many minutes?`,`Nghỉ ${h} phút, bớt 1 phút, còn bao nhiêu phút?`);}
  else if(level===1){text=f(`${h} h ${m} min ${form?'+':'-'} ${n} min = ? (minutes)`,`${h} giờ ${m} phút ${form?'+':'-'} ${n} phút = ? (phút)`);expr=form?add(mul(h,60),m,n):sub(add(mul(h,60),m),n);}
  else{const start=h*60+m,end=start+n+k*60;const clock=t=>`${Math.floor(t/60)}:${String(t%60).padStart(2,'0')}`;text=form?f(`Start at ${clock(start)} and finish at ${clock(end)} on the same day. How many minutes passed?`,`Bắt đầu ${clock(start)}, kết thúc ${clock(end)} cùng ngày. Bao nhiêu phút đã trôi qua?`):f(`A ${k} h ${n} min event starts ${m} minutes later than expected. How many minutes from the expected start to the end?`,`Sự kiện kéo dài ${k} giờ ${n} phút, bắt đầu muộn ${m} phút. Từ giờ dự kiến bắt đầu đến khi kết thúc là bao nhiêu phút?`);expr=form?sub(end,start):add(mul(k,60),n,m);}
 }else{
  if(level===0){const a=int(r,2,12);text=form?f(`${a*k} minutes shared equally among ${k} tasks = ? minutes per task.`,`${a*k} phút chia đều cho ${k} việc = ? phút mỗi việc.`):f(`${k} turns each last ${a} minutes. Total minutes?`,`${k} lượt, mỗi lượt ${a} phút. Tổng bao nhiêu phút?`);expr=form?div(a*k,k):mul(a,k);}
  else{const minutes=h*60+m;const total=minutes*k;text=form?f(`${total} minutes are split equally among ${k} sessions. Minutes per session?`,`${total} phút chia đều cho ${k} buổi. Mỗi buổi bao nhiêu phút?`):f(`${k} sessions, each ${h} h ${m} min. Total in minutes?`,`${k} buổi, mỗi buổi ${h} giờ ${m} phút. Tổng số phút?`);expr=form?div(total,k):mul(add(mul(h,60),m),k);if(level===2){text=form?f(`A course has ${k} identical sessions plus a ${n}-minute break. Total ${total+n} minutes. How many minutes per session?`,`Khóa học có ${k} buổi bằng nhau và nghỉ ${n} phút. Tổng ${total+n} phút. Mỗi buổi bao nhiêu phút?`):f(`There are ${k} sessions of ${h} h ${m} min each and one ${n}-minute break. Total minutes?`,`Có ${k} buổi, mỗi buổi ${h} giờ ${m} phút và một lần nghỉ ${n} phút. Tổng bao nhiêu phút?`);expr=form?div(sub(total+n,n),k):add(mul(minutes,k),n);}}
 }
 return result(text,expr,task,r,en,opts,level,{max:100000,errors:[h,m,n,k,h*60]});
});}
function decimal(suffix,opts){return handler((level,form,r,en)=>{
 const f=bi(en),sep=en?'.':',',digits=level+1,scale=10**digits,show=(n,s=scale)=>String((n/s).toFixed(Math.log10(s))).replace('.',sep),a=int(r,1,9*scale),b=int(r,1,9*scale),n=int(r,1,99),p=10**int(r,1,3);let text,expr,task=`${suffix}-${level}-${form}`,outScale=1,max=999999999,explanation;
 if(suffix==='decimal5'){
  const whole=Math.floor(a/scale),fraction=a%scale,pos=10**int(r,0,digits-1),digit=Math.floor(fraction/pos)%10;
  if(level===0){text=form?f(`What is the whole-number part of ${show(a)}?`,`Phần nguyên của ${show(a)} là số nào?`):f(`What is the tenths digit in ${show(a)}?`,`Chữ số hàng phần mười của ${show(a)} là gì?`);expr=form?whole:fraction;}
  else if(level===1){text=form?f(`Which digit in ${show(a)} is at place 1/${scale/pos}?`,`Chữ số ở hàng 1/${scale/pos} của ${show(a)} là gì?`):f(`Write ${whole} whole units and ${fraction} hundredths as a decimal.`,`Viết ${whole} đơn vị và ${fraction} phần trăm thành số thập phân.`);expr=form?digit:a;outScale=form?1:scale;}
  else {const newDigit=int(r,0,9);text=form?f(`In ${show(a)}, change the digit at place 1/${scale/pos} to ${newDigit}. What number results?`,`Đổi chữ số hàng 1/${scale/pos} của ${show(a)} thành ${newDigit}. Được số nào?`):f(`Write ${whole} whole units, ${Math.floor(fraction/100)} tenths, ${Math.floor(fraction/10)%10} hundredths and ${fraction%10} thousandths.`,`Viết ${whole} đơn vị, ${Math.floor(fraction/100)} phần mười, ${Math.floor(fraction/10)%10} phần trăm và ${fraction%10} phần nghìn.`);expr=form?add(sub(a,mul(digit,pos)),mul(newDigit,pos)):a;outScale=scale;}
 }else if(suffix==='decimalround5'){
  const places=level===0?0:level===1?(form?1:0):int(r,0,2),factor=10**(digits-places),rounded=Math.floor((a+factor/2)/factor),targetScale=10**places;outScale=targetScale;
  if(level<2){const val=level===0?(form?(a%10>=5?a:a+5):a%10>=5?a-5:a):a; text=f(`Round ${show(val)} to ${places} decimal places.`,`Làm tròn ${show(val)} đến ${places} chữ số sau dấu phẩy.`);expr=floor(add(val,factor/2),factor);}
  else{const base=Math.max(1,rounded),bound=base*factor+(form?factor/2-1:-factor/2);text=f(`What is the ${form?'largest':'smallest'} number with ${digits} decimal places that rounds to ${show(base,targetScale)} at ${places} decimal places?`,`Số ${form?'lớn':'bé'} nhất có ${digits} chữ số thập phân làm tròn đến ${places} chữ số thập phân được ${show(base,targetScale)} là gì?`);expr=bound;outScale=scale;}
 }else if(suffix==='decimalpow5'){
  const factor=level===0?10:level===1?pick(r,[100,1000]):p;
  if(level===0){text=f(`${show(a)} ${form?'÷':'×'} ${factor} = ?`,`${show(a)} ${form?'÷':'×'} ${factor} = ?`);expr=form?a:mul(a,factor);outScale=form?scale*factor:scale;}
  else if(level===1){text=f(`${show(a)} ${form?'÷':'×'} ${show(1,factor)} = ?`,`${show(a)} ${form?'÷':'×'} ${show(1,factor)} = ?`);expr=form?mul(a,factor):a;outScale=form?scale:scale*factor;}
  else{text=f(`Find the missing number: ? ${form?'×':'÷'} ${factor} = ${show(a)}.`,`Tìm số còn thiếu: ? ${form?'×':'÷'} ${factor} = ${show(a)}.`);expr=form?a:mul(a,factor);outScale=form?scale*factor:scale;}
 }else if(suffix==='hectare5'){
  const x=int(r,1,form?9:99);if(level===0){text=f(`${x} ${form?'ha':'km²'} = ? ${form?'m²':'ha'}`,`${x} ${form?'ha':'km²'} = ? ${form?'m²':'ha'}`);expr=mul(x,form?10000:100);}
  else if(level===1){text=f(`${show(a)} ${form?'ha':'km²'} = ? ${form?'m²':'ha'}`,`${show(a)} ${form?'ha':'km²'} = ? ${form?'m²':'ha'}`);expr=mul(a,form?10000:100);outScale=scale;}
  else{const ha=int(r,1,9);text=form?f(`Plot A is ${ha} ha. Plot B is ${ha*10000+x*100} m². Difference in m²?`,`Khu A ${ha} ha. Khu B ${ha*10000+x*100} m². Chênh lệch bao nhiêu m²?`):f(`A farm has ${x} ha and buys ${ha*10000} m² more. Total in ha?`,`Trang trại có ${x} ha, mua thêm ${ha*10000} m². Tổng bao nhiêu ha?`);expr=form?sub(ha*10000+x*100,mul(ha,10000)):add(x,div(ha*10000,10000));}
 }else if(suffix==='decimalmeasure5'){
  const [big,small,factor]=level===0?['m','dm',10]:pick(r,[['m','cm',100],['kg','g',1000],['m²','dm²',100]]);const whole=int(r,1,20),part=int(r,1,factor-1),total=whole*factor+part;
  if(level===0){text=f(`${form?total:part} ${small} = ? ${big}`,`${form?total:part} ${small} = ? ${big}`);expr=form?total:part;outScale=factor;}
  else if(level===1){text=f(`${whole} ${big} ${part} ${small} = ? ${form?big:small}`,`${whole} ${big} ${part} ${small} = ? ${form?big:small}`);expr=add(mul(whole,factor),part);outScale=form?factor:1;}
  else{const v=int(r,1,factor-1);text=form?f(`Compare ${show(total,factor)} ${big} and ${total+v} ${small}. Difference in ${big}?`,`So sánh ${show(total,factor)} ${big} và ${total+v} ${small}. Chênh lệch theo ${big}?`):f(`Add ${whole} ${big} ${part} ${small} and ${v} ${small}. Total in ${big}?`,`Cộng ${whole} ${big} ${part} ${small} và ${v} ${small}. Tổng theo ${big}?`);expr=form?sub(total+v,total):add(total,v);outScale=factor;}
 }else if(suffix==='circle5'){
  const radius=int(r,1,9),d=radius*2;outScale=100;
  if(level===0){const unit=pick(r,['cm','dm','m']),diameter=int(r,1,9),smallRadius=int(r,1,3);text=form?f(`A circle has diameter ${diameter} ${unit}. Find its circumference in ${unit} (use π=3${sep}14).`,`Hình tròn có đường kính ${diameter} ${unit}. Tính chu vi (${unit}), lấy π=3${sep}14.`):f(`A circle has radius ${smallRadius} ${unit}. Find its area in ${unit}² (use π=3${sep}14).`,`Hình tròn có bán kính ${smallRadius} ${unit}. Tính diện tích (${unit}²), lấy π=3${sep}14.`);expr=form?mul(diameter,314):mul(smallRadius*smallRadius,314);}
  else if(level===1){const unit=pick(r,['cm','dm','m']),v=int(r,1,9),factor=int(r,2,9);if(form){text=f(`A circular track has circumference ${v} ${unit}. How far are ${factor} laps?`,`Một đường tròn có chu vi ${v} ${unit}. Đi ${factor} vòng được bao nhiêu ${unit}?`);expr=mul(v,factor);outScale=1;}else{text=f(`A circle has radius ${v} ${unit}. Another circle has radius ${factor*v} ${unit}. Its area is how many times the first circle's area?`,`Một hình tròn có bán kính ${v} ${unit}, hình tròn khác có bán kính ${factor*v} ${unit}. Diện tích hình thứ hai gấp mấy lần hình thứ nhất?`);expr=mul(factor,factor);outScale=1;}}
  else{const r2=int(r,1,radius),outer=radius+r2,unit=pick(r,['cm','dm','m']);text=form?f(`Two circular gardens have areas ${outer*outer} and ${radius*radius} ${unit}². How much larger is the first area?`,`Hai khu vườn hình tròn có diện tích ${outer*outer} và ${radius*radius} ${unit}². Diện tích khu thứ nhất lớn hơn bao nhiêu ${unit}²?`):f(`A circular path has circumference ${radius*10} m. Walk ${r2} full laps, then another ${outer} m. Total distance in m?`,`Đường tròn có chu vi ${radius*10} m. Đi ${r2} vòng rồi đi thêm ${outer} m. Tổng quãng đường bao nhiêu mét?`);expr=form?sub(outer*outer,radius*radius):add(mul(radius*10,r2),outer);outScale=1;}
 }else throw Error(suffix);
 if(outScale>1)explanation=f(`Work in units of 1/${outScale}: ${format(expr,en)} = ${evaluate(expr)}. The result is ${show(evaluate(expr),outScale)}.`,`Tính theo đơn vị 1/${outScale}: ${format(expr,en)} = ${evaluate(expr)}. Viết kết quả ${show(evaluate(expr),outScale)}.`);
 return result(text,expr,task,r,en,opts,level,{max,scale:outScale,errors:[a,b,n,p],explanation});
});}
export function priorityMathFamily(grade,suffix,opts){
 if(['roundnum1000','compare1000round'].includes(suffix))return roundNumbers(suffix,opts);
 if(['parity4','natural4'].includes(suffix))return numericSequence(suffix,opts);
 if(['calendar2','calendar3'].includes(suffix))return calendar(opts);
 if(['money2','money3'].includes(suffix))return money(grade,opts);
 if(['data2','picturechart2','data3','data4','barchart4','data5'].includes(suffix))return data(suffix,grade,opts);
 if(suffix==='temp3')return temperature(opts);
 if(suffix==='areaunit3')return areaUnit(opts);
 if(['time4','timeadd5','timemul5'].includes(suffix))return time(suffix,opts);
 if(['decimal5','decimalround5','decimalpow5','hectare5','decimalmeasure5','circle5'].includes(suffix))return decimal(suffix,opts);
 return null;
}
