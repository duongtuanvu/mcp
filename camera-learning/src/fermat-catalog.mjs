// Shared public metadata helpers. IDs are strings to preserve provider identifiers.
export function normalizeCatalog(entries) {
  if(!Array.isArray(entries) || entries.length>1000) return [];
  const seen=new Map();
  for(const item of entries){
    if(!item || typeof item.id!=='string' || !/^\d{1,9}$/.test(item.id) || item.id==='0' || typeof item.name!=='string') continue;
    const name=item.name.replace(/\s+/g,' ').trim();
    if(!name || name.length>240 || /[<>]/.test(name))continue;
    if(seen.has(item.id) && seen.get(item.id)!==name) return [];
    seen.set(item.id,name);
  }
  return [...seen].map(([id,name])=>({id,name}));
}
const labelKey = name => name.normalize('NFC').replace(/[–—]/g,'-').replace(/\s+/g,'').toUpperCase();
// Prefer the observed Fermat selector, then legacy selectors, then an exact ID/label anchor.
export function chooseExamSelect(groups, known) {
  const candidates=groups.map(group=>({...group,exams:normalizeCatalog(group.exams)}));
  // The actual Fermat form has name="ki-thi", not name="thi" (the POST key).
  const exact=candidates.filter(group=>group.name==='ki-thi');
  const legacy=candidates.filter(group=>group.name==='thi'||group.id==='thi');
  const anchored=candidates.filter(group=>group.exams.some(e=>known.some(k=>k.id===e.id && labelKey(k.name)===labelKey(e.name))));
  const matches=exact.length?exact:legacy.length?legacy:anchored;
  if(!matches.length||matches.some(group=>!group.exams.length))return [];
  const signature=exams=>JSON.stringify([...exams].sort((a,b)=>a.id.localeCompare(b.id)));
  if(matches.some(group=>signature(group.exams)!==signature(matches[0].exams))) return [];
  return matches[0].exams;
}
