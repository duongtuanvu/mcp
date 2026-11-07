import assert from 'node:assert/strict';
import test from 'node:test';
import { ProviderRouter,validateJobModel,defaultRuntimeForProvider } from '../lib/provider-router.mjs';
import { piUsage } from '../lib/pi-provider.mjs';

test('Default routing preserves Codex and Claude',()=>{
  assert.equal(defaultRuntimeForProvider('openai'),'codex');
  assert.equal(defaultRuntimeForProvider('anthropic'),'claude');
  assert.throws(()=>defaultRuntimeForProvider('google'),/PROVIDER_RUNTIME_UNSUPPORTED/);
});
test('Pi accepts all three providers with correct provider/model pairing',()=>{
  for(const [provider,model] of [['openai','gpt-6'],['anthropic','claude-sonnet-4-5'],['google','gemini-3.0-pro']])
    assert.doesNotThrow(()=>validateJobModel(provider,model,'pi'));
  assert.throws(()=>validateJobModel('google','claude-sonnet-4-5','pi'),/GEMINI_MODEL_UNSUPPORTED/);
  assert.throws(()=>validateJobModel('google','gemini-3.0-pro','codex'),/PROVIDER_RUNTIME_UNSUPPORTED/);
});
test('Explicit Pi routing never accidentally selects Codex',()=>{
  const codex={},claude={},pi={};
  const router=new ProviderRouter({codex,claude,pi});
  assert.equal(router.resolve('openai','gpt-6','pi'),pi);
  assert.equal(router.resolve('anthropic','claude-sonnet-4-5','pi'),pi);
  assert.equal(router.resolve('openai','gpt-6'),codex);
  assert.equal(router.resolve('anthropic','claude-sonnet-4-5'),claude);
});
test('Pi provider usage includes both cached and cache-creation input',()=>{
  assert.deepEqual(piUsage({input:20,output:8,cacheRead:5,cacheWrite:3}),{
    input_tokens:28,output_tokens:8,cached_input_tokens:5,cache_write_tokens:3
  });
});
