import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeCatalog, chooseExamSelect } from '../src/fermat-catalog.mjs';
const snapshot=JSON.parse(await readFile(new URL('../data/fermat-catalog.json',import.meta.url),'utf8'));
test('Snapshot preserves all 31 observed Fermat contest IDs and labels',()=>{
  assert.equal(snapshot.verifiedOn,'2026-12-02');
  assert.equal(snapshot.exams.length,31);
  assert.equal(new Set(snapshot.exams.map(e=>e.id)).size,31);
  assert.deepEqual(normalizeCatalog(snapshot.exams),snapshot.exams);
  assert.equal(snapshot.exams.find(e=>e.id==='590').name,'TIMO 2026-2027');
  assert.equal(snapshot.exams.find(e=>e.id==='572').name,'HKIMO 2026');
  assert.equal(snapshot.exams.find(e=>e.id==='588').name,'HKIMO 2026 - VQT');
});
test('Observed ki-thi selector takes priority over legacy and anchored selects',()=>{
  const official={id:'',name:'ki-thi',exams:[{id:'0',name:'Chọn kỳ thi'},...snapshot.exams]};
  const legacy={id:'thi',name:'thi',exams:[{id:'999',name:'Synthetic legacy fixture'}]};
  const unrelated={id:'other',name:'year',exams:[{id:'590',name:'Unrelated'}]};
  assert.deepEqual(chooseExamSelect([unrelated,legacy,official],snapshot.exams),snapshot.exams);
  assert.deepEqual(chooseExamSelect([unrelated],snapshot.exams),[]);
  assert.deepEqual(chooseExamSelect([legacy],snapshot.exams),legacy.exams);
  assert.deepEqual(chooseExamSelect([{...official,name:'renamed'}],snapshot.exams),snapshot.exams);
  assert.deepEqual(chooseExamSelect([official,{...official,exams:[{id:'0',name:'Chọn kỳ thi'}]}],snapshot.exams),[]);
  assert.deepEqual(chooseExamSelect([{...official,exams:[{id:'0',name:'Chọn kỳ thi'}]},legacy],snapshot.exams),[]);
});
test('Invalid and conflicting IDs are rejected',()=>{
  assert.deepEqual(normalizeCatalog([{id:'590',name:'One'},{id:'590',name:'Two'}]),[]);
  assert.deepEqual(normalizeCatalog([{id:'0',name:'Chọn kỳ thi'},{id:'not-id',name:'Bad'},{id:'12',name:'<script>'}]),[]);
});
