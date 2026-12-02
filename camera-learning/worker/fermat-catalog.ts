// Public exam metadata only. No personal lookup request passes through this Worker.
import snapshot from '../data/fermat-catalog.json';
import { chooseExamSelect, normalizeCatalog } from '../src/fermat-catalog.mjs';
const SOURCE = snapshot.source;
const CACHE_KEY = 'https://hoc.linhsumi.io.vn/api/exams/fermat/catalog?schema=2';
type Exam = { id: string; name: string };
type Group = { id: string; name: string; exams: Exam[] };
export async function parseCatalog(html: string): Promise<Exam[]> {
  const groups: Group[] = [];
  let group: Group | null = null;
  let option: { id:string; text:string; disabled:boolean } | null = null;
  const finishOption=()=>{
    if(group && option && !option.disabled) group.exams.push({id:option.id,name:option.text});
    option=null;
  };
  const finishGroup=()=>{
    finishOption();
    if(group) groups.push(group);
    group=null;
  };
  const rewriter=new HTMLRewriter()
    .on('select',{
      element(el){
        finishGroup();
        if(el.hasAttribute('disabled')) return;
        const entry={id:el.getAttribute('id')||'',name:el.getAttribute('name')||'',exams:[] as Exam[]};
        group=entry;
        el.onEndTag(()=>{if(group===entry) finishGroup();});
      }
    })
    .on('select option',{
      element(el){
        finishOption();
        if(!group)return;
        const entry={id:el.getAttribute('value')||'',text:'',disabled:el.hasAttribute('disabled')};
        option=entry;
        el.onEndTag(()=>{if(option===entry)finishOption();});
      },
      text(chunk){if(option && option.text.length<=240)option.text+=chunk.text;}
    });
  await rewriter.transform(new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}})).arrayBuffer();
  finishGroup();
  return chooseExamSelect(groups,snapshot.exams);
}
function response(exams: Exam[], status: 'live'|'snapshot') {
  return new Response(JSON.stringify({exams,source:SOURCE,status,verifiedOn:status==='live'?new Date().toISOString().slice(0,10):snapshot.verifiedOn}),{
    headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':status==='live'?'public, max-age=600':'public, max-age=60','X-Content-Type-Options':'nosniff'}
  });
}
export async function fermatCatalog(): Promise<Response> {
  const key=new Request(CACHE_KEY);
  const cache=caches.default;
  const hit=await cache.match(key).catch(()=>undefined);
  if(hit)return hit;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8000);
  let result: Response;
  try {
    const upstream=await fetch(SOURCE,{method:'GET',redirect:'error',signal:controller.signal,headers:{Accept:'text/html'}});
    if(!upstream.ok || !upstream.headers.get('content-type')?.includes('text/html'))throw Error('catalog unavailable');
    const reader=upstream.body?.getReader();
    if(!reader)throw Error('catalog empty');
    let size=0,html='';
    const decoder=new TextDecoder();
    try{
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>3000000)throw Error('catalog too large');html+=decoder.decode(value,{stream:true});}
      html+=decoder.decode();
    }finally{await reader.cancel().catch(()=>{});}
    const exams=await parseCatalog(html);
    if(!exams.length)throw Error('catalog selector mismatch');
    result=response(exams,'live');
  }catch{
    // A verified, dated partial snapshot is better than guessed IDs or an empty form.
    result=response(normalizeCatalog(snapshot.exams),'snapshot');
  }finally{clearTimeout(timer);}
  await cache.put(key,result.clone()).catch(()=>{});
  return result;
}
