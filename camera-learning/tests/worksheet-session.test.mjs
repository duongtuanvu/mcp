import test from 'node:test';
import assert from 'node:assert/strict';
import {worksheetSession,updateWorksheetSession,gradeWorksheet} from '../src/practice-core.mjs';
const questions=[{id:'first',options:['A','B','C','D'],correct:2},{id:'second',options:['E','F','G','H'],correct:0}];
test('answers and review flags survive forward/back navigation without changing question order',()=>{
 const initial=worksheetSession(questions);
 let state=updateWorksheetSession(initial,{type:'answer',index:0,answer:2});
 state=updateWorksheetSession(state,{type:'flag',index:0});
 state=updateWorksheetSession(state,{type:'go',index:1});
 state=updateWorksheetSession(state,{type:'answer',index:1,answer:0});
 state=updateWorksheetSession(state,{type:'go',index:0});
 assert.deepEqual(state.answers,[2,0]);assert.deepEqual(state.flags,[0]);assert.equal(state.index,0);
 assert.deepEqual(state.questions,questions);assert.notEqual(state.questions,questions);
 assert.deepEqual(initial.answers,[null,null]);assert.deepEqual(initial.flags,[]);
 assert.equal(gradeWorksheet(state.questions,state.answers).correct,2);
 state=updateWorksheetSession(state,{type:'flag',index:0});assert.deepEqual(state.flags,[]);
});
test('submitting an incomplete worksheet locks answers but allows reviewing every question',()=>{
 let state=worksheetSession(questions);
 state=updateWorksheetSession(state,{type:'answer',index:0,answer:2});
 state=updateWorksheetSession(state,{type:'submit'});
 assert.equal(state.submitted,true);assert.equal(gradeWorksheet(state.questions,state.answers).answered,1);
 assert.equal(updateWorksheetSession(state,{type:'answer',index:1,answer:0}),state);
 assert.equal(updateWorksheetSession(state,{type:'flag',index:0}),state);
 state=updateWorksheetSession(state,{type:'go',index:1});assert.equal(state.index,1);assert.deepEqual(state.answers,[2,null]);
});
test('invalid navigation and answer events cannot corrupt an attempt; a new attempt starts clean',()=>{
 const state=worksheetSession(questions);
 for(const event of [{type:'go',index:-1},{type:'go',index:2},{type:'answer',index:0,answer:4},{type:'answer',index:0,answer:null},{type:'flag',index:0.5}])assert.equal(updateWorksheetSession(state,event),state);
 const empty=worksheetSession();assert.equal(updateWorksheetSession(empty,{type:'submit'}),empty);
 const fresh=worksheetSession(questions);assert.deepEqual(fresh.answers,[null,null]);assert.equal(fresh.submitted,false);
});
