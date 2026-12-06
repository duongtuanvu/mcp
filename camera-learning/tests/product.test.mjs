import test from 'node:test';
import assert from 'node:assert/strict';
import { activePlan,isProductAdmin } from '../src/product/entitlements.mjs';
import { buildLearningPlan } from '../src/product/learning-plan.mjs';
import { BANK_VERSION } from '../src/game/rules.mjs';
const now=Date.now(),profile={grade:3,subject:0,difficulty:'medium'};
const record={id:'fixture',createdAt:now-3600000,grade:3,subject:0,level:'medium',bankVersion:BANK_VERSION,method:1,correct:12,total:20,topics:[{key:'geometry',correct:2,total:8},{key:'reasoning',correct:2,total:4},{key:'word-problem',correct:8,total:8}]};
test('Learning is free regardless of historical entitlement; admin allowlist remains exact',()=>{
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 assert.equal(activePlan(null,now),'free');assert.equal(activePlan(now,now),'free');assert.equal(activePlan(now+1,now),'free');assert.equal(activePlan(String(now+1),now),'free');
 for(const config of [undefined,'','*',other,id+'x'])assert.equal(isProductAdmin(config,id),false);
 assert.equal(isProductAdmin(other+', '+id,id),true);
});
test('Personalization prioritizes weak topics only with current comparable evidence',()=>{
 const daily=buildLearningPlan(profile,[record],1,now);
 assert.equal(daily.tasks.length,1);assert.equal(daily.tasks[0].topic,'geometry');
 assert.equal(new URL(daily.tasks[0].href,'https://example.test').searchParams.get('topic'),'geometry');
 const weekly=buildLearningPlan(profile,[record],7,now);
 assert.deepEqual(weekly.tasks.map(t=>t.day),[1,2,3,4,5,6,7]);
 assert.deepEqual(weekly.tasks.filter(t=>t.kind==='rest').map(t=>t.day),[3,6]);
 assert.equal(weekly.tasks[6].kind,'reassess');
 assert.ok(weekly.tasks.some(t=>t.topic==='reasoning'));
 assert.equal(weekly.tasks[4].topic,null);
 for(const stale of [{...record,grade:2},{...record,subject:1},{...record,level:'hard'},{...record,bankVersion:BANK_VERSION+1},{...record,createdAt:now-31*86400000}]){
  assert.equal(buildLearningPlan(profile,[stale],1,now).tasks[0].kind,'assess');
 }
 const small={...record,correct:15,topics:[{key:'geometry',correct:0,total:3},{key:'reasoning',correct:15,total:17}]};
 assert.equal(buildLearningPlan(profile,[small],1,now).tasks[0].topic,null);
 assert.throws(()=>buildLearningPlan(profile,[],30,now));
});
