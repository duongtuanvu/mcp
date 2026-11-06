import hashlib,io,os,tempfile,unittest
from unittest import mock
from pathlib import Path
from importlib.machinery import SourceFileLoader
p=SourceFileLoader("publisher",str(Path(__file__).with_name("publish-installer-r2.py"))).load_module()
class FakeS3:
 def __init__(self):self.items={}
 def upload_file(self,path,bucket,key,ExtraArgs):
  data=Path(path).read_bytes()
  self.items[key]=(data,{"ContentLength":len(data),"Metadata":ExtraArgs["Metadata"]})
 def head_object(self,Bucket,Key):return self.items[Key][1]
 def get_object(self,Bucket,Key,**kwargs):
  data=self.items[Key][0]
  offset=int(kwargs["Range"][6:-1]) if "Range" in kwargs else 0
  if offset<0 or offset>=len(data):raise ValueError("Invalid byte range")
  result={"Body":io.BytesIO(data[offset:]),"ContentLength":len(data)-offset}
  if offset:result["ContentRange"]=f"bytes {offset}-{len(data)-1}/{len(data)}"
  return result
class TestUpload(unittest.TestCase):
 def test_verification(self):
  with tempfile.TemporaryDirectory() as root:
   file=Path(root)/p.NAME
   file.write_bytes(b"MZ"+b"A"*100)
   sha=p.checksum(file)
   self.assertEqual(sha,hashlib.sha256(file.read_bytes()).hexdigest())
   s=FakeS3()
   p.publish(s,file,p.NAME,"a"*40,sha)
   # Preserve object length so this test isolates full-body SHA256 corruption.
   s.items[p.NAME]=(b"Z"*file.stat().st_size,s.items[p.NAME][1])
   with self.assertRaises(p.R2ChecksumMismatch):p.verify(s,p.NAME,file.stat().st_size,sha,"a"*40)

 def test_portable_archive_and_checksum_upload(self):
     with tempfile.TemporaryDirectory() as root:
         archive=Path(root)/p.PORTABLE_NAME
         archive.write_bytes(b'PK'+b'portable example')
         sha=p.checksum(archive)
         checksum_file=archive.with_name(p.PORTABLE_NAME+'.sha256')
         checksum_file.write_text(f'{sha}  {p.PORTABLE_NAME}\n',encoding='utf-8')
         s=FakeS3()
         p.publish_portable(s,archive,p.PORTABLE_NAME,'a'*40,sha)
         p.publish_checksum(s,checksum_file,p.PORTABLE_NAME+'.sha256','a'*40)
         self.assertEqual(s.items[p.PORTABLE_NAME][0],archive.read_bytes())
         self.assertEqual(s.items[p.PORTABLE_NAME+'.sha256'][0],checksum_file.read_bytes())
         self.assertEqual(s.items[p.PORTABLE_NAME][1]['Metadata']['sha256'],sha)
class TestReleaseBranch(unittest.TestCase):
 def test_only_product_is_public_release_source(self):
  self.assertEqual(p.RELEASE_BRANCH,"product")
  with mock.patch.dict(os.environ,{"GITHUB_REPOSITORY":"duongtuanvu/mcp","GITHUB_REF":"refs/heads/product"}):
   self.assertTrue(p.valid_release_source())
   with mock.patch.dict(os.environ,{"GITHUB_REF":"refs/heads/v4"}):
    self.assertFalse(p.valid_release_source())
   with mock.patch.dict(os.environ,{"GITHUB_REPOSITORY":"other/repo"}):
    self.assertFalse(p.valid_release_source())
 def test_latest_head_is_checked_against_product(self):
  sha="a"*40
  with mock.patch.object(p,"urlopen",return_value=io.BytesIO(('{"object":{"sha":"'+sha+'"}}').encode())) as opener:
   self.assertEqual(p.current_head("test-token"),sha)
   self.assertEqual(opener.call_args.args[0].full_url,"https://api.github.com/repos/duongtuanvu/mcp/git/ref/heads/product")


# Rerun regressions: stalled R2 GET and mismatched immutable same-commit objects.
class MissingR2Key(Exception):
 response={"Error":{"Code":"NoSuchKey"}}

class TimeoutOnceBody:
 def __init__(self,underlying):self.underlying=underlying;self.once=False
 def read(self,n=-1):
  if not self.once:
   self.once=True
   return self.underlying.read(min(n,3))
  raise TimeoutError("temporarily stalled")
 def close(self):self.underlying.close()

class RangedFakeS3(FakeS3):
 def __init__(self):super().__init__();self.uploads=[];self.offsets=[];self.timeout_offsets=set()
 def upload_file(self,path,bucket,key,ExtraArgs):
  self.uploads.append(key)
  return super().upload_file(path,bucket,key,ExtraArgs)
 def head_object(self,Bucket,Key):
  if Key not in self.items:raise MissingR2Key()
  return super().head_object(Bucket,Key)
 def get_object(self,Bucket,Key,**kwargs):
  data=self.items[Key][0]
  offset=int(kwargs["Range"][6:-1]) if "Range" in kwargs else 0
  self.offsets.append(offset)
  body=io.BytesIO(data[offset:])
  if offset in self.timeout_offsets:
   self.timeout_offsets.remove(offset)
   body=TimeoutOnceBody(body)
  result={"Body":body,"ContentLength":len(data)-offset}
  if offset:result["ContentRange"]=f"bytes {offset}-{len(data)-1}/{len(data)}"
  return result

class TestR2Retry(unittest.TestCase):
 def test_conflicting_size_is_reported_and_replaceable_without_overwriting(self):
  s=RangedFakeS3();commit="a"*40;key=f"releases/{commit}/{p.NAME}"
  data=b"MZ-same";old_sha=hashlib.sha256(data).hexdigest()
  s.items[key]=(data,{"ContentLength":len(data),"Metadata":{"sha256":old_sha,"commit":commit}})
  with self.assertRaises(p.R2MetadataMismatch) as ctx:
   p.verify(s,key,len(data)+1,"f"*64,commit)
  self.assertTrue(ctx.exception.replaceable)
  self.assertIn(f"expected bytes={len(data)+1}",str(ctx.exception))
  self.assertIn(f"stored bytes={len(data)}",str(ctx.exception))
  self.assertEqual(s.uploads,[])
 def test_timeout_resumes_at_the_next_byte(self):
  s=RangedFakeS3()
  data=b"abcdefghij";sha=hashlib.sha256(data).hexdigest()
  s.items["key"]=(data,{"ContentLength":len(data),"Metadata":{"sha256":sha,"commit":"a"*40}})
  s.timeout_offsets.add(0)
  with mock.patch.object(p.time,"sleep"):p.verify(s,"key",len(data),sha,"a"*40)
  self.assertEqual(s.offsets,[0,3])

 def test_repeated_timeout_fails_closed(self):
  s=RangedFakeS3()
  data=b"abcdefghijklm";sha=hashlib.sha256(data).hexdigest()
  s.items["key"]=(data,{"ContentLength":len(data),"Metadata":{"sha256":sha,"commit":"a"*40}})
  s.timeout_offsets.update((0,3,6,9))
  with mock.patch.object(p.time,"sleep"):
   with self.assertRaises(TimeoutError):p.verify(s,"key",len(data),sha,"a"*40)

 def test_new_sha_uses_new_immutable_key_without_overwrite(self):
  commit="a"*40
  with tempfile.TemporaryDirectory() as root:
   f=Path(root)/p.NAME;f.write_bytes(b"MZ-new")
   old=b"MZ-old";orig=f"releases/{commit}/{p.NAME}"
   s=RangedFakeS3()
   s.items[orig]=(old,{"ContentLength":len(old),"Metadata":{"sha256":hashlib.sha256(old).hexdigest(),"commit":commit}})
   sha=p.checksum(f);new=p.publish_immutable(s,f,commit,sha,p.publish)
   self.assertEqual(new,f"releases/{commit}/sha256-{sha}/{p.NAME}")
   self.assertEqual(s.items[orig][0],old)
   self.assertEqual(s.uploads,[new])
   self.assertEqual(p.publish_immutable(s,f,commit,sha,p.publish),new)
   self.assertEqual(s.uploads,[new])

 def test_matching_release_is_reused(self):
  commit="b"*40
  with tempfile.TemporaryDirectory() as root:
   f=Path(root)/p.NAME;f.write_bytes(b"MZ-same")
   s=RangedFakeS3()
   key=p.publish_immutable(s,f,commit,p.checksum(f),p.publish)
   self.assertEqual(p.publish_immutable(s,f,commit,p.checksum(f),p.publish),key)
   self.assertEqual(s.uploads,[key])

 def test_corrupt_body_and_wrong_commit_remain_fatal(self):
  commit="c"*40
  with tempfile.TemporaryDirectory() as root:
   f=Path(root)/p.NAME;f.write_bytes(b"MZ-good")
   sha=p.checksum(f);key=f"releases/{commit}/{p.NAME}"
   s=RangedFakeS3()
   s.items[key]=(b"MZ-bad!",{"ContentLength":f.stat().st_size,"Metadata":{"sha256":sha,"commit":commit}})
   with self.assertRaises(p.R2ChecksumMismatch):p.publish_immutable(s,f,commit,sha,p.publish)
   s.items[key]=(f.read_bytes(),{"ContentLength":f.stat().st_size,"Metadata":{"sha256":sha,"commit":"d"*40}})
   with self.assertRaises(p.R2MetadataMismatch):p.publish_immutable(s,f,commit,sha,p.publish)
   self.assertEqual(s.uploads,[])
