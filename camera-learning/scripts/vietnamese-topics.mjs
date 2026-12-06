import { vietnameseReadingFamily } from './vietnamese-reading-topics.mjs';
// Original Vietnamese example sentences. No copied textbook text.
// Each class row is a controlled, unambiguous sentence with one selected noun,
// verb, adjective and time/aspect marker. Other nouns in the subject are not distractors.
const sample=(r,a,n)=>{const copy=[...a],out=[];while(out.length<n)out.push(...copy.splice(Math.floor(r()*copy.length),1));return out;};
const join=(...a)=>a.join(' / ');
const labels=['danh từ','động từ','tính từ','không thuộc ba loại trên'];
const scenes=[
 ['Bé Lan','đang','đọc','truyện','hay'],['Mẹ','vừa','hái','cam','chín'],['Bố','đang','sửa','ghế','hỏng'],['Chị Mai','vừa','giặt','áo','bẩn'],['Ông','đang','tưới','cây','non'],['Bà','vừa','mua','gạo','mới'],['Bạn Minh','đang','gấp','giấy','mỏng'],['Cô Hoa','vừa','chọn','vải','dày'],
 ['Anh Nam','đang','khiêng','thùng','nặng'],['Bé An','vừa','nhặt','lá','khô'],['Chú Bình','đang','cắt','dây','dài'],['Em Vy','vừa','rửa','cốc','bẩn'],['Bác Sơn','đang','đắp','đường','cao'],['Bạn Tú','vừa','nặn','đất','mềm'],['Cô Hạnh','đang','vẽ','tranh','đẹp'],['Dì Nga','vừa','nấu','canh','ngọt'],
 ['Bé Hà','đang','cầm','bút','xanh'],['Mẹ','vừa','lau','gương','bẩn'],['Bạn Khoa','đang','xếp','gạch','đỏ'],['Bà','vừa','may','váy','rộng'],['Anh Tùng','đang','đóng','tủ','lớn'],['Chú Hải','vừa','vớt','cá','to'],['Bố','đang','treo','đèn','sáng'],['Bé My','vừa','mở','hộp','nhỏ'],
 ['Cô Thủy','đang','chọn','hoa','tươi'],['Bạn Huy','vừa','bóc','chuối','chín'],['Chị Hương','đang','gọt','củ','tròn'],['Anh Đức','vừa','kéo','xe','nặng'],['Bé Thảo','đang','tô','hình','vuông'],['Chú Long','vừa','vá','lốp','rách'],['Bác Hòa','đang','đan','khăn','ấm'],['Bà','vừa','gói','bánh','nhỏ'],
 ['Ông','đang','trồng','mía','cao'],['Bé Linh','vừa','cất','sách','cũ'],['Chị Hạ','đang','chải','tóc','dài'],['Bố','vừa','xách','túi','nặng'],['Bạn Phúc','đang','nhặt','đá','nhẵn'],['Mẹ','vừa','múc','cháo','nóng'],['Cô Vân','đang','rót','nước','ấm'],['Anh Kiên','vừa','mang','bàn','mới'],
 ['Cậu Dũng','đang','vẽ','mây','trắng'],['Bạn Yến','vừa','chọn','dép','đỏ'],['Chú Lâm','đang','sơn','cổng','xanh'],['Bác Hùng','vừa','quét','sân','rộng'],['Bé Ngọc','đang','dán','tem','đẹp'],['Cô Phương','vừa','hấp','xôi','dẻo'],['Anh Quân','đang','mài','dao','cùn'],['Bà','vừa','nhổ','cỏ','dại'],
 ['Bạn Trâm','đang','chà','nồi','bẩn'],['Chị Hân','vừa','xâu','hạt','tròn'],['Bé Khánh','đang','lau','bảng','đen'],['Bác Vũ','vừa','chặt','cành','khô'],['Chú Toàn','đang','đẩy','xe','nhỏ'],['Anh Lộc','vừa','trồng','rau','non'],['Bạn Bình','đang','khâu','túi','rách'],['Cô Thu','vừa','cắm','hoa','đỏ'],
 ['Bố','đang','buộc','dây','chắc'],['Mẹ','vừa','thái','thịt','mỏng'],['Bạn Hoàng','đang','đọc','báo','cũ'],['Bé Liên','vừa','bẻ','bánh','giòn'],['Ông','đang','chẻ','tre','già'],['Chị Trang','vừa','rang','lạc','thơm'],['Bạn Quỳnh','đang','đeo','kính','đen'],['Bác Phú','vừa','bơm','bóng','tròn'],
];
const words=r=>[r[3],r[2],r[4],r[1]];
const sentence=r=>r.join(' ')+'.';
const meaning=['gọi tên sự vật','chỉ hoạt động','chỉ đặc điểm','chỉ thời điểm hoặc sự tiếp diễn'];
const classTopics={
 'vi-g4-language-w01':[0,0], 'vi-g4-language-w03':[0,1],
 'vi-g4-language-w05':[1,2], 'vi-g4-language-w06':[1,3], 'vi-g4-language-w07':[1,4],
 'vi-g4-language-w12':[2,5], 'vi-g4-language-w13':[2,6], 'vi-g4-language-w14':[2,7],
 // Review topics need their own scenarios, not another copy of the same exercise.
};
function classFamily(topicId){
 const spec=classTopics[topicId];if(!spec)return null;
 const [k,batch]=spec,pool=scenes.slice(batch*8,batch*8+8);
 return {forms:4,flexForms:true,generate(level,template,r){
  const [a,b,c]=sample(r,pool,3),wa=words(a),wb=words(b),wc=words(c),s=sentence(a),t=sentence(b);
  const bad=[0,1,2,3].filter(i=>i!==k),[j,h,m]=sample(r,bad,3),label=labels[k],w=wa[k];
  let text,answer,wrong,explanation,form;
  if(level===0){
   if(template===0){form='class-identify';text=`${s} Từ ngữ nào là ${label}?`;answer=w;wrong=bad.map(i=>wa[i]);}
   else if(template===1){form='class-classify';text=`${s} Từ ngữ “${w}” thuộc loại nào?`;answer=label;wrong=bad.map(i=>labels[i]);}
   else if(template===2){form='class-cloze';text=`Điền một ${label}: ${s.replace(w,'____')}`;answer=w;wrong=bad.map(i=>wa[i]);}
   else {form='class-function';text=`${s} Từ ngữ “${w}” có tác dụng gì trong câu?`;answer=meaning[k];wrong=bad.map(i=>meaning[i]);}
   explanation=`“${w}” ${meaning[k]}, nên là ${label}.`;
  }else if(level===1){
   if(template===0){form='class-pair';text=`${s} ${t} Chọn hai ${label}, mỗi câu một từ ngữ.`;answer=join(w,wb[k]);wrong=[join(w,wb[j]),join(wa[h],wb[k]),join(wa[m],wb[j])];}
   else if(template===1){form='class-match';text=`${s} ${t} “${w}” và “${wb[j]}” lần lượt thuộc loại nào?`;answer=join(label,labels[j]);wrong=[join(labels[j],label),join(label,label),join(labels[h],labels[j])];}
   else if(template===2){form='class-mistake';text=`${s} ${t} Bạn gọi “${wa[j]}” và “${wb[k]}” đều là ${label}. Cần bỏ từ ngữ nào khỏi nhóm?`;answer=wa[j];wrong=[...new Set([w,wb[k],wc[k],...pool.map(row=>words(row)[k])])].filter(x=>x!==answer).slice(0,3);}
   else {form='class-two-cloze';text=`Điền hai ${label}: ${s.replace(w,'____')} ${t.replace(wb[k],'____')}`;answer=join(w,wb[k]);wrong=[join(wa[j],wb[k]),join(w,wb[h]),join(wa[m],wb[j])];}
   explanation=template===1?`“${w}” ${meaning[k]}, còn “${wb[j]}” ${meaning[j]}. Vì vậy hai từ thuộc hai nhóm khác nhau.`:`“${w}” và “${wb[k]}” đều ${meaning[k]}. “${wa[j]}” thuộc nhóm khác.`;
  }else{
   const u=sentence(c);
   if(template===0){form='class-three-contexts';text=`${s} ${t} ${u} Chọn ba ${label}, theo thứ tự câu.`;answer=join(w,wb[k],wc[k]);wrong=[join(w,wb[j],wc[k]),join(wa[h],wb[k],wc[k]),join(w,wb[k],wc[m])];}
   else if(template===1){form='class-three-labels';text=`${s} ${t} ${u} Xếp loại “${w}”, “${wb[j]}”, “${wc[h]}” theo thứ tự.`;answer=join(label,labels[j],labels[h]);wrong=[join(labels[j],label,labels[h]),join(label,labels[h],labels[j]),join(label,label,labels[h])];}
   else if(template===2){form='class-edit-pairs';text=`${s} ${t} ${u} Tìm nhóm có hai ${label} và một từ ngữ thuộc loại khác.`;answer=join(w,wb[k],wc[j]);wrong=[join(w,wb[k],wc[k]),join(wa[j],wb[j],wc[k]),join(wa[h],wb[j],wc[m])];}
   else {form='class-contrast';text=`${s} ${t} ${u} Nhóm nào gồm ba từ ngữ KHÔNG phải ${label}?`;answer=join(wa[j],wb[h],wc[m]);wrong=[join(w,wb[h],wc[m]),join(wa[j],wb[k],wc[m]),join(wa[j],wb[h],wc[k])];}
   explanation=template===1?`“${w}” ${meaning[k]}, “${wb[j]}” ${meaning[j]}, còn “${wc[h]}” ${meaning[h]}.`:template===2?`“${w}” và “${wb[k]}” đều là ${label}, còn “${wc[j]}” ${meaning[j]}.`:template===3?`“${wa[j]}”, “${wb[h]}” và “${wc[m]}” đều không phải ${label}. Xét vai trò của từng từ trong câu.`:`“${w}”, “${wb[k]}”, “${wc[k]}” đều ${meaning[k]}.`;
  }
  const semanticKey=JSON.stringify([form,a,...(level===0?[]:[b]),...(level===2?[c]:[]),...(level>0?[j,h,m]:[])]);
  return {text,answer,wrong,explanation,audit:{kind:'vietnamese',form,topicId,classIndex:k,rows:[a,b,c],indices:[j,h,m],reasoning:level+1,semanticKey}};
 }};
}
// Từ đồng nghĩa: chỉ dùng các cặp gần nghĩa trong ngữ cảnh xác định.
// Mỗi bộ gồm hai từ thay thế được và một câu có ô trống.
const synonyms=[
 ['siêng năng','chăm chỉ','Bạn Hà ____ luyện viết mỗi ngày.'],['dũng cảm','can đảm','Anh lính cứu hỏa ____ bước vào nơi nguy hiểm để cứu người.'],['vui vẻ','hớn hở','Các bạn ____ đón tin thắng cuộc.'],['yên tĩnh','tĩnh lặng','Khu vườn thật ____ vào sáng sớm.'],['bao la','mênh mông','Biển ____ trải tới chân trời.'],['nhỏ bé','bé nhỏ','Con chim ____ nép dưới tán lá.'],['thật thà','trung thực','Lan luôn ____ khi kể lại việc mình làm.'],['nhanh chóng','mau lẹ','Đội cứu hộ ____ đến nơi.'],
 ['lặng lẽ','âm thầm','Bà ____ chuẩn bị quà cho các cháu.'],['thân thiết','gắn bó','Các thành viên trong nhóm luôn ____ với nhau.'],['bền bỉ','kiên trì','Bạn Nam ____ tập luyện dù gặp khó khăn.'],['gọn gàng','ngăn nắp','Bàn học của em luôn ____.'],['quý mến','yêu mến','Học sinh đều ____ cô giáo.'],['chăm nom','chăm sóc','Anh em cùng ____ vườn rau.'],['giúp đỡ','hỗ trợ','Cả lớp cùng ____ bạn mới.'],['to lớn','khổng lồ','Một tảng đá ____ chắn ngang đường.'],
];
function synonymFamily(topicId){
 const batch=topicId==='vi-g5-language-w05'?0:topicId==='vi-g5-language-w06'?1:-1;if(batch<0)return null;
 const pool=synonyms.slice(batch*8,batch*8+8);
 return {forms:4,flexForms:true,generate(level,template,r){
  const [a,b,c,d]=sample(r,pool,4),[x,y,pattern]=a;const fill=(p,w)=>p.replace('____',w),s=fill(pattern,x);let text,answer,wrong,explanation,form;
  if(level===0){
   if(template===0){form='synonym-word';text=`Trong câu “${s}”, từ nào gần nghĩa với “${x}”?`;answer=y;wrong=[b[1],c[1],d[1]];}
   else if(template===1){form='synonym-reverse';text=`Từ nào gần nghĩa với “${y}” trong câu “${fill(pattern,y)}”?`;answer=x;wrong=[b[0],c[0],d[0]];}
   else if(template===2){form='synonym-pair';text=`Cặp từ nào gần nghĩa với nhau trong ngữ cảnh “${s}”?`;answer=join(x,y);wrong=[join(x,b[1]),join(x,c[1]),join(x,d[1])];}
   else {form='synonym-cloze';text=`Giữ nghĩa gần với từ “${x}” rồi điền: ${pattern}`;answer=y;wrong=[b[1],c[1],d[1]];}
  }else if(level===1){
   if(template===0){form='synonym-rewrite';text=`Viết lại câu “${s}” bằng từ gần nghĩa thay cho “${x}”.`;answer=fill(pattern,y);wrong=[b,c,d].map(row=>fill(pattern,row[1]));}
   else if(template===1){form='synonym-two-pairs';text=`${s} ${fill(b[2],b[0])} Thay “${x}” và “${b[0]}” bằng hai từ gần nghĩa theo thứ tự.`;answer=join(y,b[1]);wrong=[join(b[1],y),join(y,c[1]),join(d[1],b[1])];}
   else if(template===2){form='synonym-correction';text=`${s} Bạn thay “${x}” bằng “${b[1]}”. Chọn cách sửa để giữ nghĩa gần nhất.`;answer=y;wrong=[b[1],c[1],d[1]];}
   else {form='synonym-matched';text=`So sánh “${s}” với “${fill(pattern,y)}”. Cặp từ nào đã được thay mà vẫn giữ nghĩa gần?`;answer=join(x,y);wrong=[join(x,b[1]),join(c[0],y),join(d[0],b[1])];}
  }else{
   if(template===0){form='synonym-three-pairs';text=`${s} ${fill(b[2],b[0])} ${fill(c[2],c[0])} Thay “${x}”, “${b[0]}”, “${c[0]}” bằng từ gần nghĩa theo thứ tự.`;answer=join(y,b[1],c[1]);wrong=[join(b[1],y,c[1]),join(y,c[1],b[1]),join(y,b[1],d[1])];}
   else if(template===1){form='synonym-preserve-both';text=`${s} ${fill(b[2],b[0])} Chọn hai câu viết lại giữ nghĩa gần nhất.`;answer=join(fill(pattern,y),fill(b[2],b[1]));wrong=[join(fill(pattern,b[1]),fill(b[2],y)),join(fill(pattern,y),fill(b[2],c[1])),join(fill(pattern,d[1]),fill(b[2],b[1]))];}
   else if(template===2){form='synonym-find-bad';text=`${s} ${fill(b[2],b[0])} ${fill(c[2],c[0])} Bạn thay ba từ lần lượt bằng “${y}”, “${d[1]}”, “${c[1]}”. Từ thứ hai cần sửa thành gì?`;answer=b[1];wrong=[y,c[1],d[1]];}
   else {form='synonym-both-contexts';text=`${fill(pattern,y)} ${fill(b[2],b[1])} Tìm cặp từ có thể thay “${y}” và “${b[1]}” theo thứ tự mà giữ nghĩa gần.`;answer=join(x,b[0]);wrong=[join(b[0],x),join(x,c[0]),join(d[0],b[0])];}
  }
  explanation=level===0?`Trong câu này, “${x}” và “${y}” có nghĩa gần nhau.`:`“${x}” gần nghĩa với “${y}”; “${b[0]}” gần nghĩa với “${b[1]}”. Phải xét nghĩa trong từng câu.`;
  if(level===2&&[0,2].includes(template))explanation+=` “${c[0]}” gần nghĩa với “${c[1]}”.`;
  const semanticKey=JSON.stringify([form,x,...(level===0||[0,3].includes(template)&&level===1?[]:[b[0]]),...(level===2&&[0,2].includes(template)?[c[0]]:[])]);
  return {text,answer,wrong,explanation,audit:{kind:'vietnamese',form,topicId,rows:[a,b,c,d],reasoning:level+1,semanticKey}};
 }};
}
export function vietnameseFamily(topicId){return classFamily(topicId)??synonymFamily(topicId)??vietnameseReadingFamily(topicId);}
