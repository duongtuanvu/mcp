#!/usr/bin/env python3
import hashlib,json,os,sys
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
def verify(s3,key,size,sha,commit):
 obj=s3.head_object(Bucket=BUCKET,Key=key)
 if obj["ContentLength"]!=size or obj.get("Metadata",{}).get("sha256")!=sha or obj.get("Metadata",{}).get("commit")!=commit:raise RuntimeError("R2 metadata/size mismatch")
 body=s3.get_object(Bucket=BUCKET,Key=key)["Body"]
 h=hashlib.sha256()
 try:
  for part in iter(lambda:body.read(8*1024*1024),b""):h.update(part)
 finally:body.close()
 if h.hexdigest()!=sha:raise RuntimeError("R2 checksum mismatch")
def publish(s3,file,key,commit,sha):
 s3.upload_file(str(file),BUCKET,key,ExtraArgs={"ContentType":"application/octet-stream","ContentDisposition":'attachment; filename="LinSuMi-Setup.exe"',"CacheControl":"no-store, no-cache, must-revalidate","Metadata":{"sha256":sha,"commit":commit}})
 verify(s3,key,file.stat().st_size,sha,commit)
def publish_portable(s3,file,key,commit,sha):
 s3.upload_file(str(file),BUCKET,key,ExtraArgs={"ContentType":"application/zip","ContentDisposition":f'attachment; filename="{PORTABLE_NAME}"',"CacheControl":"no-store, no-cache, must-revalidate","Metadata":{"sha256":sha,"commit":commit}})
 verify(s3,key,file.stat().st_size,sha,commit)
def publish_checksum(s3,file,key,commit):
 sha=checksum(file)
 s3.upload_file(str(file),BUCKET,key,ExtraArgs={"ContentType":"text/plain; charset=utf-8","CacheControl":"no-store, no-cache, must-revalidate","Metadata":{"sha256":sha,"commit":commit}})
 verify(s3,key,file.stat().st_size,sha,commit)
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
 s3=boto3.client("s3",region_name="auto",endpoint_url="https://"+os.environ["R2_ACCOUNT_ID"]+".r2.cloudflarestorage.com",aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"])
 versioned="releases/"+commit+"/"+NAME
 try:verify(s3,versioned,file.stat().st_size,digest,commit)
 except Exception as error:
  if getattr(error,"response",{}).get("Error",{}).get("Code") not in ("404","NoSuchKey","NotFound"):raise
  publish(s3,file,versioned,commit,digest)
 portable_versioned="releases/"+commit+"/"+PORTABLE_NAME
 try:verify(s3,portable_versioned,portable.stat().st_size,portable_digest,commit)
 except Exception as error:
  if getattr(error,"response",{}).get("Error",{}).get("Code") not in ("404","NoSuchKey","NotFound"):raise
  publish_portable(s3,portable,portable_versioned,commit,portable_digest)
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
