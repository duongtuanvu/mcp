import {diagramDataUrl} from './game/question-visual.mjs';
import {accessibleQuestionText} from './game/question-content.mjs';
// Local image-only A4 PDF writer; no third-party service or font files.
export function buildImagePdf(images) {
  if(!Array.isArray(images)||!images.length||images.length>100)throw Error('Invalid pages');
  const enc=new TextEncoder(),bytes=s=>enc.encode(s),parts=[],offsets=[0];let size=0;
  const append=data=>{const value=typeof data==='string'?bytes(data):data;parts.push(value);size+=value.byteLength;};
  const obj=(id,content,stream)=>{
    offsets[id]=size;append(id+' 0 obj\n'+content);
    if(stream){append('\nstream\n');append(stream);append('\nendstream');}
    append('\nendobj\n');
  };
  append('%PDF-1.4\n%');append(new Uint8Array([0xe2,0xe3,0xcf,0xd3,10]));
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
  obj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
  images.forEach(({data,width,height},i)=>{
    if(!(data instanceof Uint8Array)||data[0]!==255||data[1]!==216||!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0)throw Error('Invalid JPEG');
    const page=3+i*3,image=page+1,content=page+2;
    obj(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 '+image+' 0 R >> >> /Contents '+content+' 0 R >>');
    obj(image,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+data.byteLength+' >>',data);
    const commands=bytes('q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n');
    obj(content,'<< /Length '+commands.byteLength+' >>',commands);
  });
  const xref=size,n=offsets.length;
  append('xref\n0 '+n+'\n0000000000 65535 f \n');
  for(let i=1;i<n;i++)append(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
  append('trailer\n<< /Size '+n+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}

// Preserve explicit data rows while wrapping prose and long unbroken symbols.
export function wrapWorksheetText(value,max,measure){
 const lines=[];
 for(const paragraph of String(value).split(/\r?\n/)){
  let current='';
  for(const word of paragraph.trim().split(/\s+/)){
   if(!word)continue;const candidate=current?current+' '+word:word;
   if(measure(candidate)<=max){current=candidate;continue;}
   if(current){lines.push(current);current='';}
   for(const char of word){if(current&&measure(current+char)>max){lines.push(current);current='';}current+=char;}
  }
  if(current)lines.push(current);
 }
 return lines;
}

export async function exportWorksheetPdf({meta,questions,includeKey}) {
 if(!questions.length||questions.length>50)throw Error('Invalid worksheet');
 const width=1240,height=1754,margin=86,line=37,bottom=height-105;
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
 const images=[];let y=0,page=0,section='';
 const font=(bold=false,size=29)=>{ctx.font=(bold?'bold ':'')+size+'px Arial, sans-serif';};
 const wrap=(value,max)=>wrapWorksheetText(value,max,text=>ctx.measureText(text).width);
 const draw=(lines,x,step=line)=>{for(const text of lines){ctx.fillText(text,x,y);y+=step;}};
 const save=async()=>{
  if(page===0)return;font(false,23);ctx.fillStyle='#555';ctx.fillText('Monster Math  |  hoc.linhsumi.io.vn',margin,height-46);
  ctx.textAlign='right';ctx.fillText('Trang '+page,width-margin,height-46);ctx.textAlign='left';
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));if(!blob)throw Error('Cannot render page');
  images.push({data:new Uint8Array(await blob.arrayBuffer()),width,height});
 };
 const start=async(name)=>{
  await save();page++;section=name;ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.fillStyle='#111';ctx.textBaseline='alphabetic';
  y=margin+30;font(true,38);draw(wrap('MONSTER MATH — '+name,width-margin*2),margin,52);
  font(false,26);draw(wrap('Lớp '+meta.grade+' · '+meta.subject+' · '+meta.level+' · '+meta.topic,width-margin*2),margin,35);
  if(page===1)draw(wrap('Họ tên: __________________________   Ngày: ______________',width-margin*2),margin,40);
  y+=12;ctx.strokeStyle='#555';ctx.beginPath();ctx.moveTo(margin,y);ctx.lineTo(width-margin,y);ctx.stroke();y+=42;
 };
 const block=async(lines,visual,after=0)=>{
   let img=null,w=0,h=0;
   if(visual){img=new Image();img.src=diagramDataUrl(visual);await img.decode();const scale=Math.min((width-margin*2)/img.naturalWidth,300/img.naturalHeight,2);w=img.naturalWidth*scale;h=img.naturalHeight*scale;}
  const need=lines.length*line+18+(img?h+24:0);
  if(y+need>bottom)await start(section);
  if(y+need>bottom)throw Error('Question too long');
  for(const [i,row] of lines.entries()){if(img&&i===after){ctx.drawImage(img,(width-w)/2,y-18,w,h);y+=h+24;}font(row.bold);ctx.fillText(row.text,margin+(row.indent||0),y);y+=line;}y+=18;
 };
 const rows=(value,bold=false,indent=0)=>{font(bold);return wrap(value,width-margin*2-indent).map(text=>({text,bold,indent}));};
 try{
  await start('PHIẾU LUYỆN TẬP');
  for(const [i,q] of questions.entries()){const heading=rows('Câu '+(i+1)+'. '+accessibleQuestionText(q),true);await block([...heading,...q.options.flatMap((o,j)=>rows('ABCD'[j]+'. '+o,false,24))],q.visual,heading.length);}
  if(includeKey){await start('ĐÁP ÁN VÀ LỜI GIẢI');for(const [i,q] of questions.entries())await block([...rows((i+1)+'. '+'ABCD'[q.correct]+'. '+q.options[q.correct],true),...rows(q.explanation,false,24)]);}
  await save();
  const blob=buildImagePdf(images),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='monster-math-lop-'+meta.grade+'-luyen-tap.pdf';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 }finally{canvas.width=0;canvas.height=0;}
}
