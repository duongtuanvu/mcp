const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const objects=[['pencils','bút chì'],['books','quyển sách'],['balls','quả bóng'],['cards','tấm thẻ'],['stickers','nhãn dán'],['marbles','viên bi']];
// Only the explicitly named multiplication/division topics; never infer arbitrary suffixes.
export function multiplicativeFamily(grade,suffix,numericOptions){
 const table=/^table([2-9])(mul|div)?$/.exec(suffix);
 const wide=/^(mul|div)(100|1000|10000|100000|4one|4two)$/.exec(suffix);
 if(!table&&!wide)return null;
 // Avoid inverse tasks in initial grade 2 multiplication lessons before division is introduced.
 if(grade===2&&table?.[2]==='mul')return null;
 const fixed=table?Number(table[1]):null;
 const max=table?fixed*10:wide[2].startsWith('4')?999999999:Number(wide[2]);
 const two=wide?.[2]==='4two';
 const mode=table?table[2]??'both':wide[1];
 return {forms:4,generate(level,form,r,en){
  const f=(a,b)=>en?a:b;
  const op=mode==='both'?(r()<0.5?'mul':'div'):mode;
  const factor=table?fixed:int(r,two?10:2,two?99:9);
  const cap=Math.floor(max/factor);
  const hi=table?10:wide?.[2]==='100'?cap:Math.max(2,Math.floor(cap/[10,3,1][level]));
  const lo=table?1:wide?.[2]==='100'?Math.max(2,Math.ceil(10/factor)):Math.max(1,level===0?1:Math.floor(cap/[10,10,3][level]));
  const groups=int(r,lo,hi),total=factor*groups;
  const [objEn,objVi]=objects[int(r,0,objects.length-1)];
  const mul=`${factor} × ${groups} = ${total}`,div=`${total} ÷ ${factor} = ${groups}`;
  let text,answer,task;
  if(grade===3&&table?.[2]==='div'&&level===2){
   const g=int(r,2,10),used=int(r,1,g-1),all=factor*g,remaining=g-used;
   let expr;
   if(form===0){task='divide-after-reserve';text=f(`There are ${all} ${objEn}. Keep ${factor*used} aside and share the rest equally among ${factor} children. How many each?`,`Có ${all} ${objVi}. Để riêng ${factor*used}, chia đều số còn lại cho ${factor} bạn. Mỗi bạn bao nhiêu?`);expr=['÷',['-',all,factor*used],factor];answer=remaining;}
   else if(form===1){task='divide-pack-groups';text=f(`Pack ${all} ${objEn} into groups of ${factor}. Give away ${used} complete packs. How many packs remain?`,`Đóng ${all} ${objVi} thành các gói ${factor}. Cho đi ${used} gói nguyên. Còn mấy gói?`);expr=['-',['÷',all,factor],used];answer=remaining;}
   else if(form===2){task='divide-compare-count';text=f(`Two sets have ${all} and ${factor*used} ${objEn}. Pack each set in groups of ${factor}. How many more packs in the first set?`,`Hai nhóm có ${all} và ${factor*used} ${objVi}. Đóng mỗi nhóm thành gói ${factor}. Nhóm đầu nhiều hơn mấy gói?`);expr=['-',['÷',all,factor],['÷',factor*used,factor]];answer=remaining;}
   else{task='divide-find-added';text=f(`You have ${factor*used} ${objEn}. You need ${g} packs of ${factor}. How many more complete packs are needed?`,`Có ${factor*used} ${objVi}. Cần ${g} gói, mỗi gói ${factor}. Cần thêm mấy gói nguyên?`);expr=['-',g,['÷',factor*used,factor]];answer=remaining;}
   return {text,answer,wrong:numericOptions(answer,max,[g,used,factor,all-factor*used],r),explanation:f(`Use the division table for ${factor}. There are ${g} full groups, ${used} groups are set aside or already counted, leaving ${remaining}.`,`Dùng bảng chia ${factor}: có ${g} nhóm, bớt ${used} nhóm, còn ${remaining} nhóm.`),audit:{kind:'priority-math',expr,scale:1,task,reasoning:3}};
  }
  if(level===0){
   if(form===0){task='calculate';answer=op==='mul'?total:groups;text=f(op==='mul'?`${factor} × ${groups} = ?`:`${total} ÷ ${factor} = ?`,op==='mul'?`Tính: ${factor} × ${groups} = ?`:`Tính: ${total} ÷ ${factor} = ?`);}
   else if(form===1){task='equal-groups';answer=op==='mul'?total:groups;text=op==='mul'?f(`There are ${groups} bags with ${factor} ${objEn} in each. How many altogether?`,`Có ${groups} túi, mỗi túi ${factor} ${objVi}. Có tất cả bao nhiêu ${objVi}?`):f(`Put ${total} ${objEn} equally into ${factor} boxes. How many in each?`,`Chia đều ${total} ${objVi} vào ${factor} hộp. Mỗi hộp có bao nhiêu ${objVi}?`);}
   else if(form===2){task='count-groups';answer=op==='mul'?total:groups;text=op==='mul'?f(`Each row has ${factor} seats. There are ${groups} rows. Total seats?`,`Mỗi hàng có ${factor} ghế, có ${groups} hàng. Tất cả có bao nhiêu ghế?`):f(`Make packs of ${factor} from ${total} cards. How many packs?`,`Có ${total} thẻ, mỗi gói ${factor} thẻ. Đóng được bao nhiêu gói?`);}
   else{task='spoken-calculation';answer=op==='mul'?total:groups;text=op==='mul'?f(`What is ${groups} times ${factor}?`,`Lấy ${factor} nhân với ${groups} được bao nhiêu?`):f(`What is ${total} divided by ${factor}?`,`Lấy ${total} chia cho ${factor} được bao nhiêu?`);}
  }else if(level===1){
   if(form===0){task='missing-group';answer=groups;text=op==='mul'?f(`${factor} × ? = ${total}`,`Điền số: ${factor} × ? = ${total}`):f(`${total} ÷ ${factor} = ?`,`Tìm thương: ${total} ÷ ${factor} = ?`);}
   else if(form===1){task='missing-total';answer=total;text=op==='mul'?f(`The product of ${factor} and ${groups} is what number?`,`Tích của ${factor} và ${groups} là số nào?`):f(`? ÷ ${factor} = ${groups}`,`Điền số: ? ÷ ${factor} = ${groups}`);}
   else if(form===2){task='verify';answer=op==='mul'?total:groups;const bad=answer===max?answer-1:answer+1;text=f(`Correct this result: ${op==='mul'?`${factor} × ${groups}`:`${total} ÷ ${factor}`} = ${bad}.`,`Sửa kết quả sai: ${op==='mul'?`${factor} × ${groups}`:`${total} ÷ ${factor}`} = ${bad}.`);}
   else{task='missing-factor';answer=op==='mul'?factor:factor;text=op==='mul'?f(`? × ${groups} = ${total}`,`Điền số: ? × ${groups} = ${total}`):f(`${total} ÷ ? = ${groups}`,`Điền số: ${total} ÷ ? = ${groups}`);}
  }else{
   if(form===0){task='context-missing-group';answer=groups;text=f(`There are ${total} ${objEn}. Each pack holds ${factor}. How many packs are needed?`,`Có ${total} ${objVi}, mỗi gói đựng ${factor}. Cần bao nhiêu gói?`);}
   else if(form===1){task='context-missing-factor';answer=factor;text=f(`${total} ${objEn} are shared equally among ${groups} children. How many for each child?`,`${total} ${objVi} chia đều cho ${groups} bạn. Mỗi bạn được bao nhiêu?`);}
   else if(form===2){task='context-missing-total';answer=total;text=f(`After sharing all the ${objEn} equally among ${factor} children, each gets ${groups}. How many were there?`,`Chia đều tất cả ${objVi} cho ${factor} bạn, mỗi bạn được ${groups}. Ban đầu có bao nhiêu ${objVi}?`);}
   else{task='inverse';answer=groups;text=f(`If ${factor} × ${groups} = ${total}, then ${total} ÷ ${factor} = ?`,`Biết ${factor} × ${groups} = ${total}. Vậy ${total} ÷ ${factor} = ?`);}
  }
  // The multiply-only and divide-only topics may use inverse reasoning only after both operations are learned.
  // Grade 2 curriculum sequencing needs review; do not claim lesson-level certification.
  const explanation=f(`${mul}. The related division is ${div}; the answer is ${answer}.`,`${mul}. Phép chia liên hệ là ${div}; số cần tìm là ${answer}.`);
  return {text,answer,explanation,wrong:numericOptions(answer,max,[factor+groups,Math.abs(factor-groups),factor,groups,total],r),
   audit:{kind:'multiplicative',task,op,factor,groups,total,max,magnitude:total,reasoning:level+1}};
 }};
}
