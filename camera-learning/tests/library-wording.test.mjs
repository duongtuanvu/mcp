import test from 'node:test';
import assert from 'node:assert/strict';
import {generateTopic,LEVELS} from '../scripts/curriculum-generator.mjs';

const seeds=['gdpt2018-kntt-2026','library-language-review'];
const questions=(grade,suffix,level,seed)=>generateTopic({subject:0,grade,topicId:`math-g${grade}-${suffix}`,level,seed});
const answer=q=>Number(q.options[q.correct]);

test('library data questions identify the groups and units, and the displayed data gives the answer',()=>{
 const cases=[[2,'data2'],[2,'picturechart2'],[4,'barchart4']];
 for(const [grade,suffix] of cases)for(const seed of seeds)for(const level of LEVELS){
  for(const q of questions(grade,suffix,level,seed)){
   const unit=suffix==='data2'?'tấm thẻ':'quyển sách';
   assert.ok(q.text.includes(unit),q.text);
   const rows=Object.fromEntries([...q.text.matchAll(/([ABCD]): ([?\d●■]+)/g)].map(([,name,value])=>[name,value==='?'?null:/^\d+$/.test(value)?Number(value):value.length]));
   if(suffix==='data2'&&q.audit.task!=='data-missing'){
    assert.match(q.text,/Mỗi tấm thẻ ghi một chữ A, B, C hoặc D/);
    const sequence=q.text.match(/hoặc D: ([ABCD ]+)\./)[1];
    for(const name of 'ABCD')rows[name]=sequence.split(' ').filter(x=>x===name).length;
   }else if(q.audit.task!=='data-missing'){
    assert.match(q.text,/Bốn nhóm A, B, C, D/);
    assert.match(q.text,/Mỗi kí hiệu [●■].*1 quyển sách/);
    assert.match(q.text,/\nB: /,'chart rows should remain separated on mobile');
   }
   let expected;
   switch(q.audit.task){
    case 'data-read-largest':expected=Math.max(...Object.values(rows));break;
    case 'data-read-group':expected=rows[q.text.match(/Hỏi nhóm ([ABCD]) có/)[1]];break;
    case 'data-sum-two':{const [,a,b]=q.text.match(/Hỏi hai nhóm ([ABCD]) và ([ABCD])/);expected=rows[a]+rows[b];break;}
    case 'data-difference':{const [,a,b]=q.text.match(/Hỏi nhóm ([ABCD]) có nhiều hơn nhóm ([ABCD])/);expected=rows[a]-rows[b];assert.ok(expected>0);break;}
    case 'data-total-except':{const except=q.text.match(/Không tính nhóm ([ABCD])/)[1];expected=Object.entries(rows).filter(([name])=>name!==except).reduce((sum,[,n])=>sum+n,0);break;}
    case 'data-missing':expected=Number(q.text.match(/có tất cả (\d+)/)[1])-Object.values(rows).reduce((sum,n)=>sum+(n??0),0);break;
    default:assert.fail(q.audit.task);
   }
   assert.equal(answer(q),expected,q.text);
   assert.ok(q.explanation.includes(`${expected} ${unit}`),q.explanation);
  }
 }
});

test('temperature comparisons ask for a reading and temperature changes ask for a difference',()=>{
 for(const seed of seeds)for(const level of LEVELS)for(const q of questions(3,'temp3',level,seed)){
  if(level==='hard'){
   const values=[...q.text.matchAll(/(\d+)°C/g)].map(m=>Number(m[1]));
   assert.equal(values.length,2);
   assert.match(q.text,/nhiệt độ (cao nhất|thấp nhất) là/);
   assert.equal(answer(q),q.text.includes('cao nhất')?Math.max(...values):Math.min(...values));
  }else if(level==='very-hard'){
   const values=[...q.text.matchAll(/(\d+)°C/g)].map(m=>Number(m[1]));
   assert.equal(answer(q),q.text.includes('đã tăng')?values[1]-values[0]:values[0]-values[1]);
  }
  assert.match(q.explanation,/°C/);
 }
});

test('broken lines attach each length to a named segment instead of an unlabeled list',()=>{
 for(const seed of seeds)for(const level of LEVELS)for(const q of questions(2,'polygon2',level,seed)){
  const lengths=Object.fromEntries([...q.text.matchAll(/([A-F]{2}) = (\d+) cm/g)].map(([,name,n])=>[name,Number(n)]));
  let expected;
  if(level==='medium')expected=Object.values(lengths).reduce((a,b)=>a+b,0);
  else if(level==='hard'){
   const [,a,b]=q.text.match(/tổng độ dài hai đoạn ([A-F]{2}) và ([A-F]{2})/);expected=lengths[a]+lengths[b];
  }else{
   const missing=q.text.match(/Hỏi đoạn ([A-F]{2})/)[1];assert.equal(lengths[missing],undefined);
   expected=Number(q.text.match(/dài tất cả (\d+) cm/)[1])-Object.values(lengths).reduce((a,b)=>a+b,0);
  }
  assert.equal(answer(q),expected,q.text);
 }
});

test('fraction illustrations explain both symbols and sharing stories keep their objects',()=>{
 for(const seed of seeds)for(const level of LEVELS)for(const q of questions(3,'unitfrac3',level,seed)){
  assert.doesNotMatch(q.text,/một phần \d/);
  if(level==='medium'){
   assert.match(q.text,/■ là phần đã tô màu/);
   assert.match(q.text,/□ là phần chưa tô màu/);
  }else if(q.text.startsWith('Chia đều')){
   assert.match(q.text,/viên bi/);assert.match(q.text,/bao nhiêu viên bi\?$/);
  }
 }
});

test('frequency questions explain the experiment and the population being compared',()=>{
 for(const grade of [4,5])for(const seed of seeds)for(const level of LEVELS){
  for(const q of questions(grade,`frequency${grade}`,level,seed)){
   if(grade===5&&level==='very-hard'){
    assert.match(q.text,/An tập ném bóng vào rổ/);
    const [,a,n,b,m]=q.text.match(/ném trúng (\d+) trong (\d+) lần.*ném trúng (\d+) trong (\d+) lần/).map(Number);
    const p=a*100/n,r=b*100/m;
    assert.equal(answer(q),q.text.includes('cao nhất')?Math.max(p,r):Math.abs(p-r));
   }else assert.match(q.text,/đồng xu có hai mặt/);
  }
 }
});
