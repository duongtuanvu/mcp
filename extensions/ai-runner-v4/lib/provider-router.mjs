import { CodexProvider } from './codex-provider.mjs';
import { ClaudeProvider } from './claude-provider.mjs';
import { PiProvider } from './pi-provider.mjs';

export function defaultRuntimeForProvider(provider) {
  if(provider==='openai')return 'codex';
  if(provider==='anthropic')return 'claude';
  throw Error('PROVIDER_RUNTIME_UNSUPPORTED');
}
export function validateJobModel(provider,model,runtime=null) {
  const execution=runtime||defaultRuntimeForProvider(provider);
  if(!['codex','claude','pi'].includes(execution)||!['openai','anthropic','google'].includes(provider))
    throw Error('PROVIDER_RUNTIME_UNSUPPORTED');
  if(execution==='codex'&&provider!=='openai'||execution==='claude'&&provider!=='anthropic')
    throw Error('PROVIDER_RUNTIME_UNSUPPORTED');
  if(typeof model!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(model))
    throw Error('UNSUPPORTED_JOB_MODEL');
  if(provider==='anthropic'&&!/^claude-/i.test(model))throw Error('CLAUDE_MODEL_UNSUPPORTED');
  if(provider==='google'&&!/^gemini-/i.test(model))throw Error('GEMINI_MODEL_UNSUPPORTED');
}
export class ProviderRouter {
  constructor({codex=new CodexProvider(),claude=new ClaudeProvider(),pi=new PiProvider()}={}) {
    this.providers={codex,claude,pi};
  }
  resolve(provider='openai',model=null,runtime=null){
    const execution=runtime||defaultRuntimeForProvider(provider);
    if(execution!=='codex'||model!==null)validateJobModel(provider,model,execution);
    if(!this.providers[execution])throw Error('PROVIDER_RUNTIME_UNSUPPORTED');
    return this.providers[execution];
  }
}
