import hashlib,io,tempfile,unittest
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
