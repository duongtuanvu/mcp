// Public read-only distribution of *release* artifacts, never user uploads.
// The private R2 bucket's update prefix is isolated by a strict UUID route.
const RELEASE_PATH=/^\/updates\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.zip$/i;
export async function routeReleaseAsset(request,env,path){
  if(!path.startsWith('/updates/'))return null;
  if(request.method!=='GET'&&request.method!=='HEAD')
    return new Response(null,{status:405,headers:{allow:'GET, HEAD'}});
  const match=RELEASE_PATH.exec(path);
  if(!match)return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
  if(!env.UPDATE_RELEASES)return new Response('Unavailable',{status:503});
  const key='updates/stable/'+match[1].toLowerCase()+'.zip';
  const object=await env.UPDATE_RELEASES.get(key);
  if(!object)return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
  const headers={
    'content-type':'application/zip',
    'content-length':String(object.size),
    'content-disposition':'attachment; filename="LinSuMi-Update.zip"',
    'cache-control':'public, max-age=3600',
    'x-content-type-options':'nosniff',
  };
  return new Response(request.method==='HEAD'?null:object.body,{status:200,headers});
}
