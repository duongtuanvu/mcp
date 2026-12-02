// Public exam metadata only. No personal lookup request passes through this Worker.
const SOURCE = 'https://olympic.fermat.edu.vn/';
const CACHE_KEY = 'https://hoc.linhsumi.io.vn/api/exams/fermat/catalog?schema=1';

type Exam = { id: string; name: string };
export async function parseCatalog(html: string): Promise<Exam[]> {
  const exams = new Map<string,string>();
  let current: { id: string; text: string } | null = null;
  const selector = 'select[name="thi"] option, select#thi option';
  const rewrite = new HTMLRewriter().on(selector,{
    element(el) {
      const id = el.getAttribute('value') || '';
      const entry = {id,text:''};
      current = /^\d{1,9}$/.test(id) && !el.hasAttribute('disabled') ? entry : null;
      el.onEndTag(() => {
        if (current === entry) {
          const label=entry.text.replace(/\s+/g,' ').trim();
          if(label && label.length<=240) exams.set(entry.id,label);
          current=null;
        }
      });
    },
    text(chunk) { if(current && current.text.length<=240) current.text+=chunk.text; }
  });
  await rewrite.transform(new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}})).arrayBuffer();
  return [...exams].map(([id,name])=>({id,name}));
}
export async function fermatCatalog(): Promise<Response> {
  const key = new Request(CACHE_KEY);
  const cache = caches.default;
  const hit = await cache.match(key);
  if(hit) return hit;
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),8000);
  try {
    const response = await fetch(SOURCE,{method:'GET',redirect:'error',signal:controller.signal,headers:{Accept:'text/html'}});
    if(!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error('catalog unavailable');
    const reader=response.body?.getReader();
    if(!reader) throw Error('catalog empty');
    let size=0,html='';
    const decoder=new TextDecoder();
    try {
      for(;;){const {done,value}=await reader.read(); if(done)break; size+=value.byteLength;if(size>3000000)throw Error('catalog too large');html+=decoder.decode(value,{stream:true});}
      html+=decoder.decode();
    } finally { await reader.cancel().catch(()=>{}); }
    const exams=await parseCatalog(html);
    if(!exams.length) throw Error('catalog selector mismatch');
    const result=new Response(JSON.stringify({exams,source:SOURCE}),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=600','X-Content-Type-Options':'nosniff'}});
    await cache.put(key,result.clone()).catch(()=>{});
    return result;
  } catch {
    return new Response(JSON.stringify({error:'Chưa tải được danh sách kỳ thi từ Fermat.'}),{status:502,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
  } finally { clearTimeout(timer); }
}
