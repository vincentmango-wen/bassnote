"""HTTP API Lambda adapter. Assumes the separate configured JWT authorizer.
No clients created at import time, no private log messages, no AWS work in tests."""
from __future__ import annotations
import base64,json,os,re,time
from .private_library import Library,LibraryError,StorageFailure,authorize,digest,fail
from .private_library_aws import DynamoRepo,S3Objects

def reply(status,body):
    return {"statusCode":status,"headers":{"Content-Type":"application/json","Cache-Control":"no-store","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"},"body":json.dumps(body,ensure_ascii=False,separators=(",",":"))}
def dispatch(event,factory,*,issuer,client,owner,now,audience=None):
    try:
        ctx=event.get("requestContext",{});method=ctx.get("http",{}).get("method");path=event.get("rawPath")
        claims=ctx.get("authorizer",{}).get("jwt",{}).get("claims")
        authorize(claims,issuer,client,owner,now,"library/read" if method=="GET" else "library/write",audience)
        body=event.get("body")
        if body:
            if not isinstance(body,str) or len(body)>24576:fail(413,"request-too-large")
            if event.get("isBase64Encoded"):body=base64.b64decode(body,validate=True).decode("utf-8")
            if len(body.encode())>16384:fail(413,"request-too-large")
            b=json.loads(body)
            if not isinstance(b,dict):fail(400,"invalid-request")
        else:b={}
        q=event.get("queryStringParameters") or {}
        if not isinstance(q,dict):fail(400,"invalid-query")
        if method=="GET" and path=="/api/session":return reply(200,{"authorized":True})
        svc=factory()
        if method=="GET" and path=="/api/scores":
            if set(q)-{"cursor","deleted"} or q.get("deleted") not in (None,"true","false"):fail(400,"invalid-query")
            return reply(200,svc.list_scores(q.get("cursor"),q.get("deleted")=="true"))
        if method=="POST" and path=="/api/uploads":return reply(200,svc.begin(b))
        if not isinstance(path,str):fail(404,"unknown-route")
        def match(pattern,verb):return re.fullmatch(pattern,path) if method==verb else None
        if (m:=match(r"/api/uploads/([^/]+)/commit","POST")):
            if set(b)!={"opId","pinnedVersionId"}:fail(400,"invalid-request")
            return reply(200,svc.commit(m[1],b["opId"],b["pinnedVersionId"]))
        if (m:=match(r"/api/operations/([^/]+)/abandon","POST")):
            if set(b)!={"uploadId"}:fail(400,"invalid-request")
            return reply(200,svc.abandon_upload(m[1],b["uploadId"]))
        if (m:=match(r"/api/operations/([^/]+)","GET")):return reply(200,svc.op_status(m[1]))
        if (m:=match(r"/api/scores/([^/]+)","GET")):return reply(200,svc.get_score(m[1]))
        if (m:=match(r"/api/scores/([^/]+)/revisions","GET")):return reply(200,svc.list_revisions(m[1],q.get("branch"),q.get("cursor")))
        if (m:=match(r"/api/scores/([^/]+)/download","GET")):return reply(200,svc.download(m[1],q.get("revision")))
        if (m:=match(r"/api/scores/([^/]+)/revisions/([^/]+)/restore","POST")):
            if set(b)!={"opId","branch","expectedRevision"}:fail(400,"invalid-request")
            return reply(200,svc.undo(m[1],m[2],b["opId"],b["branch"],b["expectedRevision"]))
        if (m:=match(r"/api/scores/([^/]+)","DELETE")):
            if set(b)!={"opId","expectedMetadataVersion"}:fail(400,"invalid-request")
            return reply(200,svc.delete_score(m[1],b["opId"],b["expectedMetadataVersion"]))
        if (m:=match(r"/api/scores/([^/]+)/restore","POST")):
            if set(b)!={"opId","expectedMetadataVersion"}:fail(400,"invalid-request")
            return reply(200,svc.restore_score(m[1],b["opId"],b["expectedMetadataVersion"]))
        fail(404,"unknown-route")
    except LibraryError as e:return reply(e.status,{"error":e.code,**e.details})
    except StorageFailure:return reply(503,{"error":"pending-reconciliation"})
    except (KeyError,ValueError,TypeError):return reply(400,{"error":"invalid-request"})
    except Exception:return reply(503,{"error":"unavailable"})

def lambda_handler(event,context):
    owner=os.environ.get("BASSNOTE_OWNER_SUB")
    issuer=os.environ.get("BASSNOTE_ISSUER");client=os.environ.get("BASSNOTE_CLIENT_ID")
    if not issuer or not client or not owner:return reply(403,{"error":"owner-denied"})
    def factory():
        # Reads use the trusted owner partition. No SDK initialized for denied sessions.
        import boto3
        key=os.environ["BASSNOTE_CURSOR_KEY"].encode()
        if len(key)<32:raise StorageFailure()
        return Library(DynamoRepo(boto3.client("dynamodb",region_name="ap-east-2"),os.environ["BASSNOTE_TABLE"],owner),
                       S3Objects(boto3.client("s3",region_name="ap-east-2"),os.environ["BASSNOTE_LIBRARY_BUCKET"],"library/"+digest(owner.encode())+"/"),owner=owner,cursor_key=key)
    return dispatch(event,factory,issuer=issuer,client=client,owner=owner,now=int(time.time()))
