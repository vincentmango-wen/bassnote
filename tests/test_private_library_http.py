import unittest,json,base64,io,hashlib
from bassnote.private_library import Library,MemoryRepo,MemoryObjects,Write,CHECK
from bassnote.private_library_handler import dispatch
from bassnote.private_library_aws import DynamoRepo,S3Objects
class FakeDynamo:
 def __init__(self):self.tx=None
 def transact_write_items(self,**kw):self.tx=kw
class FakeS3:
 def generate_presigned_post(self,**kw):self.post=kw;return {"url":"https://example.invalid","fields":kw["Fields"]}
class HttpTests(unittest.TestCase):
 def setUp(self):
  self.t=1000;self.svc=Library(MemoryRepo(),MemoryObjects(),clock=lambda:self.t,owner="owner",cursor_key=b"secret")
  self.claims={"iss":"issuer","client_id":"client","exp":2000,"token_use":"access","scope":"library/read library/write","sub":"owner"}
 def event(self,method,path,body=None,claims=True):
  ctx={"http":{"method":method}}
  if claims:ctx["authorizer"]={"jwt":{"claims":self.claims}}
  return {"requestContext":ctx,"rawPath":path,"body":None if body is None else json.dumps(body)}
 def req(self,event):
  return dispatch(event,lambda:self.svc,issuer="issuer",client="client",owner="owner",now=self.t)
 def test_session_no_store_and_denied_forged_body(self):
  x=self.req(self.event("GET","/api/session"));self.assertEqual(x["statusCode"],200);self.assertEqual(x["headers"]["Cache-Control"],"no-store")
  self.assertEqual(self.req(self.event("POST","/api/uploads",self.claims,False))["statusCode"],401)
  self.claims["sub"]="other";self.assertEqual(self.req(self.event("GET","/api/scores"))["statusCode"],403)
 def test_read_scope_cannot_write(self):
  self.claims["scope"]="library/read"
  self.assertEqual(self.req(self.event("POST","/api/uploads",{}))["statusCode"],403)
  self.assertEqual(self.req(self.event("GET","/api/scores"))["statusCode"],200)
 def test_abandon_route_owner_and_write_scope(self):
  from uuid import uuid4
  op=str(uuid4());u=self.svc.begin(dict(opId=op,songId=str(uuid4()),recordingId=str(uuid4()),songTitle="Synthetic",recordingLabel="Take",mode="new",branch="original",expectedRevision=None,filename="a.musicxml",size=3,sha256="ab"*32))
  path="/api/operations/"+op+"/abandon"
  self.claims["scope"]="library/read";self.assertEqual(self.req(self.event("POST",path,{"uploadId":u["uploadId"]}))["statusCode"],403)
  self.claims["scope"]="library/read library/write";self.claims["sub"]="other";self.assertEqual(self.req(self.event("POST",path,{"uploadId":u["uploadId"]}))["statusCode"],403)
  self.claims["sub"]="owner";self.assertEqual(self.req(self.event("POST",path,{"uploadId":u["uploadId"],"extra":True}))["statusCode"],400)
  result=self.req(self.event("POST",path,{"uploadId":u["uploadId"]}))
  self.assertEqual(result["statusCode"],200);self.assertEqual(result["headers"]["Cache-Control"],"no-store");self.assertEqual(json.loads(result["body"])["state"],"abandoned")
 def test_dynamo_transaction_conditions(self):
  d=FakeDynamo();r=DynamoRepo(d,"table","owner")
  r.transact([Write("A",None,{"test":1}),Write("B",2,CHECK),Write("C",3,{"test":2})])
  tx=d.tx["TransactItems"]
  self.assertEqual(len(tx),3)
  self.assertIn("attribute_not_exists",tx[0]["Put"]["ConditionExpression"])
  self.assertEqual(tx[1]["ConditionCheck"]["ExpressionAttributeValues"][":version"],{"N":"2"})
  self.assertEqual(tx[2]["Put"]["Item"]["PK"],{"S":"OWNER#owner"})
 def test_exact_post_conditions(self):
  s=FakeS3();a=S3Objects(s,"private","library/owner/",clock=lambda:900)
  r=a.policy("library/owner/staging/abc",20,"ab"*32,1200)
  self.assertEqual(s.post["Key"],"library/owner/staging/abc")
  self.assertEqual(s.post["ExpiresIn"],300)
  self.assertIn(["content-length-range",20,20],s.post["Conditions"])
  self.assertIn({"x-amz-checksum-sha256":base64.b64encode(bytes.fromhex("ab"*32)).decode()},s.post["Conditions"])
 def test_s3_conditional_put_readback_and_exact_version(self):
  class SDK:
   def __init__(self):self.request=None;self.raw=b'abc'
   def put_object(self,**kw):
    self.request=kw;raise TimeoutError("synthetic lost response")
   def head_object(self,**kw):return {"VersionId":"immutable-v"}
   def get_object(self,**kw):
    assert kw["VersionId"]=="immutable-v";return {"VersionId":"immutable-v","ContentLength":len(self.raw),"Body":io.BytesIO(self.raw)}
  sdk=SDK();a=S3Objects(sdk,"private","library/owner/")
  self.assertEqual(a.put_immutable("library/owner/score/a",b"abc",hashlib.sha256(b"abc").hexdigest()),"immutable-v")
  self.assertEqual(sdk.request["IfNoneMatch"],"*")
  sdk.raw=b"xyz"
  with self.assertRaises(__import__('bassnote.private_library',fromlist=['StorageFailure']).StorageFailure):
   a.put_immutable("library/owner/score/a",b"abc",hashlib.sha256(b"abc").hexdigest())
 def test_s3_stage_cleanup_does_not_delete_neighbor(self):
  class SDK:
   def __init__(self):self.versions=[{"Key":"library/owner/staging/a","VersionId":"1"},{"Key":"library/owner/staging/a-neighbor","VersionId":"2"}];self.deleted=[]
   def list_object_versions(self,**kw):return {"IsTruncated":False,"Versions":self.versions.copy()}
   def delete_object(self,**kw):self.deleted.append((kw["Key"],kw["VersionId"]));self.versions=[x for x in self.versions if x["Key"]!=kw["Key"] or x["VersionId"]!=kw["VersionId"]]
  sdk=SDK();a=S3Objects(sdk,"private","library/owner/")
  self.assertTrue(a.cleanup_stage("library/owner/staging/a"))
  self.assertEqual(sdk.deleted,[("library/owner/staging/a","1")])
if __name__=="__main__":unittest.main()
