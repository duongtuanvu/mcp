import {readFile,writeFile,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {ORIGIN,NOINDEX_FILES,fail,routesFromSitemap,htmlFile,validatePage,validateRegistry,inspectHtml,isNoindex,enhancePage} from './seo-core.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)), dist=resolve(root,'dist');
const read=path=>readFile(resolve(dist,path),'utf8');
function revision(){
  for(const value of [process.env.WORKERS_CI_COMMIT_SHA,process.env.CF_PAGES_COMMIT_SHA,process.env.GITHUB_SHA])
    if(/^[a-f0-9]{40}$/i.test(value??'')) return value.toLowerCase();
  try { const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    return /^[a-f0-9]{40}$/i.test(sha)?sha.toLowerCase():null;
  } catch {return null;}
}
async function htmlFiles(dir,prefix=''){
  const result=[];
  for(const e of await readdir(dir,{withFileTypes:true})){
    const path=prefix+e.name;
    if(e.isDirectory()) result.push(...await htmlFiles(resolve(dir,e.name),path+'/'));
    else if(e.isFile()&&e.name.endsWith('.html')) result.push(path);
  }
  return result;
}
const xml=await read('sitemap.xml'), routes=routesFromSitemap(xml);
const allowed=new Set([...routes.map(htmlFile),...NOINDEX_FILES]);
for(const file of await htmlFiles(dist)) if(!allowed.has(file)) fail('SEO_UNREGISTERED_HTML',file);
const entries=[], originals=new Map();
for(const route of routes){
  const html=await read(htmlFile(route)); originals.set(route,html);
  entries.push(validatePage(html,route));
}
validateRegistry(entries);
for(const file of NOINDEX_FILES) if(!isNoindex(inspectHtml(await read(file)).robots)) fail('SEO_PRIVATE_INDEXABLE',file);
const robots=await read('robots.txt');
if(!robots.includes('Sitemap: '+ORIGIN+'/sitemap.xml')||!robots.includes('Disallow: /api/')||!robots.includes('Disallow: /admin')) fail('SEO_ROBOTS','sitemap or private rules missing');
const registry=new Map(entries.map(e=>[e.route,e])), sha=revision();
const output=entries.map(entry=>[htmlFile(entry.route),enhancePage(originals.get(entry.route),entry,registry,sha)]);
for(const [file,html] of output) await writeFile(resolve(dist,file),html,'utf8');
console.log('SEO_BUILD_OK:',entries.length,'indexable pages;',NOINDEX_FILES.length,'noindex; revision:',sha??'unavailable');
