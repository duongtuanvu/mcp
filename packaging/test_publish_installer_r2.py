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
 def get_object(self,Bucket,Key):return {"Body":io.BytesIO(self.items[Key][0])}
class TestUpload(unittest.TestCase):
 def test_verification(self):
  with tempfile.TemporaryDirectory() as root:
   file=Path(root)/p.NAME
   file.write_bytes(b"MZ"+b"A"*100)
   sha=p.checksum(file)
   self.assertEqual(sha,hashlib.sha256(file.read_bytes()).hexdigest())
   s=FakeS3()
   p.publish(s,file,p.NAME,"a"*40,sha)
   s.items[p.NAME]=(b"damaged",s.items[p.NAME][1])
   with self.assertRaises(RuntimeError):p.verify(s,p.NAME,file.stat().st_size,sha,"a"*40)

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
