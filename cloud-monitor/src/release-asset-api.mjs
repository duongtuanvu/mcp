// Public read-only distribution of immutable signed release ZIPs from private R2.
// A client may resume with a single open-ended Range request. No user objects.
const RELEASE_PATH=/^\/updates\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.zip$/i;
export async function routeReleaseAsset(request,env,path){
  if(!path.startsWith('/updates/'))return null;
  if(request.method!=='GET'&&request.method!=='HEAD')
    return new Response(null,{status:405,headers:{allow:'GET, HEAD'}});
  const match=RELEASE_PATH.exec(path);
  if(!match)return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
  if(!env.UPDATE_RELEASES)return new Response('Unavailable',{status:503});
  const key='updates/stable/'+match[1].toLowerCase()+'.zip';
  const range=request.headers.get('range');
  const hasRange=range!==null&&request.method==='GET';
  // Deliberately reject multipart, suffix and arbitrarily large range values:
  // LinSuMi's downloader only requests bytes=<local partial length>-.
  const parsed=hasRange?/^bytes=(0|[1-9][0-9]{0,15})-$/.exec(range):null;
  const metadata=request.method==='HEAD'||hasRange
    ?await env.UPDATE_RELEASES.head(key):null;
  if((request.method==='HEAD'||hasRange)&&!metadata)
    return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
  if(hasRange&&(!parsed||!Number.isSafeInteger(Number(parsed[1]))||
      Number(parsed[1])>=metadata.size))
    return new Response(null,{status:416,headers:{
      'content-range':'bytes */'+metadata.size,'accept-ranges':'bytes',
      'cache-control':'no-store'}});
  const offset=hasRange?Number(parsed[1]):0;
  const object=request.method==='HEAD'?null:
    await env.UPDATE_RELEASES.get(key,hasRange?{range:{offset}}:undefined);
  if(request.method==='GET'&&!object)
    return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
  const fullSize=(metadata||object).size;
  if(!Number.isSafeInteger(fullSize)||fullSize<1||
      (object&&metadata&&object.size!==fullSize))
    return new Response('Release temporarily unavailable',{status:503,headers:{'cache-control':'no-store'}});
  const headers={
    'content-type':'application/zip',
    'content-length':String(fullSize-offset),
    'content-disposition':'attachment; filename="LinSuMi-Update.zip"',
    'cache-control':'public, max-age=3600, no-transform',
    'accept-ranges':'bytes',
    'x-content-type-options':'nosniff',
  };
  if(hasRange)headers['content-range']='bytes '+offset+'-'+(fullSize-1)+'/'+fullSize;
  return new Response(request.method==='HEAD'?null:object.body,{
    status:hasRange?206:200,headers,
  });
}
