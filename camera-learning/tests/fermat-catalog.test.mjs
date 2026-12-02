import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeCatalog, chooseExamSelect } from '../src/fermat-catalog.mjs';
const snapshot=JSON.parse(await readFile(new URL('../data/fermat-catalog.json',import.meta.url),'utf8'));
test('Dated fallback contains only confirmed public provider IDs',()=>{
  assert.equal(snapshot.verifiedOn,'2026-12-02');
  assert.deepEqual(normalizeCatalog(snapshot.exams),[{id:'590',name:'TIMO 2026-2027'},{id:'573',name:'ADEPT 2026'}]);
});
test('Choose exact select or confirmed ID/label pair, not unrelated dropdowns',()=>{
  const unrelated={id:'other',name:'year',exams:[{id:'590',name:'Unrelated'}]};
  const official={id:'changed',name:'exam',exams:[...snapshot.exams,{id:'999',name:'Synthetic exam fixture'}]};
  assert.deepEqual(chooseExamSelect([unrelated,official],snapshot.exams),official.exams);
  assert.deepEqual(chooseExamSelect([unrelated],snapshot.exams),[]);
  const named={id:'thi',name:'',exams:[{id:'987',name:'Synthetic new season fixture'}]};
  assert.deepEqual(chooseExamSelect([unrelated,named],snapshot.exams),named.exams);
  assert.deepEqual(chooseExamSelect([official,{...official,exams:snapshot.exams}],snapshot.exams),[]);
});
test('Invalid and conflicting IDs are rejected',()=>{
  assert.deepEqual(normalizeCatalog([{id:'590',name:'One'},{id:'590',name:'Two'}]),[]);
  assert.deepEqual(normalizeCatalog([{id:'0',name:'Chọn kỳ thi'},{id:'not-id',name:'Bad'},{id:'12',name:'<script>'}]),[]);
});
