import {ORIGIN,routesFromSitemap,validatePage,validateRegistry,inspectHtml,isNoindex,fail} from './seo-core.mjs';
// Read-only production check: no credentials, no API calls, no mutation.
async function get(path){
  const response=await fetch(ORIGIN+path,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'MonsterMath-SEO-Audit/1.0'}});
  return {status:response.status,headers:response.headers,body:await response.text()};
}
const expectedRevision=process.env.SEO_EXPECTED_REVISION;
const home=await get('/');
if(home.status!==200) fail('SEO_HTTP_HOME',home.status);
const homeRevision=inspectHtml(home.body).revision;
if(expectedRevision && homeRevision!==expectedRevision){
  console.error('SEO_REVISION_NOT_DEPLOYED: expected '+expectedRevision+', got '+(homeRevision??'missing'));
  process.exit(75);
}
const sitemap=await get('/sitemap.xml');
if(sitemap.status!==200) fail('SEO_HTTP_SITEMAP',sitemap.status);
const routes=routesFromSitemap(sitemap.body),entries=[],errors=[],revisions=new Set();
for(const route of routes){
  try{
    const r=route==='/'?home:await get(route);
    if(r.status!==200) fail('SEO_HTTP_STATUS',route+' '+r.status);
    if(!r.headers.get('content-type')?.includes('text/html')) fail('SEO_HTTP_TYPE',route);
    if(isNoindex(r.headers.get('x-robots-tag'))) fail('SEO_HTTP_NOINDEX',route);
    entries.push(validatePage(r.body,route));
    if(!/data-mm-seo\b/.test(r.body)) fail('SEO_SCHEMA_MISSING',route);
    const revision=inspectHtml(r.body).revision;
    if(revision) revisions.add(revision); else fail('SEO_REVISION_MISSING',route);
    console.log('PASS',route);
  }catch(e){errors.push(e.message);console.error('FAIL',e.message);}
}
try{validateRegistry(entries);}catch(e){errors.push(e.message);}
const game=await get('/choi/');
if(game.status!==200||!isNoindex(inspectHtml(game.body).robots)) errors.push('SEO_GAME_NOINDEX');
const missing=await get('/seo-audit-nonexistent-7f0d2bc3/');
if(missing.status!==404) errors.push('SEO_SOFT_404: '+missing.status);
const robots=await get('/robots.txt');
if(robots.status!==200||!robots.body.includes('Sitemap: '+ORIGIN+'/sitemap.xml')) errors.push('SEO_ROBOTS');
if(revisions.size!==1) errors.push('SEO_REVISION_INCONSISTENT: '+[...revisions].join(','));
console.log(JSON.stringify({routes:routes.length,errors,revisions:[...revisions]},null,2));
if(errors.length) process.exitCode=1;
