// Recover token usage already reported by the local Codex session journal.
// Codex SDK emits turn.completed usage only AFTER a complete turn; a cancelled
// turn can still have cumulative token_count events written by Codex itself.
// This is read-only and never launches, resumes or calls a model.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { usageSnapshot, usageCount } from './usage-tracker.mjs';

export async function readCodexSessionTotals(codexHome, threadId) {
  if (!codexHome || !/^[0-9a-f-]{36}$/i.test(String(threadId||''))) return null;
  const dates = [0,1,2].map(back => {
    const date = new Date(Date.now()-back*86400000);
    return [String(date.getUTCFullYear()),String(date.getUTCMonth()+1).padStart(2,'0'),
      String(date.getUTCDate()).padStart(2,'0')];
  });
  let found=null;
  for(const segments of dates) {
    const folder=path.join(codexHome,'sessions',...segments);
    const filenames=await fsp.readdir(folder).catch(()=>[]);
    found=filenames.find(name => name.endsWith('-'+threadId+'.jsonl'));
    if(found){ found=path.join(folder,found);break; }
  }
  if(!found)return null;
  let latest=null;
  const input=fs.createReadStream(found,{encoding:'utf8'});
  try {
    for await (const line of readline.createInterface({input,crlfDelay:Infinity})) {
      if(!line.includes('"token_count"')||line.length>200000)continue;
      try {
        const item=JSON.parse(line);
        if(item.type!=='event_msg'||item.payload?.type!=='token_count')continue;
        const raw=item.payload.info?.total_token_usage;
        const current=usageSnapshot(raw);
        if(current)latest=current;
      } catch { /* An incomplete last JSONL record is not token evidence. */ }
    }
  } finally { input.destroy(); }
  return latest;
}

export function reconcileSessionUsage({initialUsage,currentUsage,baseline,latest,resumed=false}) {
  const sdk=usageSnapshot(currentUsage);
  const start=usageSnapshot(initialUsage);
  const final=usageSnapshot(latest);
  if(!final || (resumed&&!usageSnapshot(baseline)))return sdk;
  const before=usageSnapshot(baseline);
  const merged={...(sdk||{})};
  let observed=false;
  for(const field of ['input_tokens','output_tokens','cached_input_tokens']) {
    const recorded=usageCount(final[field]);
    if(recorded===null)continue;
    const previous=usageCount(before?.[field])||0;
    if(recorded<previous)continue;
    const fromThisJob=(usageCount(start?.[field])||0)+(recorded-previous);
    merged[field]=Math.max(usageCount(merged[field])||0,fromThisJob);
    observed=true;
  }
  return observed?usageSnapshot(merged):sdk;
}
