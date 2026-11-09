#!/usr/bin/env python3
import hashlib,json,os,sys,time
from pathlib import Path
from urllib.request import Request,urlopen
BUCKET="linsumi-downloads"
NAME="LinSuMi-Setup.exe"
PORTABLE_NAME="LinSuMi-Standalone-Windows-x64.zip"
RELEASE_BRANCH="product"
def checksum(file):
 h=hashlib.sha256()
 with open(file,"rb") as f:
  for block in iter(lambda:f.read(8*1024*1024),b""):h.update(block)
 return h.hexdigest()
def current_head(token):
 req=Request(f"https://api.github.com/repos/duongtuanvu/mcp/git/ref/heads/{RELEASE_BRANCH}",headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","User-Agent":"LinSuMi-Publisher"})
 with urlopen(req,timeout=20) as resp:return json.load(resp)["object"]["sha"]
CHUNK_SIZE=8*1024*1024
MAX_READ_RETRIES=3

class R2MetadataMismatch(RuntimeError):
 def __init__(self,message,replaceable=False):
  super().__init__(message)
  self.replaceable=replaceable

class R2ChecksumMismatch(RuntimeError):pass

def is_missing(error):
 return getattr(error,"response",{}).get("Error",{}).get("Code") in ("404","NoSuchKey","NotFound")

def is_retryable(error):
 # StreamingBody.read() reports ReadTimeoutError with endpoint URL "None".
 # Importing botocore at module scope breaks pre-install regression runs.
 return isinstance(error,(ConnectionError,TimeoutError,EOFError)) or type(error).__name__ in (
  "ReadTimeoutError","ConnectionClosedError","EndpointConnectionError",
  "IncompleteReadError","ProtocolError","ResponseStreamingError")

def verify(s3,key,size,sha,commit,max_read_retries=MAX_READ_RETRIES):
 """Hash all remote bytes; resume stalled S3 GETs at the last verified offset."""
 obj=s3.head_object(Bucket=BUCKET,Key=key)
 md=obj.get("Metadata") or {}
 if md.get("commit")!=commit:
  raise R2MetadataMismatch(f"R2 commit metadata mismatch for {key}")
 if obj["ContentLength"]!=size or md.get("sha256")!=sha:
  # Commit and SHA are public identifiers; don't print credentials or file
  # contents. Distinguish stale same-commit objects from transport failures.
  raise R2MetadataMismatch(
   f"R2 metadata/size mismatch for {key}: expected bytes={size} sha256={sha[:12]}; "
   f"stored bytes={obj['ContentLength']} sha256={str(md.get('sha256') or 'missing')[:12]}",
   replaceable=True)
 h=hashlib.sha256()
 offset=0
 retries=0
 while offset<size:
  args={"Bucket":BUCKET,"Key":key}
  if offset:args["Range"]=f"bytes={offset}-"
  body=None
  try:
   res=s3.get_object(**args)
   if offset and res.get("ContentRange")!=f"bytes {offset}-{size-1}/{size}":
    raise R2ChecksumMismatch(f"R2 content-range mismatch for {key}")
   if res.get("ContentLength",size-offset)!=size-offset:
    raise R2ChecksumMismatch(f"R2 response size mismatch for {key}")
   body=res["Body"]
   while offset<size:
    part=body.read(min(CHUNK_SIZE,size-offset))
    if not part:raise EOFError("R2 stream ended before object completed")
    h.update(part)
    offset+=len(part)
  except Exception as error:
   if not is_retryable(error) or retries>=max_read_retries:raise
   retries+=1
   print(f"[R2] read retry {retries}/{max_read_retries} key={key} offset={offset}/{size} error={type(error).__name__}",flush=True)
   time.sleep(min(2**(retries-1),4))
  finally:
   if body is not None:body.close()
 if h.hexdigest()!=sha:raise R2ChecksumMismatch(f"R2 checksum mismatch for {key}")
 print(f"[R2] verified key={key} bytes={size} sha256={sha[:12]}",flush=True)

def publish(s3,file,key,commit,sha):
 print(f"[R2] upload key={key} bytes={file.stat().st_size}",flush=True)
 s3.upload_file(str(file),BUCKET,key,ExtraArgs={"ContentType":"application/octet-stream","ContentDisposition":'attachment; filename="LinSuMi-Setup.exe"',"CacheControl":"no-store, no-cache, must-revalidate","Metadata":{"sha256":sha,"commit":commit}})
 verify(s3,key,file.stat().st_size,sha,commit)
def publish_portable(s3,file,key,commit,sha):
 print(f"[R2] upload key={key} bytes={file.stat().st_size}",flush=True)
 s3.upload_file(str(file),BUCKET,key,ExtraArgs={"ContentType":"application/zip","ContentDisposition":f'attachment; filename="{PORTABLE_NAME}"',"CacheControl":"no-store, no-cache, must-revalidate","Metadata":{"sha256":sha,"commit":commit}})
 verify(s3,key,file.stat().st_size,sha,commit)
def publish_checksum(s3,file,key,commit):
 sha=checksum(file)
 print(f"[R2] upload key={key} bytes={file.stat().st_size}",flush=True)
 s3.upload_file(str(file),BUCKET,key,ExtraArgs={"ContentType":"text/plain; charset=utf-8","CacheControl":"no-store, no-cache, must-revalidate","Metadata":{"sha256":sha,"commit":commit}})
 verify(s3,key,file.stat().st_size,sha,commit)
def publish_immutable(s3,file,commit,sha,upload):
 """Reuse an exact object; keep older builds immutable on same-commit reruns."""
 canonical=f"releases/{commit}/{file.name}"
 try:
  verify(s3,canonical,file.stat().st_size,sha,commit)
  return canonical
 except R2MetadataMismatch as error:
  if not error.replaceable:raise
  key=f"releases/{commit}/sha256-{sha}/{file.name}"
  print(f"[R2] immutable collision at {canonical}; using {key}",flush=True)
 except Exception as error:
  if not is_missing(error):raise
  upload(s3,file,canonical,commit,sha)
  return canonical
 try:
  verify(s3,key,file.stat().st_size,sha,commit)
 except Exception as error:
  if not is_missing(error):raise
  upload(s3,file,key,commit,sha)
 return key

def valid_release_source():
 return os.environ.get("GITHUB_REPOSITORY")=="duongtuanvu/mcp" and os.environ.get("GITHUB_REF")==f"refs/heads/{RELEASE_BRANCH}"
def main():
 commit=os.environ["GITHUB_SHA"]
 if len(commit)!=40 or any(c not in "0123456789abcdef" for c in commit):raise RuntimeError("Invalid commit SHA")
 if not valid_release_source():raise RuntimeError("Invalid release source")
 file=Path(os.environ.get("INSTALLER_PATH","dist/LinSuMi-Setup.exe")).resolve()
 if file.name!=NAME or not file.is_file() or file.stat().st_size<1000000:raise RuntimeError("Installer missing or too small")
 with open(file,"rb") as fp:
  if fp.read(2)!=b"MZ":raise RuntimeError("Not a Windows EXE")
 digest=checksum(file)
 portable=file.with_name(PORTABLE_NAME)
 if not portable.is_file() or portable.stat().st_size<1000000:raise RuntimeError("Portable ZIP missing or too small")
 portable_digest=checksum(portable)
 checksum_file=portable.with_name(PORTABLE_NAME+".sha256")
 if not checksum_file.is_file() or checksum_file.read_text(encoding="utf-8").strip()!=f"{portable_digest}  {PORTABLE_NAME}":raise RuntimeError("Portable ZIP checksum file mismatch")
 import boto3
 from botocore.config import Config
 s3=boto3.client("s3",region_name="auto",endpoint_url="https://"+os.environ["R2_ACCOUNT_ID"]+".r2.cloudflarestorage.com",aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],config=Config(connect_timeout=20,read_timeout=90,retries={"mode":"standard","max_attempts":4}))
 versioned=publish_immutable(s3,file,commit,digest,publish)
 portable_versioned=publish_immutable(s3,portable,commit,portable_digest,publish_portable)
 if current_head(os.environ["GITHUB_TOKEN"])!=commit:
  print(json.dumps({"promoted":False,"reason":"stale_commit"}))
  return
 publish(s3,file,NAME,commit,digest)
 publish_portable(s3,portable,PORTABLE_NAME,commit,portable_digest)
 publish_checksum(s3,checksum_file,PORTABLE_NAME+".sha256",commit)
 manifest={"filename":NAME,"sha256":digest,"size":file.stat().st_size,"commit":commit,"versionedKey":versioned,"portableFilename":PORTABLE_NAME,"portableSha256":portable_digest,"portableSize":portable.stat().st_size,"portableVersionedKey":portable_versioned}
 s3.put_object(Bucket=BUCKET,Key="latest.json",Body=(json.dumps(manifest)+"\n").encode(),ContentType="application/json",CacheControl="no-store")
 print(json.dumps({"promoted":True,**manifest}))
if __name__=="__main__":
 try:main()
 except Exception as error:
  print("R2 publication failed: "+str(error),file=sys.stderr)
  sys.exit(1)
