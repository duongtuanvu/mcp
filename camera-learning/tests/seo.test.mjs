import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ORIGIN,routesFromSitemap,htmlFile,validatePage,validateRegistry,enhancePage,inspectHtml,isNoindex,optimizeHomepage} from '../scripts/seo-core.mjs';
const xml=paths=>'<urlset>'+paths.map(p=>'<url><loc>'+ORIGIN+p+'</loc></url>').join('')+'</urlset>';
const page=(route,title,description,heading=title)=>'<html lang="vi"><head><title>'+title+'</title><meta name="description" content="'+description+'"><link rel="canonical" href="'+ORIGIN+route+'"><meta property="og:title" content="'+title+'"><meta property="og:description" content="'+description+'"><meta property="og:url" content="'+ORIGIN+route+'"></head><body><main><h1>'+heading+'</h1></main></body></html>';
test('canonical sitemap routes, duplicates and query URLs',()=>{
 assert.deepEqual(routesFromSitemap(xml(['/','/kho-bai-tap/'])),['/','/kho-bai-tap/']);
 assert.throws(()=>routesFromSitemap(xml(['/','/'])),/SEO_SITEMAP_DUPLICATE/);
 assert.throws(()=>routesFromSitemap(xml(['/','/a/?q=1'])),/SEO_SITEMAP_URL/);
 assert.throws(()=>htmlFile('/../'),/SEO_ROUTE_INVALID/);
});
test('metadata consistency and index policy',()=>{
 const html=page('/','Monster Math','Học toán');
 assert.equal(validatePage(html,'/').title,'Monster Math');
 assert.throws(()=>validatePage(html.replace('</head>','<meta name="robots" content="noindex, follow"></head>'),'/'),/SEO_INDEX_BLOCKED/);
 assert.throws(()=>validatePage(html,'/a/'),/SEO_CANONICAL_MISMATCH/);
 assert.throws(()=>validateRegistry([{route:'/',title:'A',description:'B'},{route:'/a/',title:'a',description:'C'}]),/SEO_DUPLICATE_TITLE/);
 assert.equal(isNoindex('noindex, follow'),true);
});
test('visible breadcrumbs and escaped schema, revision, grade links',()=>{
 const routes=['/','/kho-bai-tap/','/kho-bai-tap/lop-1/','/kho-bai-tap/lop-2/'];
 const htmls=routes.map((r,i)=>page(r,'Tiêu đề '+i,'Mô tả '+i));
 const entries=routes.map((r,i)=>validatePage(htmls[i],r));
 const registry=new Map(entries.map(e=>[e.route,e]));
 const sha='a'.repeat(40),out=enhancePage(htmls[2],entries[2],registry,sha);
 assert.match(out,/aria-label="Đường dẫn"/);
 assert.match(out,/href="\/kho-bai-tap\/lop-2\/"/);
 assert.equal(inspectHtml(out).revision,sha);
 const raw=out.match(/<script type="application\/ld\+json" data-mm-seo>(.*?)<\/script>/s)[1];
 const graph=JSON.parse(raw)['@graph'];
 assert.equal(graph.find(x=>x['@type']==='BreadcrumbList').itemListElement.length,3);
 assert.throws(()=>enhancePage(out,entries[2],registry,sha),/SEO_ALREADY_ENHANCED/);
});


test('homepage fonts do not block rendering; responsive preload and image use the same candidates',async()=>{
  const input=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const output=optimizeHomepage(input);
  assert.match(output,/media="print" onload="this\.media='all'"/);
  assert.match(output,/<noscript><link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\//);
  const srcset=input.match(/\bsrcset="([^"]+)"/)[1],sizes=input.match(/\bsizes="([^"]+)"/)[1];
  assert.ok(output.includes('imagesrcset="'+srcset+'"'));
  assert.ok(output.includes('imagesizes="'+sizes+'"'));
  assert.equal((output.match(/rel="preload" as="image"/g)||[]).length,1);
  assert.throws(()=>optimizeHomepage(input.replace('class="hero-illustration"','class="other"')),/SEO_HOME_HERO/);
  for(const [width,max] of [[480,20000],[800,40000]]){
    const bytes=await readFile(new URL('../public/art/learning-adventure-'+width+'-v1.webp',import.meta.url));
    assert.ok(bytes.length<=max,'SEO_HERO_ASSET_BUDGET '+width);
    assert.equal(bytes.toString('ascii',0,4),'RIFF');
    assert.equal(bytes.toString('ascii',8,12),'WEBP');
  }
});
