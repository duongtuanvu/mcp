import { renderDiagram } from '../scripts/curriculum-diagrams.mjs';
import { foldCube } from '../scripts/priority-geometry-topics.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { curriculum, coverageReport, generateTopic, generateGradeBank, LEVELS, QUESTIONS_PER_TOPIC, assertReleaseReady, questionContentKey, generatePriorityPreviewBank } from '../scripts/curriculum-generator.mjs';
const rows=coverageReport(), implemented=rows.filter(r=>r.status==='implemented');
const cache=new Map();
function bank(row,level){const key=`${row.topic}|${level}`;if(!cache.has(key))cache.set(key,generateTopic({...row,topicId:row.topic,level}));return cache.get(key);}
function asFraction(s){s=String(s).replace(',','.');if(s.includes('/'))return s.split('/').map(BigInt);if(s.includes('.')){const [a,b]=s.split('.');return [BigInt(a+b),10n**BigInt(b.length)];}return [BigInt(s),1n];}
const equal=(a,b)=>a[0]*b[1]===b[0]*a[1];
function independentlyCalculate(expr){
 if(Number.isInteger(expr))return expr;
 const [op,...args]=expr,values=args.map(independentlyCalculate);
 if(op==='+')return values.reduce((a,b)=>a+b);
 if(op==='-')return values[0]-values[1];
 if(op==='×')return values.reduce((a,b)=>a*b);
 if(op==='%')return values[0]%values[1];
 if(op==='floor')return Math.floor(values[0]/values[1]);
 if(op==='÷'){assert.notEqual(values[1],0);assert.equal(values[0]%values[1],0);return values[0]/values[1];}
 assert.fail(op);
}
function expected(q){const m=q.audit;
 if(m.kind==='fraction-concept'){
  const [a,b,c,d,l]=m.values;
  if(m.task.startsWith('equiv-')){if(['equiv-numerator','equiv-missing-top'].includes(m.task))return a*c;if(['equiv-denominator','equiv-missing-bottom'].includes(m.task))return b*c;return [BigInt(a),BigInt(b)];}
  if(m.task.startsWith('simplify-')){const g=(x,y)=>y?g(y,x%y):x,k=g(a,b);if(m.task==='simplify-top')return a/k;if(m.task==='simplify-bottom')return b/k;if(m.task==='simplify-missing-divisor')return k;return [BigInt(a/k),BigInt(b/k)];}
  if(m.task.startsWith('common-')){assert.equal(l%b,0);assert.equal(l%d,0);const A=a*l/b,C=c*l/d;
   if(m.task==='common-denominator'){for(const v of q.options.filter((_,i)=>i!==q.correct))assert.ok(Number(v)%b||Number(v)%d);return l;}
   if(m.task==='common-correct-pair'){assert.equal(q.options[q.correct],`${A}/${l}; ${C}/${l}`);return 'checked-pair';}
   return m.task==='common-numerator-c'?C:A;
  }
  const sorted=[...m.values].sort((x,y)=>x[0]*y[1]-x[1]*y[0]);
  const index=m.task.includes('second-smallest')?1:m.task.includes('second-largest')?2:m.task.includes('smallest')?0:3;
  return sorted[index].map(BigInt);
 }
 if(m.kind==='integer-structure'){
  const [a,b,c]=m.values;
  switch(m.task){
   case 'count-symbols':case 'number-word':case 'count-target': return a;
   case 'count-second-row':return b;
   case 'between-counts':assert.equal(b-a,2);return a+1;
   case 'count-next':return a+1;
   case 'combine-parts':return a+b;
   case 'split-visible':case 'hidden-part':case 'complete-part':case 'split-two-conditions':return a-b;
   case 'move-one-part':return a-b+1;
   case 'expanded-to-number':return m.values.reduce((x,y)=>x+y,0);
   case 'read-place-digit':case 'zero-place-digit':return Math.floor(a/b)%10;
   case 'place-value':return (Math.floor(a/b)%10)*b;
   case 'rebuild-place':case 'change-place':return a-(Math.floor(a/b)%10)*b+c*b;
   case 'round-direct':case 'round-estimate':case 'round-midpoint':case 'round-near-midpoint':return Math.floor((a+b/2)/b)*b;
   case 'round-inverse':assert.equal(Math.floor((c+b/2)/b)*b,a);return c;
   case 'round-upper-bound':return a+b/2-1;
   default:assert.fail(m.task);
  }
 }
 if(m.kind==='applied'||m.kind==='core-math'||m.kind==='measurement')return independentlyCalculate(m.expr);
 if(m.kind==='arithmetic'){
  assert.equal(m.c,m.op==='+'?m.a+m.b:m.a-m.b);
  assert.ok([m.a,m.b,m.c].every(x=>Number.isInteger(x)&&x>=0&&x<=m.max));
  if(m.digits)assert.deepEqual([String(m.a).length,String(m.b).length],m.digits);
  let a=m.a,b=m.b,regroup=false;
  while(a||b){if(m.op==='+'?a%10+b%10>=10:a%10<b%10)regroup=true;a=Math.floor(a/10);b=Math.floor(b/10);}
  if(m.regroup!==null)assert.equal(regroup,m.regroup);
  if(m.acrossTen)assert.ok(m.op==='+'?m.a<10&&m.b<10&&m.c>10:m.a>10&&m.b<10&&m.c<10);
  const form=m.form;
  return ['missing-first','unknown-start'].includes(form)?m.a:['missing-second','unknown-change'].includes(form)?m.b:form==='inverse-relation'?(m.op==='+'?m.a:m.b):m.c;
 }
 if(m.kind==='multiplicative'){
  assert.equal(m.factor*m.groups,m.total);assert.ok(m.total<=m.max);
   if(m.task.startsWith('division-role-'))return m.task.startsWith('division-role-dividend-')?m.total:m.task.startsWith('division-role-divisor-')?m.factor:m.groups;
  if(['missing-group','context-missing-group','inverse'].includes(m.task))return m.groups;
  if(['missing-factor','context-missing-factor'].includes(m.task))return m.factor;
  if(['missing-total','context-missing-total'].includes(m.task))return m.total;
  return m.op==='mul'?m.total:m.groups;
 }
 if(m.kind==='rational'){
  const [a,b]=m.a.map(BigInt),[c,d]=m.b.map(BigInt);
  const value=m.op==='+'?[a*d+c*b,b*d]:m.op==='-'?[a*d-c*b,b*d]:m.op==='×'?[a*c,b*d]:[a*d,b*c];
  assert.ok(equal(value,m.c.map(BigInt)));
  return /first$/.test(m.form)?m.a.map(BigInt):/second$/.test(m.form)?m.b.map(BigInt):value;
 }
 const v=m.values,sorted=[...v].sort((a,b)=>a-b);
 switch(m.task){case 'maximum':case 'above-three':return sorted.at(-1);case 'minimum':return sorted[0];case 'second-largest':return sorted.at(-2);case 'rank':return sorted[m.rank];case 'greater-than':return v[1];case 'between-options':case 'between':case 'after-before':return v[0]+1;case 'next':case 'gap':case 'gap2':return v[1];case 'previous':case 'previous2':return v[0];case 'next2':return v[2];case 'previous3':return v[0]-3;case 'next3':return v[0]+3;default:assert.fail(m.task);}
}
const cardNames=['A','B','C','D'];
function canonicalCells(cells){const a=Math.min(...cells.map(p=>p[0])),b=Math.min(...cells.map(p=>p[1]));return cells.map(([x,y])=>`${x-a},${y-b}`).sort().join(';');}
function equivalentPiece(a,b,allowRotate){for(let i=0;i<(allowRotate?4:1);i++){if(canonicalCells(a)===canonicalCells(b))return true;a=a.map(([x,y])=>[y,-x]);}return false;}
// Independent cube-net check using face normals and two local face directions.
// Traverses adjacency recursively rather than the generator's BFS orientation records.
function independentlyFold(cells){const visited=new Map(),coord=(x,y)=>`${x},${y}`,set=new Set(cells.map(p=>coord(...p))),opp=v=>v.map(n=>-n);let bad=false;
 function visit(x,y,R,D,N){const k=coord(x,y),entry=[R,D,N];if(!set.has(k))return;if(visited.has(k)){if(JSON.stringify(visited.get(k))!==JSON.stringify(entry))bad=true;return;}visited.set(k,entry);visit(x+1,y,opp(N),D,R);visit(x-1,y,N,D,opp(R));visit(x,y+1,R,opp(N),D);visit(x,y-1,R,N,opp(D));}
 visit(...cells[0],[1,0,0],[0,1,0],[0,0,1]);const ns=cells.map(p=>visited.get(coord(...p))?.[2]);return !bad&&visited.size===6&&new Set(ns.map(n=>n?.join(','))).size===6?ns:null;
}
function verifyGeometry(q){const a=q.audit,d=a.data,actual=q.options[q.correct];const svg=renderDiagram(q.visual);assert.match(svg,/^<svg xmlns=/);assert.doesNotMatch(svg,/<script|<foreignObject|href=|onload=/i);
 let expected;switch(a.rule){
 case 'solid-card':{const i=d.types.indexOf(d.target);expected=d.optionsAreNames?d.wordOptions[i]:cardNames[i];break;}
 case 'solid-pair':expected=`${cardNames[d.types.indexOf(d.target)]} / ${cardNames[d.types.indexOf(d.other)]}`;break;
 case 'missing-piece':{const filled=new Set(d.part.map(p=>p.join(','))),missing=d.target.filter(p=>!filled.has(p.join(',')));assert.equal(canonicalCells(missing),canonicalCells(d.missing));const candidates=d.options.map((p,i)=>equivalentPiece(p,missing,d.allowRotate)?i:-1).filter(i=>i>=0);assert.equal(candidates.length,1,q.text);expected=cardNames[candidates[0]];break;}
 case 'ruler':expected=String(d.askEnd?d.end:d.end-d.start);break;
 case 'line-card':{const i=d.types.indexOf(d.target);expected=d.optionsAreNames?d.wordOptions[i]:cardNames[i];break;}
 case 'collinear':{const matches=d.triples.filter(([i,j,k])=>{const [x,y]=d.positions[i],[u,v]=d.positions[j],[m,n]=d.positions[k];return Math.abs((u-x)*(n-y)-(v-y)*(m-x))<1e-6;});assert.equal(matches.length,1,q.text);expected=matches[0].map(i=>d.letters[i]).join(' – ');break;}
 case 'point-between':{const [p,r]=d.ends.map(i=>d.positions[i]),xs=d.positions.map((v,i)=>({v,i})).filter(({v,i})=>!d.ends.includes(i)&&Math.abs((v[0]-p[0])*(r[1]-p[1])-(v[1]-p[1])*(r[0]-p[0]))<1e-6&&((v[0]-p[0])*(v[0]-r[0])+(v[1]-p[1])*(v[1]-r[1]))<0);assert.equal(xs.length,1);expected=d.letters[xs[0].i];break;}
 case 'right-index':{const xs=d.angles.map((v,i)=>v===90?i:-1).filter(i=>i>=0);assert.equal(xs.length,1);expected=cardNames[xs[0]];break;}
 case 'right-class':expected=d.types[d.angles[d.i]===90?0:1];break;
 case 'right-pair':{const pairs=d.pairs.filter(p=>p.every(i=>(d.angles[i]===90)===d.wantRight));assert.equal(pairs.length,1);expected=pairs[0].map(i=>cardNames[i]).join(' / ');break;}
 case 'drawing-tool':expected=d.tools[d.kind];break;
 case 'drawing-mark':expected=String(d.start+d.len);break;
 case 'drawing-radius':expected=cardNames[d.openings.indexOf(d.targetRadius)];break;
 case 'solid-count':expected=String(d.count*d.unit);break;
 case 'degree-read':expected=String(d.difference?Math.abs(d.angle-90):d.angle);break;
 case 'line-relation':{const candidates=d.pairs.map(([a,b],i)=>((Math.abs(a-b)%180)===(d.parallel?0:90))?i:-1).filter(i=>i>=0);assert.equal(candidates.length,1);expected=cardNames[candidates[0]];break;}
 case 'quadrilateral':{const ok=d.figures.map(({p},i)=>{const edges=p.map(([x,y],j)=>[p[(j+1)%4][0]-x,p[(j+1)%4][1]-y]);const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],len=a=>a[0]**2+a[1]**2,parallel=cross(edges[0],edges[2])===0&&cross(edges[1],edges[3])===0,equal=edges.every(e=>len(e)===len(edges[0]));return parallel&&(d.target==='rhombus'?equal:!equal)?i:-1;}).filter(i=>i>=0);assert.equal(ok.length,1);expected=cardNames[ok[0]];break;}
 case 'composite-area':{const outer=d.w*d.h,corner=d.cw*d.ch,blue=outer-corner;expected=String({outer,corner,blue,'double-blue':2*blue,'blue-minus-corner':blue-corner}[d.mode]);break;}
 case 'net-valid':{const matches=d.choices.map((p,i)=>independentlyFold(p)?i:-1).filter(i=>i>=0);assert.equal(matches.length,1);expected=cardNames[matches[0]];for(const p of d.choices)assert.equal(!!foldCube(p),!!independentlyFold(p));break;}
 case 'net-opposite':{const normals=independentlyFold(d.cells);assert.ok(normals);const normal=normals[d.face];const opposite=normals.findIndex(n=>n.every((v,i)=>v===-normal[i]));assert.ok(opposite>=0);expected=d.letters[opposite];break;}
 default:assert.fail(a.rule);}
 assert.equal(actual,expected,`${a.task}: ${q.text}`);
}
test('curriculum coverage is explicit, incomplete coverage blocks production v7',()=>{
 assert.equal(curriculum.curriculumVersion,'gdpt2018-kntt-2026');
 assert.equal(rows.length,759);assert.equal(new Set(rows.map(r=>r.topic)).size,rows.length);
 assert.equal(rows.filter(r=>r.status==='unmapped').length,20);
 assert.throws(assertReleaseReady,/BANK_CURRICULUM_INCOMPLETE/);
 assert.throws(()=>generateGradeBank(1,'medium'),/BANK_CURRICULUM_INCOMPLETE/);
 const missing=rows.find(r=>r.status==='missing');assert.throws(()=>generateTopic({...missing,topicId:missing.topic,level:'medium'}),/BANK_TOPIC_NOT_IMPLEMENTED/);
 const unmapped=rows.find(r=>r.status==='unmapped');assert.throws(()=>generateTopic({...unmapped,topicId:unmapped.topic,level:'medium'}),/BANK_UNMAPPED_TOPIC/);
});
test('all implemented topic-level groups contain 32 unique questions and exactly eight A/B/C/D answers',()=>{
 const ids=new Set();
 for(const row of implemented)for(const level of LEVELS){const qs=bank(row,level);assert.equal(qs.length,QUESTIONS_PER_TOPIC);assert.equal(new Set(qs.map(questionContentKey)).size,qs.length);
  const positions=[0,0,0,0];for(const q of qs){assert.ok(Number.isSafeInteger(q.id));assert.ok(!ids.has(q.id),`duplicate ${q.id}`);ids.add(q.id);assert.equal(q.topic,row.topic);assert.equal(q.category,row.topic);assert.equal(q.semester,row.semester);assert.equal(q.subject,row.subject);assert.ok(q.explanation);assert.equal(new Set(q.options).size,4);positions[q.correct]++;}
  assert.deepEqual(positions,[8,8,8,8]);
 }
});
test('same fixed seed reproduces every implemented topic-level group byte for byte',()=>{for(const row of implemented)for(const level of LEVELS)assert.deepEqual(generateTopic({...row,topicId:row.topic,level}),bank(row,level));});
test('all math answers independently verified, grade 1 within 0–100 without fractions or multiplication/division',()=>{
 for(const row of implemented.filter(r=>r.subject===0||r.subject===2))for(const level of LEVELS)for(const q of bank(row,level)){
  const actual=q.options[q.correct];
  if(row.grade===1){assert.doesNotMatch(q.text,/×|÷|\d\s*\/\s*\d/);for(const n of q.text.match(/\d+/g)||[])assert.ok(Number(n)<=100,q.text);}
  if(q.audit.kind==='priority-math'){
   const n=Number(actual.replace(',','.'));assert.ok(Number.isFinite(n));assert.ok(Math.abs(n*q.audit.scale-independentlyCalculate(q.audit.expr))<1e-7,q.text);continue;
  }
  if(q.audit.kind==='geometry-choice'){
   verifyGeometry(q);continue;
  }
  if(q.audit.kind==='spatial-choice'){
   const {rule,values:v}=q.audit;
   if(rule==='position')assert.equal(actual,v.cells[v.idx],q.text);
   else if(rule==='shape-card')assert.equal(actual,v.optionsAreNames?v.names[v.idx]:v.labels[v.idx],q.text);
   else if(rule==='shape-pair')assert.equal(actual,`${v.labels[v.idx]} / ${v.labels[v.j]}`,q.text);
   else if(rule==='chance-certain'||rule==='chance-impossible'){const i=v.col.indexOf(actual);assert.ok(i>=0);assert.equal(v.counts[i],rule==='chance-certain'?v.counts.reduce((a,b)=>a+b):0);}
   else if(rule==='chance-missing-count')assert.equal(Number(actual),v.counts[v.missing],q.text);
   else if(rule==='chance-possible-pair'){const possible=v.pairs.filter(pair=>pair.every(i=>v.counts[i]>0));assert.equal(possible.length,1);assert.equal(actual,possible[0].map(i=>v.col[i]).join(' / '),q.text);}
   else if(rule==='chance-remove-target')assert.ok(actual.endsWith(v.col[v.target]+' balls')||actual.endsWith(v.col[v.target]),q.text);
   else if(rule==='chance-keep-target')assert.ok(actual.endsWith(v.col[v.target]),q.text);
   else if(rule==='angle-value'||rule==='angle-class'||rule==='angle-range'){
    const cls=x=>x<90?0:x===90?1:x<180?2:3;
    if(rule==='angle-value')assert.equal(cls(Number(actual.replace('°',''))),v.targetClass,q.text);
    else if(rule==='angle-class')assert.equal(actual,v.classes[cls(v.x)],q.text);
    else {const x=Number(actual.replace('°',''));assert.equal(cls(x),v.type,q.text);assert.ok(v.form?x<v.limit:x>v.limit);}
   }else if(rule==='calculator-sequence')assert.equal(actual,v.expected,q.text);else assert.fail(rule);
   continue;
  }
  if(q.audit.kind==='concept-choice'){
   const {rule,values:v}=q.audit;
   if(rule==='decimal-rank'){const sorted=[...v.vals].sort((a,b)=>a-b);assert.equal(actual,v.displays[v.vals.indexOf(sorted[v.rank])],q.text);assert.ok(Math.abs(Number(actual.replace(',','.'))*1000-sorted[v.rank])<1e-8,q.text);}
   else if(rule==='roman-value'||rule==='roman-rank'){const roman=n=>{let out='';for(const [value,label] of [[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(n>=value){out+=label;n-=value;}return out;};assert.equal(actual,roman(rule==='roman-value'?v.target:[...v.vals].sort((a,b)=>a-b)[v.rank]),q.text);}
   else assert.fail(rule);
   continue;
  }
  if(q.audit.kind==='priority-choice'){
   const a=q.audit;
   if(a.rule==='rank')assert.equal(Number(actual),[...a.values].sort((a,b)=>a-b)[a.rank],q.text);
   else if(a.rule==='parity-range')assert.deepEqual(a.values.filter(v=>v>a.min&&v<a.max&&v%2===a.parity),[Number(actual)],q.text);
   else if(a.rule==='weekday')assert.equal(actual,a.days[(a.start+a.offset)%7],q.text);
   else assert.fail(a.rule);
   continue;
  }
  if(q.audit.kind==='measurement-choice'){
   const {rule,values:v}=q.audit;
   if(rule==='weekday-offset')assert.equal(actual,v.days[((v.day+v.offset)%7+7)%7],q.text);
   else if(rule==='clock-format')assert.equal(actual,v.wholeHour?(v.english?`${v.h} o’clock`:`${v.h} giờ`):`${v.h}:${String(v.minutes).padStart(2,'0')}`,q.text);
   else if(rule==='clock-duration')assert.equal(actual,String(v.end-v.start),q.text);
   else if(rule==='clock-order')assert.equal(actual,v.names[[0,1,2,3].sort((a,b)=>v.vals[a]-v.vals[b])[v.rank]],q.text);
   else if(rule==='length-rank')assert.equal(actual,'ABCD'[[0,1,2,3].sort((a,b)=>v.lengths[a]-v.lengths[b])[v.rank]],q.text);
   else assert.fail(rule);
   continue;
  }
  if(q.audit.kind==='core-choice'){
   const a=q.audit,v=a.values;
   if(v.kind==='name')assert.equal(actual,v.names[v.index],q.text);
   else {const matches=a.choices.filter((c,i)=>{const [x,y,z]=v.eqValues[i];assert.equal(z,v.op==='+'?x+y:v.op==='-'?x-y:v.op==='×'?x*y:x/y);return v.indices.every((k,j)=>v.eqValues[i][k]===v.expected[j]);});assert.deepEqual(matches,[actual],q.text);}
   continue;
  }
  const answer=expected(q);
  if(Array.isArray(answer)){assert.ok(equal(asFraction(actual),answer),q.text);const vals=q.options.map(asFraction);for(let i=0;i<vals.length;i++)for(let j=0;j<i;j++)assert.ok(!equal(vals[i],vals[j]),q.text);}
  else if(answer!=='checked-pair') assert.equal(Number(actual),answer,q.text);
  if(row.grade===1){assert.doesNotMatch(q.text,/×|÷|\d\s*\/\s*\d/);for(const n of q.text.match(/\d+/g)||[])assert.ok(Number(n)<=100,q.text);for(const v of q.options)assert.ok(Number(v)>=0&&Number(v)<=100,q.text);}
 }
});
test('implemented topic families have at least six distinct task forms across difficulty levels',()=>{
 for(const row of implemented){const forms=new Set(LEVELS.flatMap(level=>bank(row,level).map(q=>q.audit.form??q.audit.task)));if(row.subject===1&&row.grade<=2){assert.ok(forms.size>0&&[...forms].every(f=>/listen/.test(f)));}else assert.ok(forms.size>=6,`${row.topic}: ${[...forms]}`);}
});

test('language drafts: no repeated semantic task keys, correct direct mappings and contextual form choices',()=>{
 let checked=0,grammar=0;
 const cls=['danh từ','động từ','tính từ','không thuộc ba loại trên'];
 const functions=['gọi tên sự vật','chỉ hoạt động','chỉ đặc điểm','chỉ thời điểm hoặc sự tiếp diễn'];
 const words=r=>[r[3],r[2],r[4],r[1]];
 for(const row of implemented.filter(r=>r.subject===1||r.subject===3))for(const level of LEVELS){
  const qs=bank(row,level);
  assert.equal(new Set(qs.map(q=>q.audit.semanticKey)).size,qs.length);
  for(const q of qs){const a=q.audit,actual=q.options[q.correct];let expected;
   if(a.kind==='early-english'){
     const [x]=a.rows;
     assert.ok(q.speech&&q.speech.fallbackText,q.text);
     assert.doesNotMatch(q.text,/_/);
     assert.ok(q.options.every(o=>!(/^[a-z]\s*\/\s*[a-z]$/i.test(o))));
     expected=q.speech.readOptions?x[0]:x[2];
     if(!q.speech.readOptions){
       assert.ok(q.options.every(o=>a.rows.some(row=>row[2]===o&&o)));
       assert.equal(new Set(q.options).size,4);
       assert.equal(q.speech.segments.at(-1).lang,'en-US');
     }
    }else if(a.kind==='english'){
    const [v,w]=a.values,[p,n]=a.people,[c,d]=a.clues;
    switch(a.form){case 'meaning':case 'cloze':case 'missing-information':expected=v;break;case 'definition':case 'reply-to-clue':case 'read-and-match':expected=c;break;case 'identify-swap':expected=`${n}; ${p}`;break;case 'two-missing-replies':expected=`${v}; ${w}`;break;case 'verify-paired-clues':expected=`${c}; ${d}`;break;case 'grammar-in-context':{
     grammar++;const modal={'en-g4-u05':'can','en-g5-u14':'should','en-g5-u12':'will','en-g5-u20':'will'}[row.topic];
     if(modal)expected=`${p} ${modal} ${v.replace(/\bmy\b/g,'their')}${row.topic==='en-g5-u12'?' at Tet':row.topic==='en-g5-u20'?' this summer':''}.`;
     else if(row.topic==='en-g3-u18')expected=`${p} is ${v}.`;
     else if(row.topic==='en-g5-u09')expected=`${p} ${v} yesterday.`;
     else if(row.topic==='en-g5-u05')expected=`${p} would like to be ${v}.`;
     else if(row.topic==='en-g3-u08')expected=`${p} has ${v}.`;
     assert.ok(expected);break;}
    }
    }else if(a.kind==='vietnamese-reading'){
    const [who,where,goal,problem,action,outcome]=a.story;
    for(const fragment of [who,where,goal,problem,action,outcome])assert.ok(q.text.toLocaleLowerCase('vi').includes(fragment.toLocaleLowerCase('vi')),q.text);
    switch(a.form){case 'reading-goal':expected=goal;break;case 'reading-action':expected=action;break;case 'reading-sequence':expected=`${problem} → ${action}`;break;case 'reading-cause':expected=problem;break;case 'reading-evidence':expected=`${action} → ${outcome}`;break;case 'reading-summary':expected=`${goal} → ${action}`;break;default:assert.fail(a.form);}
   }else if(a.form.startsWith('class-')){
    const [x,y,z]=a.rows.map(words),k=a.classIndex,[j,h,m]=a.indices;
    switch(a.form){case 'class-identify':case 'class-cloze':expected=x[k];break;case 'class-classify':expected=cls[k];break;case 'class-function':expected=functions[k];break;case 'class-pair':case 'class-two-cloze':expected=[x[k],y[k]].join(' / ');break;case 'class-match':expected=[cls[k],cls[j]].join(' / ');break;case 'class-mistake':expected=x[j];break;case 'class-three-contexts':expected=[x[k],y[k],z[k]].join(' / ');break;case 'class-three-labels':expected=[cls[k],cls[j],cls[h]].join(' / ');break;case 'class-edit-pairs':expected=[x[k],y[k],z[j]].join(' / ');break;case 'class-contrast':expected=[x[j],y[h],z[m]].join(' / ');break;}
   }else if(a.form.startsWith('synonym-')){
    const [[x,y,p],b,c]=a.rows;const fill=(s,v)=>s.replace('____',v);
    switch(a.form){case 'synonym-word':case 'synonym-cloze':case 'synonym-correction':expected=y;break;case 'synonym-reverse':expected=x;break;case 'synonym-pair':case 'synonym-matched':expected=[x,y].join(' / ');break;case 'synonym-rewrite':expected=fill(p,y);break;case 'synonym-two-pairs':expected=[y,b[1]].join(' / ');break;case 'synonym-three-pairs':expected=[y,b[1],c[1]].join(' / ');break;case 'synonym-preserve-both':expected=[fill(p,y),fill(b[2],b[1])].join(' / ');break;case 'synonym-find-bad':expected=b[1];break;case 'synonym-both-contexts':expected=[x,b[0]].join(' / ');break;}
   }
   if(expected!==undefined){assert.equal(actual,expected,q.text);checked++;}
   if(a.form.includes('cloze')||a.form==='two-missing-replies')assert.match(q.text,/____/);
  }
 }
 assert.ok(checked>2500,`only ${checked} mappings`);assert.ok(grammar>0);
});

test('new integer/fraction topics enforce task-specific difficulty and reading uses distinct original passages',()=>{
 for(const row of implemented){
  const groups=LEVELS.map(level=>bank(row,level));
  const first=groups[0][0].audit;
  if(first.kind==='integer-structure'){
   assert.ok(groups[2].every(q=>q.audit.reasoning===3));
   if(row.topic.includes('round100')){
    assert.ok(groups[0].every(q=>Math.floor(q.audit.values[0]/(q.audit.values[1]/10))%10!==5));
    assert.ok(groups[1].every(q=>{const [n,p]=q.audit.values;return Math.abs(n%p-p/2)<=1;}));
    assert.ok(groups[2].every(q=>q.audit.task==='round-inverse'||q.audit.task==='round-upper-bound'));
   }
  }
  if(first.kind==='fraction-concept'&&row.topic.endsWith('fraccompare4')){
   assert.ok(groups[0].every(q=>new Set(q.audit.values.map(v=>v[1])).size===1));
   assert.ok(groups[1].every(q=>new Set(q.audit.values.map(v=>v[1])).size>=2));
   assert.ok(groups[2].every(q=>q.audit.task.includes('second-')));
  }
  if(first.kind==='vietnamese-reading'){
   for(const questions of groups)assert.equal(new Set(questions.map(q=>JSON.stringify(q.audit.story))).size,16);
   assert.ok(groups[0].every(q=>['reading-goal','reading-action'].includes(q.audit.form)));
   assert.ok(groups[1].every(q=>['reading-sequence','reading-cause'].includes(q.audit.form)));
   assert.ok(groups[2].every(q=>['reading-evidence','reading-summary'].includes(q.audit.form)));
  }
 }
});

test('new curriculum handlers work across independent seeds, preserve grade limits and genuine inverse task forms',()=>{
 const early=implemented.filter(r=>r.subject===1&&r.grade<=2);
 assert.equal(early.length,32);
 const mathSuffixes=new Set(['addsub10','difference','wordadd20','worddiff20','findadd3','mulintro2','table2mul','table5mul','divintro2','findmul3','times3','reduce3','ratio3','remainder3','partsadd','mulparts2','divparts2','word2step3','word3step4','expression3','variable4','pow10int4','addproperties4','mulproperties4','distribute4','cm1','length1','weekday1','hour1','clock2','clock3','kg2','liter2']);
 const newly=implemented.filter(r=>r.subject===0||r.subject===2).filter(r=>mathSuffixes.has(r.topic.split('-').at(-1)));
 assert.equal(newly.length,74);
 for(const row of [...newly,...early])for(const level of LEVELS){
  for(const seed of ['qa-2026-1','qa-2026-2','qa-2026-3']){
   const qs=generateTopic({...row,topicId:row.topic,level,seed});assert.equal(qs.length,32);assert.equal(new Set(qs.map(questionContentKey)).size,32);const counts=[0,0,0,0];
   for(const q of qs){counts[q.correct]++;const a=q.audit;const answer=q.options[q.correct];assert.equal(new Set(q.options).size,4);
    if(a.kind==='core-math'||a.kind==='measurement')assert.equal(Number(answer),independentlyCalculate(a.expr),q.text);
    if(row.grade===1&&row.subject!==1){assert.doesNotMatch(q.text,/×|÷|\d\s*\/\s*\d/);for(const v of [q.text,...q.options])for(const n of v.match(/\d+/g)||[])assert.ok(Number(n)<=100,q.text);}
    if(row.topic.endsWith('table2mul')||row.topic.endsWith('table5mul')){const max=row.topic.endsWith('table2mul')?20:50;assert.ok(q.options.every(v=>Number(v)<=max));}
    if(row.topic.endsWith('remainder3')&&level!=='medium'){const e=a.expr;const node=e[0]==='-'?e[2]:e;assert.ok(node[1]<=100);if(node[0]==='%')assert.ok(independentlyCalculate(node)<node[2]);}
    if(row.topic.endsWith('hour1')){assert.doesNotMatch(q.text,/\b(?:[1-5][0-9]|[1-9])\s*phút\b|:\s*(?!00)\d{2}/u);if(a.rule==='clock-format')assert.equal(a.values.minutes,0);}
    if(row.topic.endsWith('cm1')&&level==='very-hard'){const [,end,start]=a.expr;assert.ok(end%10>=start%10,q.text);}
    if(row.topic.endsWith('word2step3')&&level==='very-hard')assert.ok(['two-step-find-other-after-gift','two-step-find-first-gift','two-step-find-box-size'].includes(a.task));
     if(row.topic.endsWith('word2step3')||row.topic.endsWith('word3step4')){
      const boxCount=q.text.match(/(?:^|\s)(\d+)\s+(?:hộp|boxes)\b/iu);
      if(boxCount)assert.ok(Number(boxCount[1])>=2,'Single-box multiplication is not a meaningful multi-step task: '+q.text);
      assert.doesNotMatch(q.text,/Có 1 hộp,\s*mỗi hộp|trong 1 hộp đầu/iu);
     }
    if(a.kind==='early-english'){assert.ok(a.rows.every(row=>row.length===3));assert.doesNotMatch(q.text,/\b(?:grammar|tense|conjugate)\b|ngữ pháp|chia động từ/iu);}
   }
   assert.deepEqual(counts,[8,8,8,8]);
  }
 }
});


test('Arithmetic distractors carry explicit error reasons and do not repeat adjacent slips',()=>{
  let checked=0;
  for(const row of implemented.filter(r=>r.subject===0||r.subject===2))for(const level of LEVELS)for(const q of bank(row,level)){
    const a=q.audit,answer=Number(q.options[q.correct]);
    if(!['arithmetic','multiplicative'].includes(a.kind)||a.task?.startsWith('division-role-'))continue;
    assert.ok(Array.isArray(a.distractorReasons),q.text);
    const wrong=q.options.filter((_,i)=>i!==q.correct);
    assert.deepEqual(a.distractorReasons.map(x=>x.value).sort(),wrong.slice().sort(),q.text);
    assert.ok(a.distractorReasons.every(x=>typeof x.reason==='string'&&x.reason.length>5));
    assert.ok(wrong.filter(v=>Math.abs(Number(v)-answer)===1).length<=1,q.text);
    if(a.distractorConstraints.sameDigitsFeasible)assert.ok(wrong.every(v=>String(v).length===String(answer).length),q.text);
    if(a.distractorConstraints.lastDigitFeasible)assert.ok(wrong.filter(v=>Number(v)%10===answer%10).length>=2,q.text);
    checked++;
  }
  assert.ok(checked>1000);
});
test('Every math topic supplies 30 mental questions at each difficulty',()=>{
  for(const row of implemented.filter(r=>r.subject===0||r.subject===2))for(const level of LEVELS){
    const qs=bank(row,level);
    assert.ok(qs.every(q=>['mental','paper'].includes(q.effort)),row.topic);
    assert.ok(qs.filter(q=>q.effort==='mental').length>=30,row.topic+'/'+level);
  }
});
test('45 priority banks cover all 572 topics without duplicate content, across four seeds',()=>{
 const priority=rows.filter(r=>r.subject!==3);assert.equal(priority.length,572);assert.ok(priority.every(r=>r.status==='implemented'));
 assert.throws(()=>generatePriorityPreviewBank(1,'medium',3),/BANK_SUBJECT_NOT_IN_PRIORITY/);
 for(const seed of [curriculum.curriculumVersion,'qa-priority-1','qa-priority-2','qa-priority-3']){
  let count=0,visual=0;const ids=new Set(),english=new Map();
  for(const subject of [0,1,2])for(let grade=1;grade<=5;grade++)for(const level of LEVELS){
   const b=generatePriorityPreviewBank(grade,level,subject,{seed});const qs=b.questions;
   const expectedRows=priority.filter(r=>r.subject===subject&&r.grade===grade);
   assert.equal(qs.length,expectedRows.length*32);assert.equal(b.version,9);assert.equal(new Set(qs.map(questionContentKey)).size,qs.length);
   const groups=new Map();
   for(const q of qs){assert.ok(!ids.has(q.id));ids.add(q.id);assert.equal(q.subject,subject);assert.equal(q.topic,q.category);assert.equal(new Set(q.options).size,4);
    const g=groups.get(q.topic)??[0,0,0,0];g[q.correct]++;groups.set(q.topic,g);
    if(q.visual){visual++;renderDiagram(q.visual);if(q.audit.kind==='geometry-choice')verifyGeometry(q);else assert.equal(q.audit.kind,'priority-math');}
    if(q.audit.kind==='priority-math')assert.ok(Math.abs(Number(q.options[q.correct].replace(',','.'))*q.audit.scale-independentlyCalculate(q.audit.expr))<1e-7,q.text);
    if(grade===1&&subject!==1){assert.doesNotMatch(q.text,/×|÷|\d\s*\/\s*\d/);for(const v of [q.text,...q.options])for(const n of v.match(/\d+/g)||[])assert.ok(Number(n)<=100,q.text);}
   }
   assert.equal(groups.size,expectedRows.length);for(const row of expectedRows)assert.deepEqual(groups.get(row.topic),[8,8,8,8]);
   if(subject===1&&(grade===1||grade===5))english.set(`${grade}/${level}`,new Set(qs.map(q=>q.text.normalize('NFC').trim().replace(/\s+/gu,' '))));
   count+=qs.length;
  }
  for(const level of LEVELS){const a=english.get(`1/${level}`),b=english.get(`5/${level}`);assert.ok([...a].filter(t=>b.has(t)).length/a.size<0.05);}
  assert.equal(count,54912);assert.equal(visual,3072);
 }
});
