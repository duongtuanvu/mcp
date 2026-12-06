// Exact integer tasks. Each handler is explicitly registered to a curriculum topic.
// Unknown topics remain blocked; no fallback to unrelated arithmetic.
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const pick=(r,a)=>a[int(r,0,a.length-1)];
const add=(...a)=>['+',...a],sub=(a,b)=>['-',a,b],mul=(...a)=>['×',...a],div=(a,b)=>['÷',a,b];
const evaluate=e=>typeof e==='number'?e:(({'+':a=>a.reduce((x,y)=>x+y,0),'-':a=>a[0]-a[1],'×':a=>a.reduce((x,y)=>x*y,1),'÷':a=>a[0]/a[1]})[e[0]])(e.slice(1).map(evaluate));
const format=e=>typeof e==='number'?String(e):`(${e.slice(1).map(format).join(` ${e[0]} `)})`;
const labels=(en)=> (a,b)=>en?a:b;
function make(text,expr,task,r,en,opts,errors=[],max=999999999){
 const answer=evaluate(expr);
 if(!Number.isSafeInteger(answer)||answer<0||answer>max)throw Error(`BANK_APPLIED_RANGE: ${text}`);
 const f=labels(en);
 return {text,answer,wrong:opts(answer,max,errors,r),explanation:f(`Calculate ${format(expr)} = ${answer}.`,`Ta tính ${format(expr)} = ${answer}.`),audit:{kind:'applied',expr,task,magnitude:Math.max(answer,...JSON.stringify(expr).match(/\d+/g).map(Number))}};
}
// Direct and mixed-unit conversions, then comparison/difference after converting.
const conversions={
 length2:[['dm','cm',10],['m','dm',10],['m','cm',100]],
 mm3:[['cm','mm',10]],gram3:[['kg','g',1000]],ml3:[['l','mL',1000]],
 mass4:[['yến','kg',10,'ten-kilogram unit'],['tạ','yến',10,'quintal','ten-kilogram unit'],['tấn','tạ',10,'tonne','quintal'],['tấn','kg',1000,'tonne']],
 areaunit4:[['cm²','mm²',100],['dm²','cm²',100],['m²','dm²',100]],
 areaunit5:[['cm²','mm²',100],['dm²','cm²',100],['m²','dm²',100],['ha','m²',10000],['km²','ha',100]],
 volumeunit5:[['dm³','cm³',1000]],m3unit5:[['m³','dm³',1000],['dm³','cm³',1000]],
 timeunit5:[['giờ','phút',60,'h','min'],['phút','giây',60,'min','s'],['ngày','giờ',24,'days','h'],['tuần','ngày',7,'weeks','days']],
};
function conversion(suffix,grade,opts){return {forms:4,flexForms:true,generate(level,form,r,en,effortTarget){
 const contextual=form>=2;form%=2;
 const f=labels(en),[large,small,k,englishLarge=large,englishSmall=small]=pick(r,conversions[suffix]);
 const displayUnit=unit=>unit==='l'?'lít':unit==='mL'?'ml':unit;
 const u=f(englishLarge,displayUnit(large)),v=f(englishSmall,displayUnit(small));
 const bound=grade===2?1000:effortTarget==='paper'?999999999:grade===3?10000:100000;
 const n=int(r,1,Math.min(Math.floor((bound-1)/k),[18,35,75][level]));
 const extra=int(r,1,k-1),q=n*k;
 // Name what is measured, so children do not have to infer a missing object or unit.
 const context=suffix==='ml3'?['Bình','chứa','nước','chứa nhiều hơn']
  :suffix==='gram3'||suffix==='mass4'?['Kiện hàng','nặng','','nặng hơn']
  :/areaunit/.test(suffix)?['Mảnh đất','có diện tích','','có diện tích lớn hơn']
  :/volumeunit|m3unit/.test(suffix)?['Khối hộp','có thể tích','','có thể tích lớn hơn']
  :suffix==='timeunit5'?['Hoạt động','kéo dài','','kéo dài hơn']
  :['Sợi dây','dài','','dài hơn'];
 const [object,verb,material,compare]=context,tail=material?' '+material:'',lower=object.toLocaleLowerCase('vi');
 const down=f(`Convert ${n} ${u} to ${v}: ${n} × ${k} = ${q} ${v}.`,`Đổi ${n} ${u} ra ${v}: ${n} × ${k} = ${q} ${v}.`);
 let text,expr,task,explanation;
 if(level===0&&form===0){task='convert-down';expr=mul(n,k);text=f(`Convert ${n} ${u} to ${v}.`,`${n} ${u} bằng bao nhiêu ${v}?`);explanation=down;}
 else if(level===0){task='convert-up';expr=div(q,k);text=f(`Convert ${q} ${v} to ${u}.`,`${q} ${v} bằng bao nhiêu ${u}?`);explanation=f(`Since 1 ${u} = ${k} ${v}, divide ${q} by ${k}: ${q} ÷ ${k} = ${n} ${u}.`,`Vì 1 ${u} = ${k} ${v}, ta lấy ${q} chia cho ${k}: ${q} : ${k} = ${n} ${u}.`);}
 else if(level===1&&form===0){task='mixed-down';expr=add(mul(n,k),extra);text=f(`Express ${n} ${u} ${extra} ${v} in ${v}.`,`${n} ${u} ${extra} ${v} bằng bao nhiêu ${v}?`);explanation=down+f(` Then add: ${q} + ${extra} = ${q+extra} ${v}.`,` Cộng thêm ${extra} ${v}: ${q} + ${extra} = ${q+extra} ${v}.`);}
 else if(level===1){task='mixed-remainder';expr=sub(q+extra,mul(n,k));text=f(`Fill the blank: ${q+extra} ${v} = ${n} ${u} ... ${v}.`,`Điền số thích hợp vào chỗ trống: ${q+extra} ${v} = ${n} ${u} ... ${v}.`);explanation=down+f(` The remaining amount is ${q+extra} - ${q} = ${extra} ${v}.`,` Phần còn lại là ${q+extra} - ${q} = ${extra} ${v}.`);}
 else if(form===0){task='compare-gap';expr=sub(q+extra,mul(n,k));text=f(`Measurement A is ${q+extra} ${v}. Measurement B is ${n} ${u}. By how many ${v} is A greater than B?`,`${object} A ${verb} ${q+extra} ${v}${tail}. ${object} B ${verb} ${n} ${u}${tail}. Hỏi ${lower} A ${compare} ${lower} B bao nhiêu ${v}${tail}?`);explanation=down+f(` Subtract the two measurements in the same unit: ${q+extra} - ${q} = ${extra} ${v}.`,` Hai số đo đã cùng đơn vị. Lấy số đo lớn trừ số đo nhỏ: ${q+extra} - ${q} = ${extra} ${v}.`);}
 else{task='mixed-total';expr=add(mul(n,k),extra);text=f(`The two measurements are ${n} ${u} and ${extra} ${v}. What is their sum in ${v}?`,`${object} A ${verb} ${n} ${u}${tail}. ${object} B ${verb} ${extra} ${v}${tail}. Hỏi tổng ${suffix==='ml3'?'lượng nước trong hai bình':suffix==='gram3'||suffix==='mass4'?'khối lượng hai kiện hàng':/areaunit/.test(suffix)?'diện tích hai mảnh đất':/volumeunit|m3unit/.test(suffix)?'thể tích hai khối hộp':suffix==='timeunit5'?'thời gian của hai hoạt động':'độ dài hai sợi dây'} là bao nhiêu ${v}?`);explanation=down+f(` Add the measurements in the same unit: ${q} + ${extra} = ${q+extra} ${v}.`,` Cộng hai số đo cùng đơn vị: ${q} + ${extra} = ${q+extra} ${v}.`);}
 if(contextual&&level===0){
  text=form?f(`A measurement is ${q} ${v}. How many ${u} is that?`,`${object} ${verb} ${q} ${v}${tail}. Số đo này bằng bao nhiêu ${u}?`):f(`A measurement is ${n} ${u}. How many ${v} is that?`,`${object} ${verb} ${n} ${u}${tail}. Số đo này bằng bao nhiêu ${v}?`);
  task+='-context';
 }
 return {...make(text,expr,task,r,en,opts,[n,extra,Math.floor(q/10),q],bound),explanation};
}};}
function geometry(suffix,opts){return {forms:2,flexForms:true,generate(level,form,r,en,effortTarget){
 const f=labels(en),a=int(r,2,effortTarget==='paper'?(/cube5$/.test(suffix)?[25,35,50]:[9,20,40])[level]:9),b=int(r,2,effortTarget==='paper'?[9,15,25][level]:9),h=int(r,2,effortTarget==='paper'?[9,15,25][level]:9);
 let text,expr,task,errors=[];
 const rect=f('rectangle','hình chữ nhật'),square=f('square','hình vuông');
 const dims=f(`length ${a} cm and width ${b} cm`,`chiều dài ${a} cm và chiều rộng ${b} cm`);
 if(suffix==='perimeter3'){
  const p=2*(a+b),sq=4*a;
  if(level===0&&form===0){task='triangle-perimeter';expr=add(a,b,a+b-1);text=f(`A triangle has sides ${a}, ${b}, ${a+b-1} cm. Perimeter in cm?`,`Một hình tam giác có ba cạnh dài ${a} cm, ${b} cm và ${a+b-1} cm. Hỏi chu vi hình tam giác là bao nhiêu xăng-ti-mét?`);}
  else if(level===0){task='four-side-perimeter';expr=add(a,b,h,a+b+h-1);text=f(`A quadrilateral has sides ${a}, ${b}, ${h}, ${a+b+h-1} cm. Perimeter in cm?`,`Một hình tứ giác có bốn cạnh dài ${a} cm, ${b} cm, ${h} cm và ${a+b+h-1} cm. Hỏi chu vi hình tứ giác là bao nhiêu xăng-ti-mét?`);}
  else if(level===1&&form===0){task='rectangle-perimeter';expr=mul(2,add(a,b));text=f(`A ${rect} has ${dims}. Perimeter in cm?`,`${rect} có ${dims}. Hỏi chu vi hình chữ nhật là bao nhiêu xăng-ti-mét?`);}
  else if(level===1){task='square-perimeter';expr=mul(4,a);text=f(`A ${square} has side ${a} cm. Perimeter in cm?`,`${square} có cạnh dài ${a} cm. Hỏi chu vi hình vuông là bao nhiêu xăng-ti-mét?`);}
  else if(form===0){task='missing-rectangle-side';expr=sub(div(p,2),a);text=f(`A rectangle has perimeter ${p} cm and one side ${a} cm. Find the adjacent side in cm.`,`Hình chữ nhật có chu vi ${p} cm, một cạnh ${a} cm. Cạnh kề dài bao nhiêu cm?`);}
  else{task='missing-triangle-side';expr=sub(sub(a+b+h,a),b); // guarantee triangle inequality below
   const c=a+b-1;expr=sub(sub(a+b+c,a),b);text=f(`A triangle has perimeter ${a+b+c} cm, two sides ${a} and ${b} cm. Third side?`,`Một hình tam giác có chu vi ${a+b+c} cm. Hai cạnh của hình dài ${a} cm và ${b} cm. Hỏi cạnh thứ ba dài bao nhiêu xăng-ti-mét?`);}
 } else if(suffix==='area3'){
  if(level===0&&form===0){task='rectangle-area';expr=mul(a,b);text=f(`A rectangle has ${dims}. Area in cm²?`,`Hình chữ nhật có ${dims}. Hỏi diện tích của hình là bao nhiêu xăng-ti-mét vuông?`);}
  else if(level===0){task='square-area';expr=mul(a,a);text=f(`A square has side ${a} cm. Area in cm²?`,`Hình vuông có cạnh ${a} cm. Hỏi diện tích của hình là bao nhiêu xăng-ti-mét vuông?`);}
  else if(level===1&&form===0){task='area-grid';expr=mul(a,b);text=f(`A rectangle covers ${a} rows of ${b} unit squares, each 1 cm². Area?`,`Một hình chữ nhật được chia thành ${a} hàng ô vuông, mỗi hàng có ${b} ô. Mỗi ô vuông có diện tích 1 cm². Hỏi hình chữ nhật có diện tích bao nhiêu xăng-ti-mét vuông?`);}
  else if(level===1){task='area-conversion';expr=mul(a*10,b);text=f(`A rectangle is ${a} dm long and ${b} cm wide. Area in cm²?`,`Hình chữ nhật dài ${a} dm, rộng ${b} cm. Hỏi diện tích của hình là bao nhiêu xăng-ti-mét vuông?`);}
  else if(form===0){task='area-missing-side';expr=div(a*b,a);text=f(`A rectangle has area ${a*b} cm² and one side ${a} cm. Adjacent side in cm?`,`Hình chữ nhật có diện tích ${a*b} cm² và một cạnh ${a} cm. Cạnh kề dài bao nhiêu cm?`);}
  else{task='area-remaining';expr=sub(mul(a,b),a);text=f(`From a ${a} by ${b} cm rectangle, cut a strip ${a} by 1 cm. Remaining area in cm²?`,`Cắt một dải ${a} cm × 1 cm khỏi hình chữ nhật ${a} cm × ${b} cm. Diện tích còn lại bao nhiêu cm²?`);}
 } else if(suffix==='triangle5'||suffix==='trapezoid5'){
  const trap=suffix==='trapezoid5',base=2*a,other=2*b,total=trap?base+other:base,area=total*h/2;
  const shape=f(trap?'trapezoid':'triangle',trap?'hình thang':'tam giác');
  const d=f(trap?`bases ${base}, ${other} cm`:`base ${base} cm`,trap?`hai đáy ${base}, ${other} cm`:`đáy ${base} cm`);
  if(level===0){task=form===0?'shape-area':'shape-area-context';expr=div(mul(total,h),2);text=form===0?f(`A ${shape} has ${d} and height ${h} cm. Area in cm²?`,`${shape} có ${d}, chiều cao ${h} cm. Hỏi diện tích của hình là bao nhiêu xăng-ti-mét vuông?`):f(`A ${shape}-shaped paper has ${d} and height ${h} cm. How many cm² of paper?`,`Tấm bìa hình ${shape.replace('hình ','')} có ${d}, chiều cao ${h} cm. Diện tích tấm bìa bao nhiêu cm²?`);}
  else if(level===1&&form===0){task='missing-height';expr=div(mul(2,area),total);text=f(`A ${shape} has ${d} and area ${area} cm². Height in cm?`,`${shape} có ${d}, diện tích ${area} cm². Chiều cao bao nhiêu cm?`);}
  else if(level===1){task='missing-base';expr=trap?sub(div(mul(2,area),h),other):div(mul(2,area),h);text=f(`A ${shape} has height ${h} cm, area ${area} cm²${trap?` and one base ${other} cm`:''}. Find ${trap?'the other base':'its base'} in cm.`,`${shape} có chiều cao ${h} cm, diện tích ${area} cm²${trap?`, một đáy ${other} cm`:''}. Tìm ${trap?'đáy kia':'đáy'} (cm).`);}
  else if(form===0){task='area-two-shapes';expr=mul(2,div(mul(total,h),2));text=f(`Two identical ${shape}s each have ${d}, height ${h} cm. Combined area in cm²?`,`Hai ${shape} bằng nhau, mỗi hình có ${d}, chiều cao ${h} cm. Tổng diện tích bao nhiêu cm²?`);}
  else{task='area-height-change';expr=sub(div(mul(total,h+2),2),div(mul(total,h),2));text=f(`A ${shape} keeps ${d}. Height rises from ${h} to ${h+2} cm. By how many cm² does the area increase?`,`${shape} giữ nguyên ${d}. Chiều cao tăng từ ${h} lên ${h+2} cm. Diện tích tăng bao nhiêu cm²?`);}
 }else if(suffix==='volumebox5'||suffix==='volumecube5'){
  const cube=suffix==='volumecube5',vol=cube?a**3:a*b*h,shape=f(cube?'cube':'rectangular box',cube?'hình lập phương':'hình hộp chữ nhật');
  const d=f(cube?`side ${a} cm`:`dimensions ${a}, ${b}, ${h} cm`,cube?`cạnh ${a} cm`:`ba kích thước ${a}, ${b}, ${h} cm`);
  const v=cube?mul(a,a,a):mul(a,b,h);
  if(level===0){task=form===0?'volume-direct':'volume-unit-cubes';expr=v;text=form===0?f(`A ${shape} has ${d}. Volume in cm³?`,`${shape} có ${d}. Thể tích bao nhiêu cm³?`):f(`A solid ${shape} with ${d} is made from 1 cm³ cubes. How many unit cubes?`,`${shape} đặc có ${d}, ghép từ các khối 1 cm³. Có bao nhiêu khối đơn vị?`);}
  else if(level===1&&form===0){task='volume-difference';expr=cube?sub(mul(a+1,a+1,a+1),v):sub(mul(a,b,h+1),v);text=f(`A ${shape} has ${d}. ${cube?'All edges':'Only the height'} increase by 1 cm. Volume increase in cm³?`,`${shape} có ${d}. ${cube?'Mỗi cạnh':'Chỉ chiều cao'} tăng 1 cm. Thể tích tăng bao nhiêu cm³?`);}
  else if(level===1){task='volume-layers';expr=cube?mul(a,a,a):mul(a,b,h);text=f(`Stack ${cube?a:h} layers of ${a} by ${cube?a:b} unit cubes. Total volume in cm³ if each cube is 1 cm³?`,`Xếp ${cube?a:h} lớp, mỗi lớp ${a} hàng, mỗi hàng ${cube?a:b} khối 1 cm³. Thể tích toàn khối bao nhiêu cm³?`);}
  else if(form===0){task='volume-combined';expr=mul(2,v);text=f(`Two separate ${cube?'cubes':'rectangular boxes'} each have ${d}. Combined volume in cm³?`,`Hai ${shape} rời nhau, mỗi hình có ${d}. Tổng thể tích bao nhiêu cm³?`);}
  else{task=cube?'volume-cut':'missing-height';expr=cube?sub(v,mul(a,a)):div(vol,mul(a,b));text=cube?f(`Cut a 1 cm thick layer from a cube with side ${a} cm. Remaining volume in cm³?`,`Cắt một lớp dày 1 cm khỏi hình lập phương cạnh ${a} cm. Thể tích còn lại bao nhiêu cm³?`):f(`A box has volume ${vol} cm³, base ${a} by ${b} cm. Height in cm?`,`Hình hộp có thể tích ${vol} cm³, đáy ${a} cm × ${b} cm. Chiều cao bao nhiêu cm?`);}
 }else if(suffix==='surfacebox5'||suffix==='surfacecube5'){
  const cube=suffix==='surfacecube5',side=mul(a,a),all=cube?mul(6,side):mul(2,add(mul(a,b),mul(a,h),mul(b,h))),around=cube?mul(4,side):mul(2,add(mul(a,h),mul(b,h)));
  const shape=f(cube?'cube':'rectangular box',cube?'hình lập phương':'hình hộp chữ nhật'),d=f(cube?`side ${a} cm`:`base ${a} by ${b} cm and height ${h} cm`,cube?`cạnh ${a} cm`:`đáy ${a} cm × ${b} cm, cao ${h} cm`);
  if(level===0){task=form===0?'surface-total':'surface-lateral';expr=form===0?all:around;text=f(`A ${shape} has ${d}. ${form===0?'Total surface':'Lateral surface (four side faces)'} area in cm²?`,`${shape} có ${d}. Diện tích ${form===0?'toàn phần':'xung quanh (bốn mặt bên)'} bao nhiêu cm²?`);}
  else if(level===1){task=form===0?'surface-one-face':'surface-two-opposite';const base=cube?side:mul(a,b);expr=form===0?base:mul(2,base);text=f(`A ${shape} has ${d}. Area of ${form===0?'one base':'both opposite bases'} in cm²?`,`${shape} có ${d}. Diện tích ${form===0?'một mặt đáy':'hai mặt đáy đối diện'} bao nhiêu cm²?`);}
  else if(form===0){task='surface-open-top';expr=sub(all,cube?side:mul(a,b));text=f(`Paint the outside of a ${shape} with ${d}, except its top face. Painted area in cm²?`,`Sơn mặt ngoài của ${shape} có ${d}, trừ mặt trên. Diện tích sơn bao nhiêu cm²?`);}
  else{task='surface-no-bases';expr=around;text=f(`Cover a ${shape} with ${d} in paper, excluding top and bottom. Paper area in cm²?`,`Dán giấy lên ${shape} có ${d}, bỏ mặt trên và mặt đáy. Diện tích giấy bao nhiêu cm²?`);}
 }
 if(/cube5$/.test(suffix)){const unit=pick(r,['cm','dm','m']);text=text.replace(/cm/g,unit);}
  return make(text,expr,task,r,en,opts,[a,b,h,a*b,a+b,...errors]);
}};}
const geo=new Set(['perimeter3','area3','triangle5','trapezoid5','surfacebox5','surfacecube5','volumebox5','volumecube5']);
export function appliedMathFamily(grade,suffix,opts){
 if(Object.hasOwn(conversions,suffix))return conversion(suffix,grade,opts);
 if(geo.has(suffix))return geometry(suffix,opts);
 if(wordTopics.has(suffix))return wordProblem(suffix,opts);
 return null;
}
// Word problems: quantities are chosen from exact integer solutions, not arbitrary filler.
const wordTopics=new Set(['sumdiff4','average4','unitrate4','fracof4','percentof5','percentratio5','sumratio5','diffratio5','mapscale5','speed5','distance5']);
function wordProblem(suffix,opts){return {forms:2,flexForms:true,generate(level,form,r,en,effortTarget){
 const f=labels(en),mental=effortTarget!=='paper',n=int(r,2,mental?8:[12,30,80][level]),m=int(r,2,mental?8:[10,25,60][level]),k=int(r,2,mental?9:[5,9,12][level]);
 let text,expr,task,errors=[];
 if(suffix==='sumdiff4'||suffix==='sumratio5'||suffix==='diffratio5'){
  const ratio=suffix!=='sumdiff4',diff=suffix==='diffratio5';
  const b=ratio?m*k:m,a=ratio?n*k+b:b+n,sum=a+b,gap=a-b;
  const parts=ratio?`${n+m}:${m}`:null;
  const data=ratio?f(`${diff?'difference':'sum'} ${diff?gap:sum} and ratio (larger to smaller) ${parts}`,`${diff?'hiệu':'tổng'} ${diff?gap:sum}, tỉ số số lớn : số bé là ${parts}`):f(`sum ${sum} and difference ${gap}`,`tổng ${sum}, hiệu ${gap}`);
  const calc=ratio?mul(div(diff?gap:sum,diff?n:n+2*m),form===0?n+m:m):div(form===0?add(sum,gap):sub(sum,gap),2);
  const which=f(form===0?'larger':'smaller',form===0?'lớn':'bé');
  if(level===0){task=`direct-${form}`;expr=calc;text=f(`Two numbers have ${data}. Find the ${which} number.`,`Hai số có ${data}. Tìm số ${which}.`);}
  else if(level===1){task=`context-${form}`;expr=calc;text=f(`Two boxes of books have ${data} for their book counts. How many books are in the ${form===0?'fuller':'less full'} box?`,`Số sách ở hai thùng có ${data}. Thùng ${form===0?'nhiều':'ít'} sách hơn có bao nhiêu quyển?`);}
  else{task=`derived-${form}`;
   if(ratio){const base=diff?gap:sum;expr=mul(div(sub(base+2*k,2*k),diff?n:n+2*m),form===0?n+m:m);text=f(`The ${diff?'difference':'sum'} of two numbers is ${2*k} less than ${base+2*k}. Their ratio (larger to smaller) is ${parts}. Find the ${which} number.`,`${diff?'Hiệu':'Tổng'} của hai số ít hơn ${base+2*k} đúng ${2*k} đơn vị. Tỉ số số lớn : số bé là ${parts}. Tìm số ${which}.`);}
   else{expr=div(form===0?add(sub(sum+k,k),gap):sub(sub(sum+k,k),gap),2);text=f(`Two numbers have a sum ${k} less than ${sum+k}, and difference ${gap}. Find the ${which} number.`,`Tổng hai số ít hơn ${sum+k} đúng ${k} đơn vị, hiệu là ${gap}. Tìm số ${which}.`);}
  }errors=[a,b,sum,gap,n,m];
 }else if(suffix==='average4'){
  const avg=n+m+10,delta=k,values=level===0?[avg-delta,avg+delta]:level===1?[avg-2,avg+1,avg-delta,avg+delta+1]:[avg-delta,avg+delta+1,avg-1,avg];
  const sum=values.reduce((a,b)=>a+b,0);
  if(level<2){task=`average-${level}-${form}`;expr=div(add(...values),values.length);text=form===0?f(`Find the mean of ${values.join(', ')}.`,`Tìm trung bình cộng của ${values.join(', ')}.`):f(`A team collected ${values.join(', ')} bottles on consecutive days. Average bottles per day?`,`Một đội thu được ${values.join(', ')} chai trong các ngày liên tiếp. Trung bình mỗi ngày thu được bao nhiêu chai?`);}
  else{task=`missing-value-${form}`;const visible=values.slice(0,3);expr=sub(mul(avg,4),add(...visible));text=form===0?f(`The mean of four numbers is ${avg}. Three are ${visible.join(', ')}. Find the fourth.`,`Trung bình cộng bốn số là ${avg}. Ba số là ${visible.join(', ')}. Tìm số thứ tư.`):f(`Average reading over four days is ${avg} pages per day. The first three days were ${visible.join(', ')} pages. How many pages on day four?`,`Trung bình bốn ngày đọc ${avg} trang/ngày. Ba ngày đầu đọc ${visible.join(', ')} trang. Ngày thứ tư đọc bao nhiêu trang?`);}
  errors=[sum,avg-delta,avg+delta];
 }else if(suffix==='unitrate4'){
  const rate=n*1000,quantity=m,total=rate*quantity,target=m+k;
  if(level<2){task=`unit-rate-${level}-${form}`;expr=mul(div(total,quantity),target);text=form===0?f(`${quantity} identical notebooks cost ${total} VND. What do ${target} cost?`,`${quantity} quyển vở cùng giá hết ${total} đồng. Mua ${target} quyển hết bao nhiêu đồng?`):f(`${quantity} equal packets contain ${n*quantity} seeds. How many seeds in ${target} packets?`,`${quantity} gói như nhau chứa ${n*quantity} hạt giống. ${target} gói có bao nhiêu hạt?`);if(form===1)expr=mul(div(n*quantity,quantity),target);}
  else{const rate2=rate+1000*k;task=`compare-unit-price-${form}`;expr=form===0?sub(div(rate2*target,target),div(total,quantity)):mul(sub(div(rate2*target,target),div(total,quantity)),n);text=f(`Shop A sells ${quantity} notebooks for ${total} VND, shop B sells ${target} identical notebooks for ${rate2*target} VND. How much does A save for ${form===0?1:n} notebook${form===0?'':'s'}?`,`Cửa hàng A bán ${quantity} vở giá ${total} đồng, cửa hàng B bán ${target} vở cùng loại giá ${rate2*target} đồng. Mua ${form===0?1:n} quyển ở A tiết kiệm bao nhiêu đồng so với B?`);}
  errors=[rate,total,target*rate];
 }else if(suffix==='fracof4'||suffix==='percentof5'||suffix==='percentratio5'){
  const denom=int(r,2,mental?9:[8,15,30][level]),numer=int(r,1,denom-1),p=level===0?pick(r,[10,25,50]):int(r,1,99);
  const frac=suffix==='fracof4',ratio=suffix==='percentratio5',whole=frac?denom*n:100*n,part=frac?numer*n:p*n;
  const fraction=frac?`${numer}/${denom}`:`${p}%`;
  const portion=frac?mul(div(whole,denom),numer):mul(div(whole,100),p);
  if(ratio){task=`percentage-ratio-${level}-${form}`;expr=div(part,n);text=form===0?f(`What percentage is ${part} of ${whole}? (Answer as a number, without %.)`,`${part} bằng bao nhiêu phần trăm của ${whole}? (Chọn số, không kèm dấu %.)`):f(`Of ${whole} trees, ${part} are fruit trees. What percentage are fruit trees? (Number only.)`,`Trong ${whole} cây có ${part} cây ăn quả. Tỉ lệ cây ăn quả là bao nhiêu phần trăm? (Chọn số.)`);
   if(level===2){const extra=(mental?Math.min(m,9-n):m)*100; // choose an exact percentage of the combined total
    const extraHundreds=extra/100,combined=n+extraHundreds,all=whole+extra,selected=p*combined;expr=div(selected,combined);text=form===0?f(`Two groups have ${whole} and ${extra} pupils. In total ${selected} join the club. What percentage of both groups join? (Number only.)`,`Hai nhóm có ${whole} và ${extra} học sinh. Có tổng cộng ${selected} bạn tham gia câu lạc bộ. Bao nhiêu phần trăm của cả hai nhóm tham gia? (Chọn số.)`):f(`A garden has ${whole} old plants and ${extra} newly planted ones. ${selected} of all plants have flowers. What percentage have flowers? (Number only.)`,`Vườn có ${whole} cây cũ và ${extra} cây mới. Tổng cộng ${selected} cây có hoa. Bao nhiêu phần trăm số cây có hoa? (Chọn số.)`);}
  }else if(level<2){task=`portion-${level}-${form}`;expr=portion;text=form===0?f(`Find ${fraction} of ${whole}.`,`Tìm ${fraction} của ${whole}.`):f(`A box contains ${whole} cards. ${fraction} are blue. How many blue cards?`,`Hộp có ${whole} thẻ. ${fraction} số thẻ có màu xanh. Có bao nhiêu thẻ xanh?`);}
  else{task=`remaining-${form}`;expr=sub(whole,portion);text=form===0?f(`There are ${whole} books; ${fraction} have been lent out. How many remain?`,`Có ${whole} quyển sách, đã cho mượn ${fraction} số sách. Còn bao nhiêu quyển?`):f(`A class needs to collect ${whole} bottles and has collected ${fraction} of its target. How many more are needed?`,`Lớp cần thu ${whole} chai, đã thu được ${fraction} chỉ tiêu. Còn thiếu bao nhiêu chai?`);}
  errors=[whole,part,whole-part,p,n];
 }else if(suffix==='mapscale5'){
  const scale=pick(r,[100,200,500,1000,2000,5000]),cm=n,real=cm*scale;
  if(level===0){task=`scale-direct-${form}`;expr=mul(cm,scale);text=form===0?f(`Scale 1:${scale}, map length ${cm} cm. Real length in cm?`,`Một đoạn đường dài ${cm} cm trên bản đồ tỉ lệ 1:${scale}. Hỏi đoạn đường đó dài bao nhiêu xăng-ti-mét trên thực tế?`):f(`A path is ${cm} cm on a 1:${scale} map. Actual length in cm?`,`Một đoạn đường dài ${cm} cm trên bản đồ tỉ lệ 1:${scale}. Hỏi độ dài thực tế của đoạn đường là bao nhiêu xăng-ti-mét?`);}
  else if(level===1){task=`scale-metres-${form}`;expr=div(mul(cm,scale),100);text=form===0?f(`On a 1:${scale} map, ${cm} cm represents how many metres?`,`Trên bản đồ 1:${scale}, ${cm} cm tương ứng bao nhiêu mét?`):f(`A road measures ${cm} cm on a map scaled 1:${scale}. Actual length in metres?`,`Một đoạn đường dài ${cm} cm trên bản đồ tỉ lệ 1:${scale}. Hỏi độ dài thực tế của đoạn đường là bao nhiêu mét?`);}
  else{task=form===0?'scale-inverse-length':'scale-inverse-ratio';expr=form===0?div(mul(real/100,100),scale):div(mul(real/100,100),cm);text=form===0?f(`A real road is ${real/100} m long. On a 1:${scale} map, how many cm?`,`Một đoạn đường trên thực tế dài ${real/100} m. Hỏi trên bản đồ tỉ lệ 1:${scale}, đoạn đường đó dài bao nhiêu xăng-ti-mét?`):f(`A ${real/100} m road is ${cm} cm on a map. Scale is 1: how much?`,`Một đoạn đường trên thực tế dài ${real/100} m, được vẽ dài ${cm} cm trên bản đồ. Tỉ lệ bản đồ là 1 : n. Hỏi n bằng bao nhiêu?`);}
  errors=[cm,scale,real,real/100];
 }else if(suffix==='speed5'||suffix==='distance5'){
  const speed=mental&&suffix==='distance5'?n:n*2,time=k,distance=speed*time,minutes=time*60;
  const isSpeed=suffix==='speed5';
  if(level===0){task=`motion-direct-${form}`;expr=isSpeed?div(distance,time):form===0?mul(speed,time):div(distance,speed);text=isSpeed?f(`A ${form===0?'cyclist':'vehicle'} travels ${distance} km in ${time} hours. Speed in km/h?`,`${form===0?'Người đi xe':'Xe'} đi ${distance} km trong ${time} giờ. Vận tốc bao nhiêu km/giờ?`):form===0?f(`At ${speed} km/h for ${time} hours, how far in km?`,`Đi với vận tốc ${speed} km/giờ trong ${time} giờ. Quãng đường bao nhiêu km?`):f(`Travel ${distance} km at ${speed} km/h. How many hours?`,`Đi ${distance} km với vận tốc ${speed} km/giờ. Thời gian đi bao nhiêu giờ?`);}
  else if(level===1){task=`motion-unit-${form}`;expr=isSpeed?div(distance,time):form===0?mul(speed,time):mul(div(distance,speed),60);text=isSpeed?f(`A ${form===0?'train':'bus'} travels ${distance} km in ${minutes} minutes. Speed in km/h?`,`${form===0?'Tàu':'Xe buýt'} đi ${distance} km trong ${minutes} phút. Vận tốc bao nhiêu km/giờ?`):form===0?f(`A bus travels at ${speed} km/h for ${minutes} minutes. Distance in km?`,`Xe buýt đi ${speed} km/giờ trong ${minutes} phút. Quãng đường bao nhiêu km?`):f(`At ${speed} km/h, how many minutes does ${distance} km take?`,`Đi ${distance} km với vận tốc ${speed} km/giờ mất bao nhiêu phút?`);}
  else{const faster=speed+m,secondDistance=faster*k;
   task=`motion-compare-${form}`;expr=isSpeed?sub(div(secondDistance,k),div(distance,time)):form===0?add(mul(speed,time),mul(faster,k)):sub(mul(faster,k),mul(speed,time));text=isSpeed?f(`${form===0?'Bus':'Vehicle'} A travels ${distance} km in ${time} hours. B travels ${secondDistance} km in ${k} hours. How many km/h faster is B?`,`${form===0?'Xe buýt':'Xe'} A đi ${distance} km trong ${time} giờ. B đi ${secondDistance} km trong ${k} giờ. B nhanh hơn A bao nhiêu km/giờ?`):form===0?f(`A journey has ${time} hours at ${speed} km/h, then ${k} hours at ${faster} km/h. Total distance? (km)`,`Hành trình đi ${time} giờ với ${speed} km/giờ, rồi ${k} giờ với ${faster} km/giờ. Tổng quãng đường (km)?`):f(`A goes for ${time} hours at ${speed} km/h, B for ${k} hours at ${faster} km/h. How many more km does B cover?`,`A đi ${time} giờ với ${speed} km/giờ, B đi ${k} giờ với ${faster} km/giờ. B đi xa hơn bao nhiêu km?`);}
  errors=[speed,distance,time,minutes];
 }
 const result=make(text,expr,task,r,en,opts,errors);
  if((suffix==='speed5'||suffix==='distance5')&&level===1)result.explanation=f(`Convert ${k*60} minutes to ${k} hours. ${format(expr)} = ${evaluate(expr)}.`,`Đổi ${k*60} phút thành ${k} giờ. ${format(expr)} = ${evaluate(expr)}.`);
  return result;
}};}
