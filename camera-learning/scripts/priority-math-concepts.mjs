import {diagram,line,circle,text as label,palette} from './curriculum-diagrams.mjs';
// Exact fraction/decimal representations and finite scenario models for additional topics.
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const pick=(r,a)=>a[int(r,0,a.length-1)];
const bi=en=>(a,b)=>en?a:b;
const handler=generate=>({forms:2,flexForms:true,generate});
const add=(...v)=>['+',...v],sub=(a,b)=>['-',a,b],mul=(...v)=>['×',...v],div=(a,b)=>['÷',a,b],floor=(a,b)=>['floor',a,b];
const calc=e=>typeof e==='number'?e:(({'+':v=>v.reduce((a,b)=>a+b,0),'-':v=>v[0]-v[1],'×':v=>v.reduce((a,b)=>a*b,1),'÷':v=>v[0]/v[1],floor:v=>Math.floor(v[0]/v[1]),'%':v=>v[0]%v[1]})[e[0]])(e.slice(1).map(calc));
const show=(n,scale,en)=>scale===1?String(n):(n/scale).toFixed(Math.log10(scale)).replace('.',en?'.':',');
function num(text,expr,task,level,r,en,opts,{max=999999999,scale=1,errors=[],explanation}={}){
 const answer=calc(expr);if(!Number.isSafeInteger(answer)||answer<0||answer>max)throw Error(`BANK_CONCEPT_RANGE: ${task}: ${answer}`);
 return {text,answer:show(answer,scale,en),wrong:opts(answer,max,errors,r).map(v=>show(Number(v),scale,en)),explanation:explanation??bi(en)(`The required result is ${show(answer,scale,en)}.`,`Kết quả cần tìm là ${show(answer,scale,en)}.`),audit:{kind:'priority-math',expr,scale,task,reasoning:level+1}};
}
function choice(text,options,index,task,level,explanation,rule,values){if(options.length!==4||new Set(options).size!==4||!Number.isInteger(index)||index<0||index>3)throw Error(`BANK_CONCEPT_OPTIONS: ${task}`);return {text,answer:options[index],wrong:options.filter((_,i)=>i!==index),explanation,audit:{kind:'concept-choice',rule,values,task,reasoning:level+1}};}
function fraction(suffix,opts){return handler((level,form,r,en)=>{
 const f=bi(en),d=int(r,3,level===0?9:15),n=int(r,1,d-1),k=int(r,1,9),task=`${suffix}-${level}-${form}`;let text,expr,explanation;
 if(suffix==='unitfrac3'){
  const den=int(r,2,9),groups=int(r,2,9),total=den*groups;
  if(level===0){const pattern=Array(den).fill('□');pattern[int(r,0,den-1)]='■';text=form?f(`One of ${den} equal parts is coloured: ${pattern.join(' ')}. How many parts are not coloured?`,`Tô một trong ${den} phần bằng nhau: ${pattern.join(' ')}. Còn mấy phần chưa tô?`):f(`${pattern.join(' ')}: one equal part is coloured. How many equal parts are there?`,`${pattern.join(' ')}: tô một phần bằng nhau. Có bao nhiêu phần?`); // vary orientation via pattern; only 8 denominator values
   expr=form?sub(den,1):den;
  }else if(level===1){text=form?f(`Share ${total} beads equally among ${den} children. How many in one ${den===2?'half':`1/${den} part`}?`,`Chia đều ${total} viên bi cho ${den} bạn. Một phần ${den} có bao nhiêu viên?`):f(`Find 1/${den} of ${total}.`,`Tìm một phần ${den} của ${total}.`);expr=div(total,den);}
  else{text=form?f(`One ${den===2?'half':`1/${den} part`} of a group is ${groups} items. How many items in the whole group?`,`Một phần ${den} của một nhóm có ${groups} vật. Cả nhóm có bao nhiêu vật?`):f(`There are ${total} beads, shared equally into ${den} groups. Lan takes one group and Nam takes another. How many remain?`,`Có ${total} viên bi chia đều thành ${den} nhóm. Lan lấy một nhóm, Nam lấy một nhóm. Còn bao nhiêu viên?`);expr=form?mul(groups,den):sub(total,mul(2,div(total,den)));}
  if(level===0)explanation=form?f(`Subtract the coloured part: ${den} - 1 = ${den-1} uncoloured parts.`,`Bớt phần đã tô: ${den} - 1 = ${den-1} phần chưa tô.`):f(`Count all the equal parts, including the coloured one: ${den}.`,`Đếm tất cả các phần, kể cả phần đã tô, được ${den} phần.`);
   else if(level===1)explanation=f(`Divide the whole into equal groups: ${total} ÷ ${den} = ${groups}.`,`Chia đều ${total} vật thành ${den} nhóm: ${total} : ${den} = ${groups}.`);
   else explanation=form?f(`There are ${groups} items in each of ${den} parts: ${groups} × ${den} = ${total}.`,`Mỗi phần có ${groups} vật. Cả nhóm có ${groups} × ${den} = ${total} vật.`):f(`Each group has ${groups} items. After two groups are taken, ${total} - 2 × ${groups} = ${total-2*groups} remain.`,`Mỗi nhóm có ${groups} viên bi. Lấy đi hai nhóm, còn ${total} - 2 × ${groups} = ${total-2*groups} viên.`);
 }else if(suffix==='frac4'){
  if(level===0){const pieces=Array.from({length:d},(_,i)=>i<n?'■':'□');const offset=int(r,0,d-1),pattern=pieces.slice(offset).concat(pieces.slice(0,offset)).join(' ');text=form?f(`${pattern}. All pieces are equal. How many are coloured? (numerator)`,`${pattern}. Các phần bằng nhau. Có bao nhiêu phần tô màu (tử số)?`):f(`${pattern}. All pieces are equal. What is the denominator of the coloured fraction?`,`${pattern}. Các phần bằng nhau. Mẫu số của phân số chỉ phần tô màu là gì?`);expr=form?n:d;explanation=f(`${n} of ${d} equal parts are coloured: ${n}/${d}.`,`${n} trong ${d} phần bằng nhau được tô màu: ${n}/${d}.`);}
  else if(level===1){text=f(`For fraction ${n}/${d}, what is the ${form?'numerator':'denominator'}?`,`Trong phân số ${n}/${d}, ${form?'tử số':'mẫu số'} là số nào?`);expr=form?n:d;explanation=f(`The top number is ${n}; the bottom number is ${d}.`,`Tử số ở trên là ${n}; mẫu số ở dưới là ${d}.`);}
  else{text=form?f(`A cake has ${d} equal pieces. ${n} are eaten. What is the numerator of the fraction of the cake left?`,`Bánh có ${d} phần bằng nhau, đã ăn ${n} phần. Tử số của phân số chỉ phần bánh còn lại (mẫu ${d}) là gì?`):f(`A strip is cut into ${d} equal pieces. ${n} pieces are coloured. How many more pieces must be coloured to cover the whole strip?`,`Dải giấy chia thành ${d} phần bằng nhau, tô ${n} phần. Phải tô thêm mấy phần để tô kín cả dải?`);expr=sub(d,n);explanation=f(`There are ${d}-${n}=${d-n} uncoloured pieces.`,`Còn ${d}-${n}=${d-n} phần chưa tô.`);}
 }else if(suffix==='fracdivision4'){
  const a=int(r,1,level===0?20:100),b=int(r,2,level===0?9:20);
  if(level===0){text=f(`Write ${a} ÷ ${b} as an unreduced fraction. What is the ${form?'denominator':'numerator'}?`,`Viết ${a} ÷ ${b} dưới dạng phân số chưa rút gọn. ${form?'Mẫu số':'Tử số'} là gì?`);expr=form?b:a;}
  else if(level===1){text=form?f(`The fraction ${a}/${b} is the quotient of a number divided by ${b}. Find that number.`,`Phân số ${a}/${b} là thương của một số chia cho ${b}. Tìm số bị chia.`):f(`The fraction ${a}/${b} is the quotient of ${a} divided by a number. Find that number.`,`Phân số ${a}/${b} là thương của ${a} chia cho một số. Tìm số chia.`);expr=form?a:b;}
  else{const total=a*k;text=form?f(`${a} cakes are shared equally among ${b} children. Each share is written with denominator ${b}. What is its numerator?`,`${a} chiếc bánh chia đều cho ${b} bạn. Phần mỗi bạn viết với mẫu ${b}. Tử số là bao nhiêu?`):f(`${total} litres are shared equally among ${b*k} containers. Write each share with denominator ${b}. Find its numerator.`,`${total} lít chia đều vào ${b*k} bình. Viết phần mỗi bình dưới dạng phân số mẫu ${b}. Tử số là gì?`);expr=form?a:div(total,k);}
  explanation=f(`A divided by B is the fraction A/B.`,`Số bị chia là tử số, số chia là mẫu số.`);
 }else if(suffix==='fracdecimal5'){
  const power=10**int(r,1,level===0?2:3),base=pick(r,[2,4,5,10]),a=int(r,1,base-1),target=power%base===0?power:100,scaled=a*(target/base);
  if(level===0){const x=int(r,1,power-1);text=f(`In decimal fraction ${x}/${power}, find the ${form?'numerator':'denominator'}.`,`Phân số thập phân ${x}/${power} có ${form?'tử':'mẫu'} số là gì?`);expr=form?x:power;}
  else if(level===1){text=form?f(`Rewrite ${a}/${base} with denominator ${target}. Find the numerator.`,`Viết ${a}/${base} dưới dạng phân số có mẫu ${target}. Tìm tử số.`):f(`To rewrite ${a}/${base} with denominator ${target}, multiply both parts by what number?`,`Muốn viết ${a}/${base} với mẫu ${target}, nhân cả tử và mẫu với số nào?`);expr=form?mul(a,div(target,base)):div(target,base);}
  else{const v=int(r,1,9),p=10**int(r,1,2),q=p*10;text=form?f(`The decimal fractions ${v}/${p} and ?/${q} are equal. Find the missing numerator.`,`Hai phân số thập phân ${v}/${p} và ?/${q} bằng nhau. Tìm tử số thiếu.`):f(`Write ${v*10}/${q} with numerator ${v}. Find the denominator.`,`Viết ${v*10}/${q} thành phân số có tử số ${v}. Tìm mẫu số.`);expr=form?mul(v,10):div(q,10);}
  explanation=f(`Multiply or divide the numerator and denominator by the same number. The fraction's value stays the same.`,`Nhân hoặc chia cả tử và mẫu cho cùng một số thì giá trị phân số không đổi.`);
 }else if(suffix==='mixed5'){
  const whole=int(r,1,level===0?9:30),improper=whole*d+n;
  if(level===0){text=f(`In the mixed number ${whole} ${n}/${d}, what is the ${form?'numerator of the fractional part':'whole-number part'}?`,`Trong hỗn số ${whole} ${n}/${d}, ${form?'tử số của phần phân số':'phần nguyên'} là gì?`);expr=form?n:whole;}
  else if(level===1){text=form?f(`Write ${improper}/${d} as a mixed number. Find its whole-number part.`,`Đổi ${improper}/${d} thành hỗn số. Tìm phần nguyên.`):f(`Convert ${whole} ${n}/${d} to a fraction with denominator ${d}. Find the numerator.`,`Đổi hỗn số ${whole} ${n}/${d} thành phân số mẫu ${d}. Tìm tử số.`);expr=form?floor(improper,d):add(mul(whole,d),n);}
  else{text=form?f(`The fraction ${improper}/${d} equals ${whole} ?/${d}. Find the missing numerator.`,`Phân số ${improper}/${d} bằng hỗn số ${whole} ?/${d}. Tìm tử số thiếu.`):f(`The mixed number ? ${n}/${d} equals ${improper}/${d}. Find the missing whole number.`,`Hỗn số ? ${n}/${d} bằng ${improper}/${d}. Tìm phần nguyên thiếu.`);expr=form?sub(improper,mul(whole,d)):div(sub(improper,n),d);}
  explanation=f(`${improper} = ${whole} × ${d} + ${n}; so ${improper}/${d} = ${whole} ${n}/${d}.`,`${improper} = ${whole} × ${d} + ${n}; vậy ${improper}/${d} = ${whole} ${n}/${d}.`);
 }
 return num(text,expr,task,level,r,en,opts,{max:9999,errors:[n,d,k],explanation});
});}
function decimalCompare(){return handler((level,form,r,en)=>{const f=bi(en),scale=1000,vals=[];while(vals.length<4){const n=int(r,1,9*scale),v=level===0?Math.floor(n/100)*100:level===1?Math.floor(n/(vals.length%2?100:10))*(vals.length%2?100:10):n;if(!vals.includes(v))vals.push(v);}const displays=vals.map((v,i)=>show(level===0?v/100:level===1?v/(i%2?100:10):v,level===0?10:level===1?(i%2?10:100):1000,en));const rank=level===2?(form?2:1):form?0:3,sorted=[...vals].sort((a,b)=>a-b),index=vals.indexOf(sorted[rank]),label=rank===0?'smallest':rank===1?'second smallest':rank===2?'second largest':'largest',vi=rank===0?'bé nhất':rank===1?'bé thứ hai':rank===2?'lớn thứ hai':'lớn nhất';return choice(f(`Choose the ${label} decimal: ${displays.join(' ; ')}.`,`Chọn số thập phân ${vi}: ${displays.join(' ; ')}.`),displays,index,`decimalcompare-${level}-${form}`,level,f(`Compare whole parts first, then each decimal place. The answer is ${displays[index]}.`,`So sánh phần nguyên rồi lần lượt từng hàng thập phân. Đáp án ${displays[index]}.`),'decimal-rank',{vals,rank,displays});});}
function roman(opts){const symbols=['','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX'];return handler((level,form,r,en)=>{const f=bi(en),n=int(r,1,20),task=`roman-${level}-${form}`;if(level===0){if(form){const others=[];while(others.length<3){const v=int(r,1,20);if(v!==n&&!others.includes(v))others.push(v);}const vals=[n,...others];return choice(f(`Which Roman numeral means ${n}?`,`Chữ số La Mã nào biểu diễn số ${n}?`),vals.map(v=>symbols[v]),0,task,level,f(`${symbols[n]} means ${n}.`,`${symbols[n]} biểu diễn số ${n}.`),'roman-value',{vals,target:n});}return num(f(`What number is ${symbols[n]}?`,`Số La Mã ${symbols[n]} là số nào?`),n,task,level,r,en,opts,{max:20,explanation:f(`${symbols[n]} means ${n}.`,`${symbols[n]} biểu diễn số ${n}.`)});}
 const vals=[];while(vals.length<4){const x=int(r,1,20);if(!vals.includes(x))vals.push(x);}const sorted=[...vals].sort((a,b)=>a-b),rank=level===1?(form?3:0):(form?2:1),target=sorted[rank];return choice(f(`Which Roman numeral is ${rank===0?'smallest':rank===3?'largest':rank===1?'second smallest':'second largest'}: ${vals.map(v=>symbols[v]).join(', ')}?`,`Trong ${vals.map(v=>symbols[v]).join(', ')}, số nào ${rank===0?'bé nhất':rank===3?'lớn nhất':rank===1?'bé thứ hai':'lớn thứ hai'}?`),vals.map(v=>symbols[v]),vals.indexOf(target),task,level,f(`The numerical values in increasing order are ${sorted.join(', ')}.`,`Thứ tự giá trị tăng dần: ${sorted.join(', ')}.`),'roman-rank',{vals,rank});});}
function percent(suffix,opts){return handler((level,form,r,en)=>{const f=bi(en),task=`${suffix}-${level}-${form}`,count=int(r,2,level===0?20:50),total=count*int(r,2,5),p=int(r,1,9)*10,q=100-p;let text,expr,scale=1,explanation;
 if(suffix==='percentintro5'){
  if(level===0){const a=int(r,1,99);text=form?f(`There are 100 cards; ${a} are red. What percentage are red?`,`Có 100 thẻ, ${a} thẻ đỏ. Tỉ lệ thẻ đỏ là bao nhiêu phần trăm?`):f(`Write ${a}/100 as a percentage. What number goes before %?`,`Viết ${a}/100 dưới dạng phần trăm. Số trước kí hiệu % là gì?`);expr=a;}
  else if(level===1){const a=int(r,1,99);text=form?f(`Write ${show(a,100,en)} as a percentage.`,`Đổi ${show(a,100,en)} sang phần trăm (ghi số trước %).`):f(`Out of ${total} cards, ${count} are blue. Write their fraction with denominator 100. Find its numerator.`,`Trong ${total} thẻ có ${count} thẻ xanh. Viết tỉ lệ dưới dạng phân số mẫu 100, tìm tử số.`);if(!form&&100%(total/count)!==0)return percent(suffix,opts).generate(level,form,r,en);expr=form?a:div(mul(count,100),total);}
  else{const a=int(r,1,99),b=100-a;text=form?f(`Out of 100 pupils, ${a} chose swimming. The rest chose cycling. What percentage chose cycling?`,`Trong 100 bạn, ${a} bạn chọn bơi, còn lại chọn đạp xe. Bao nhiêu phần trăm chọn đạp xe?`):f(`There are ${a} red and ${b} blue cards. What percentage of ALL cards is red?`,`Có ${a} thẻ đỏ và ${b} thẻ xanh. Thẻ đỏ chiếm bao nhiêu phần trăm tổng số thẻ?`);expr=form?sub(100,a):a;}
  explanation=f(`Percentage means the number of parts out of 100.`,`Phần trăm biểu thị số phần trên 100 phần bằng nhau.`);
 }else if(suffix==='pie5'){
  const a=int(r,1,7)*10,b=int(r,1,(90-a)/10)*10,c=100-a-b,n=int(r,1,20)*100,labels=['A','B','C'];
  if(level===0){text=f(`A pie-chart legend shows A ${a}%, B ${b}%, C ${c}%. What is ${form?'the largest share':'the share of C'} (in %)?`,`Chú giải biểu đồ quạt tròn: A ${a}%, B ${b}%, C ${c}%. ${form?'Tỉ lệ lớn nhất':'Tỉ lệ nhóm C'} là bao nhiêu phần trăm?`);expr=form?Math.max(a,b,c):c;}
  else if(level===1){text=f(`A survey of ${n} pupils has A ${a}%, B ${b}%, C ${c}%. How many chose ${form?'B':'A'}?`,`Khảo sát ${n} bạn: A ${a}%, B ${b}%, C ${c}%. Có bao nhiêu bạn chọn ${form?'B':'A'}?`);expr=mul(n/100,form?b:a);}
  else{text=form?f(`Pie chart: A ${a}%, B ${b}%, C unknown. How many percentage points separate C and A?`,`Biểu đồ: A ${a}%, B ${b}%, C chưa biết. C và A chênh lệch bao nhiêu điểm phần trăm?`):f(`Pie chart: A ${a}%, B ${b}%, C unknown. The total is ${n}. How many are in C?`,`Biểu đồ: A ${a}%, B ${b}%, C chưa biết. Tổng ${n} người. Nhóm C có bao nhiêu?`);expr=form?sub(Math.max(c,a),Math.min(c,a)):mul(n/100,sub(100,add(a,b)));}
  explanation=f(`All shares add to 100%. A=${a}%, B=${b}%, C=${c}%.`,`Tổng các phần là 100%. A=${a}%, B=${b}%, C=${c}%.`);
 }else{
  const turns=int(r,4,level===0?20:100),hits=int(r,1,turns-1),misses=turns-hits;
  if(suffix==='frequency4'){
   if(level===0){const seq=Array(hits).fill('A').concat(Array(misses).fill('B'));for(let i=seq.length-1;i>0;i--){const j=int(r,0,i);[seq[i],seq[j]]=[seq[j],seq[i]];}text=f(`Results: ${seq.join(' ')}. How many times did ${form?'B':'A'} appear?`,`Kết quả: ${seq.join(' ')}. ${form?'B':'A'} xuất hiện mấy lần?`);expr=form?misses:hits;}
   else if(level===1){text=f(`In ${turns} trials, A appears ${hits} times; the rest are B. Find ${form?'the difference in counts':'the count of B'}.`,`Trong ${turns} lượt, A xuất hiện ${hits} lần, còn lại B. Tìm ${form?'chênh lệch số lần':'số lần B xuất hiện'}.`);expr=form?sub(Math.max(hits,misses),Math.min(hits,misses)):sub(turns,hits);}
   else{const extra=int(r,2,20);text=form?f(`A appeared ${hits} times in the first round and ${extra} more times in the next round. Its total count?`,`A xuất hiện ${hits} lần đợt đầu, thêm ${extra} lần đợt sau. Tổng số lần A?`):f(`A appeared ${hits} times out of ${turns}. Then ${extra} more trials all resulted in B. How many B results altogether?`,`A xuất hiện ${hits} lần trong ${turns} lượt. Thử thêm ${extra} lượt đều ra B. Tổng số lần B?`);expr=form?add(hits,extra):add(sub(turns,hits),extra);}
   explanation=f(`Count occurrences and use the total number of trials.`,`Đếm số lần xuất hiện và dựa vào tổng số lượt thử.`);
  }else{
   if(level===0){text=f(`In ${turns} trials, A appears ${hits} times. Write the fraction of ${form?'B':'A'} outcomes with denominator ${turns}. Find the numerator.`,`Trong ${turns} lượt, A xuất hiện ${hits} lần, còn lại B. Viết tỉ số số lần ${form?'B':'A'} trên tổng lượt với mẫu ${turns}. Tìm tử số.`);expr=form?sub(turns,hits):hits;}
   else if(level===1){const n=int(r,1,9)*10,textHits=n; text=f(`Out of 100 trials, A occurs ${textHits} times, the rest B. Percentage of ${form?'B':'A'}?`,`Trong 100 lượt, A xuất hiện ${textHits} lần, còn lại B. Tỉ lệ phần trăm số lần ${form?'B':'A'}?`);expr=form?sub(100,n):n; // use 20/25/50/100 trials to increase distinct meaningful data
    const t=pick(r,[20,25,50,100]),h=int(r,1,t-1);text=f(`Out of ${t} trials, A occurs ${h} times, the rest B. Percentage of ${form?'B':'A'}?`,`Trong ${t} lượt, A xuất hiện ${h} lần, còn lại B. Tỉ lệ phần trăm số lần ${form?'B':'A'}?`);expr=mul(form?sub(t,h):h,100/t);}
   else{const t=pick(r,[10,20,25,50]),h=int(r,1,t-1),s=t*2,j=int(r,1,s-1);const x=h*100/t,y=j*100/s;if(!Number.isInteger(x)||!Number.isInteger(y))return percent(suffix,opts).generate(level,form,r,en);text=f(`Trial A: ${h} successes in ${t}. Trial B: ${j} in ${s}. What is the ${form?'larger percentage':'difference in percentage points'}?`,`Đợt A: thành công ${h}/${t} lượt. Đợt B: ${j}/${s} lượt. ${form?'Tỉ lệ phần trăm lớn hơn':'Chênh lệch điểm phần trăm'} là bao nhiêu?`);expr=form?Math.max(x,y):sub(Math.max(x,y),Math.min(x,y));}
   explanation=f(`Compare the number of occurrences with the total trials, not just the raw counts.`,`So sánh số lần xuất hiện với tổng lượt thử, không chỉ so số lần.`);
  }
 }
 return num(text,expr,task,level,r,en,opts,{scale,max:999999,errors:[count,total,p,q],explanation});
});}
function segmentVisual(names,measurements,en,positions){
 const xs=positions??(names.length===4?[48,260,366,472]:[48,260,472]);
 const primitives=[line(xs[0],68,xs.at(-1),68,palette.blue,3)];
 names.forEach((name,i)=>primitives.push(circle(xs[i],68,3,palette.ink),label(xs[i],91,name,17)));
 measurements.forEach(([from,to,value],i)=>{
  const y=i===0?36:118;
  primitives.push(line(xs[from],y,xs[to],y,palette.muted),line(xs[from],y-4,xs[from],y+4,palette.muted),line(xs[to],y-4,xs[to],y+4,palette.muted),label((xs[from]+xs[to])/2,i===0?24:140,value,16));
 });
 primitives.push(label(260,172,en?'Diagram not to scale':'Hình minh họa không theo tỉ lệ',12));
 return {...diagram(primitives,520,190),usage:'practice'};
}
function midpointCircle(suffix,opts){return handler((level,form,r,en)=>{const f=bi(en),a=int(r,1,level===0?20:50),b=int(r,1,20),task=`${suffix}-${level}-${form}`;let text,expr,explanation,visual;
 if(suffix==='midpoint3'){
  if(level===0){
   const target=form?'MB':'AM';
   text=f(`M is the midpoint of segment AB. AB is ${2*a} cm long. How long is ${target}, in centimetres?`,`M là trung điểm của đoạn thẳng AB. Đoạn thẳng AB dài ${2*a} cm. Hỏi đoạn thẳng ${target} dài bao nhiêu xăng-ti-mét?`);expr=div(2*a,2);
   explanation=f(`Because M is the midpoint of AB, AM and MB have equal lengths. ${target} = ${2*a} ÷ 2 = ${a} cm.`,`Vì M là trung điểm của AB nên AM và MB dài bằng nhau. Độ dài ${target} là: ${2*a} : 2 = ${a} cm.`);
   visual=segmentVisual(['A','M','B'],[[0,2,`${2*a} cm`]],en);
  }else if(level===1){
   const whole=form?'CD':'AB',half=form?'CM':'MB';
   text=f(`M is the midpoint of segment ${whole}. ${half} is ${a} cm long. How long is ${whole}, in centimetres?`,`M là trung điểm của đoạn thẳng ${whole}. Đoạn thẳng ${half} dài ${a} cm. Hỏi đoạn thẳng ${whole} dài bao nhiêu xăng-ti-mét?`);expr=mul(a,2);
   explanation=f(`The midpoint divides ${whole} into two equal parts. ${whole} = ${a} × 2 = ${2*a} cm.`,`Trung điểm M chia đoạn thẳng ${whole} thành hai phần bằng nhau. Độ dài ${whole} là: ${a} × 2 = ${2*a} cm.`);
   visual=segmentVisual(form?['C','M','D']:['A','M','B'],[[form?0:1,form?1:2,`${a} cm`]],en);
  }else if(form){
   text=f(`M lies between A and B. AB is ${2*a+b} cm long and AM is ${a+b} cm long. How long is MB, in centimetres?`,`Điểm M nằm giữa hai điểm A và B. Đoạn thẳng AB dài ${2*a+b} cm, đoạn thẳng AM dài ${a+b} cm. Hỏi đoạn thẳng MB dài bao nhiêu xăng-ti-mét?`);expr=sub(2*a+b,a+b);
   explanation=f(`Because M lies between A and B, AM + MB = AB. Thus MB = ${2*a+b} - ${a+b} = ${a} cm.`,`Vì M nằm giữa A và B nên AM + MB = AB. Do đó MB = AB - AM = ${2*a+b} - ${a+b} = ${a} cm.`);
   visual=segmentVisual(['A','M','B'],[[0,1,`${a+b} cm`],[0,2,`${2*a+b} cm`]],en,[48,Math.min(412,48+424*(a+b)/(2*a+b)),472]);
  }else{
   text=f(`M is the midpoint of AB. N lies between M and B. MB is ${a+b} cm long and MN is ${b} cm long. How long is NB, in centimetres?`,`M là trung điểm của đoạn thẳng AB. Điểm N nằm giữa M và B. Đoạn thẳng MB dài ${a+b} cm, đoạn thẳng MN dài ${b} cm. Hỏi đoạn thẳng NB dài bao nhiêu xăng-ti-mét?`);expr=sub(a+b,b);
   explanation=f(`Because N lies between M and B, MN + NB = MB. Thus NB = ${a+b} - ${b} = ${a} cm.`,`Vì N nằm giữa M và B nên MN + NB = MB. Do đó NB = MB - MN = ${a+b} - ${b} = ${a} cm.`);
   visual=segmentVisual(['A','M','N','B'],[[1,2,`${b} cm`],[1,3,`${a+b} cm`]],en,[48,260,Math.max(310,Math.min(422,260+212*b/(a+b))),472]);
  }
 }else if(suffix==='circle3'){
  if(level===0){text=f(`A circle has ${form?'radius':'diameter'} ${form?a:2*a} cm. What is its ${form?'diameter':'radius'} in centimetres?`,`Một đường tròn có ${form?'bán kính':'đường kính'} dài ${form?a:2*a} cm. Hỏi ${form?'đường kính':'bán kính'} của đường tròn dài bao nhiêu xăng-ti-mét?`);expr=form?mul(a,2):div(2*a,2);}
  else if(level===1){text=f(`A circle has centre O. A and B are on the circle, and segment AB passes through O. ${form?'OA':'AB'} is ${form?a:2*a} cm long. How long is ${form?'AB':'OB'}, in centimetres?`,`Đường tròn có tâm O. Hai điểm A và B nằm trên đường tròn, đoạn thẳng AB đi qua O. Biết ${form?'OA':'AB'} dài ${form?a:2*a} cm, hỏi ${form?'AB':'OB'} dài bao nhiêu xăng-ti-mét?`);expr=form?mul(a,2):div(2*a,2);}
  else{text=form?f(`Circle A has radius ${a} cm. Circle B has radius ${a+b} cm. How many centimetres longer is B's diameter than A's?`,`Đường tròn A có bán kính ${a} cm. Đường tròn B có bán kính ${a+b} cm. Hỏi đường kính của đường tròn B dài hơn đường kính của đường tròn A bao nhiêu xăng-ti-mét?`):f(`Circle A has diameter ${2*a} cm. Circle B has diameter ${2*(a+b)} cm. How many centimetres longer is B's radius than A's?`,`Đường tròn A có đường kính ${2*a} cm. Đường tròn B có đường kính ${2*(a+b)} cm. Hỏi bán kính của đường tròn B dài hơn bán kính của đường tròn A bao nhiêu xăng-ti-mét?`);expr=form?sub(mul(2,add(a,b)),mul(2,a)):sub(div(2*(a+b),2),div(2*a,2));}
  explanation=level<2?f(form?`The diameter is twice the radius: ${a} × 2 = ${2*a} cm.`:`The radius is half the diameter: ${2*a} ÷ 2 = ${a} cm.`,form?`Đường kính dài gấp hai lần bán kính: ${a} × 2 = ${2*a} cm.`:`Bán kính dài bằng một nửa đường kính: ${2*a} : 2 = ${a} cm.`)
   :f(form?`The diameters are ${2*a} cm and ${2*(a+b)} cm. Their difference is ${2*(a+b)} - ${2*a} = ${2*b} cm.`:`The radii are ${a} cm and ${a+b} cm. Their difference is ${a+b} - ${a} = ${b} cm.`,form?`Đường kính của hai đường tròn lần lượt là ${2*a} cm và ${2*(a+b)} cm. Hiệu là: ${2*(a+b)} - ${2*a} = ${2*b} cm.`:`Bán kính của hai đường tròn lần lượt là ${a} cm và ${a+b} cm. Hiệu là: ${a+b} - ${a} = ${b} cm.`);
 }else if(suffix==='polygon2'){
  const lengths=Array.from({length:level===0?3:level===1?4:5},()=>int(r,1,9));const total=lengths.reduce((x,y)=>x+y),points='ABCDEF'.slice(0,lengths.length+1).split('').join('–');
  if(level===0){text=f(`Broken line ${points}: segment lengths ${lengths.join(', ')} cm. Total length in cm?`,`Đường gấp khúc ${points} gồm các đoạn dài ${lengths.join(', ')} cm. Tính tổng độ dài (cm).`);expr=add(...lengths);if(form){text=f(`Walk along ${points} with steps of ${lengths.join(', ')} cm. How far in total?`,`Đi theo đường ${points} với các đoạn ${lengths.join(', ')} cm. Tổng quãng đường (cm)?`);}}
  else if(level===1){text=f(`Broken line ${points} has segments ${lengths.join(', ')} cm. What is the length of its ${form?'first two':'last two'} segments together?`,`Đường gấp khúc ${points} gồm các đoạn ${lengths.join(', ')} cm. Tổng độ dài ${form?'hai đoạn đầu':'hai đoạn cuối'} là bao nhiêu cm?`);expr=add(...(form?lengths.slice(0,2):lengths.slice(-2)));}
  else{const i=form?0:lengths.length-1;text=f(`Broken line ${points}, total ${total} cm. Segment lengths: ${lengths.map((v,j)=>i===j?'?':v).join(', ')} cm. Missing length?`,`Đường gấp khúc ${points} dài ${total} cm. Các đoạn: ${lengths.map((v,j)=>i===j?'?':v).join(', ')} cm. Tìm độ dài thiếu.`);expr=sub(total,add(...lengths.filter((_,j)=>j!==i)));}
  explanation=f(`The length of a broken line is the sum of its segment lengths.`,`Độ dài đường gấp khúc bằng tổng độ dài các đoạn.`);
 }
 return {...num(text,expr,task,level,r,en,opts,{max:1000,errors:[a,b,a+b],explanation}),...(visual?{visual}:{})};
});}
export function priorityConceptFamily(grade,suffix,opts){
 if(['unitfrac3','frac4','fracdivision4','fracdecimal5','mixed5'].includes(suffix))return fraction(suffix,opts);
 if(suffix==='decimalcompare5')return decimalCompare();
 if(suffix==='roman3')return roman(opts);
 if(['percentintro5','pie5','frequency4','frequency5'].includes(suffix))return percent(suffix,opts);
 if(['midpoint3','circle3','polygon2'].includes(suffix))return midpointCircle(suffix,opts);
 return null;
}
