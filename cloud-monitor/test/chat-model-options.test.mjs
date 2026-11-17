import test from 'node:test';
import assert from 'node:assert/strict';
import {selectableChatModels} from '../frontend/src/chat-model-options.mjs';

const catalog={
 providers:[
  {id:'openai',label:'ChatGPT',enabled:1},
  {id:'anthropic',label:'Claude',enabled:true},
  {id:'google',label:'Gemini',enabled:1},
  {id:'other',label:'Disabled Provider',enabled:0},
 ],
 models:[
  {provider:'openai',model:'gpt-6.1-sol',enabled:1,display_name:'GPT-6.1 Sol'},
  {provider:'anthropic',model:'claude-sonnet',enabled:true},
  {provider:'google',model:'gemini-3-pro',enabled:1},
  {provider:'openai',model:'gpt-disabled',enabled:0},
  {provider:'other',model:'model-not-available',enabled:1},
  {provider:'unknown',model:'unknown-model',enabled:1},
 ],
 piEnabled:false,
};
test('flat Chat list includes only enabled models on enabled providers',()=>{
 const models=selectableChatModels(catalog);
 assert.deepEqual(models.map(m=>[m.provider,m.model,m.providerLabel]),[
  ['openai','gpt-6.1-sol','ChatGPT'],
  ['anthropic','claude-sonnet','Claude'],
 ]);
});
test('Gemini appears only while Pi Runtime ON, preserving Google provider mapping',()=>{
 const on=selectableChatModels({...catalog,piEnabled:true});
 assert.deepEqual(on.map(m=>m.model),['gpt-6.1-sol','claude-sonnet','gemini-3-pro']);
 assert.equal(on.at(-1).provider,'google');
 assert.equal(selectableChatModels({...catalog,piEnabled:false}).some(m=>m.provider==='google'),false);
});
test('disabled provider remains hidden even with Pi ON',()=>{
 const off={...catalog,providers:catalog.providers.map(p=>p.id==='anthropic'?{...p,enabled:0}:p),piEnabled:true};
 assert.deepEqual(selectableChatModels(off).map(x=>x.model),['gpt-6.1-sol','gemini-3-pro']);
});
test('model IDs never infer provider; duplicates remain separate options',()=>{
 const modified={...catalog,models:[
  {provider:'openai',model:'shared-model',enabled:1},
  {provider:'anthropic',model:'shared-model',enabled:1},
 ]};
 const list=selectableChatModels(modified);
 assert.deepEqual(list.map(x=>x.provider+':'+x.model),['openai:shared-model','anthropic:shared-model']);
});
test('missing catalog and invalid collections fail closed',()=>{
 assert.deepEqual(selectableChatModels(null),[]);
 assert.deepEqual(selectableChatModels({providers:null,models:[{model:'m',provider:'openai',enabled:true}]}),[]);
 assert.deepEqual(selectableChatModels({providers:[{id:'openai',enabled:true}],models:null}),[]);
});
test('provider labels are attached to copies without modifying upstream catalog',()=>{
 const list=selectableChatModels(catalog);
 assert.equal(list[0].providerLabel,'ChatGPT');
 assert.equal(catalog.models[0].providerLabel,undefined);
 assert.equal(catalog.models[0].enabled,1);
});
