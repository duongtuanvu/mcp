import { CodexProvider } from './codex-provider.mjs';
import { ClaudeProvider } from './claude-provider.mjs';

export function validateJobModel(provider, model) {
  if (!['openai', 'anthropic'].includes(provider)) throw Error('PROVIDER_RUNTIME_UNSUPPORTED');
  if (typeof model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(model)) throw Error('UNSUPPORTED_JOB_MODEL');
  if (provider === 'anthropic' && !/^claude-/i.test(model)) throw Error('CLAUDE_MODEL_UNSUPPORTED');
}

export class ProviderRouter {
  constructor({ codex = new CodexProvider(), claude = new ClaudeProvider() } = {}) {
    this.providers = { openai: codex, anthropic: claude };
  }
  resolve(provider = 'openai', model = null) {
    // Preserve the local Codex CLI default. Cloud jobs always carry a snapshot.
    if (provider !== 'openai' || model !== null) validateJobModel(provider, model);
    if (!this.providers[provider]) throw Error('PROVIDER_RUNTIME_UNSUPPORTED');
    return this.providers[provider];
  }
}
