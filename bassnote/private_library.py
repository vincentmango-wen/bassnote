"""Private score library domain. No SDK, credentials, network or implicit writes.
A repository transaction is an atomic compare-and-swap of versioned items.
Object writes are immutable and independently reconciled; only committed DB
references are visible. Adapters are scoped to one enrolled owner.
"""
from __future__ import annotations
from copy import deepcopy
from dataclasses import dataclass
import base64
import hashlib
import hmac
import json
import re
import threading
import time
import uuid
import xml.etree.ElementTree as ET

MAX_FILE=4*1024*1024
WINDOW=30*86400
STAGING_TTL=300
CAP_BYTES=500_000_000
CAP_SONGS=100
BRANCHES={"original","four-string"}
CHECK=object()

class LibraryError(Exception):
    def __init__(self,status,code,details=None):
        super().__init__(code); self.status=status; self.code=code; self.details=details or {}
class Race(Exception): pass
class StorageFailure(Exception): pass
def fail(status,code,**detail): raise LibraryError(status,code,detail)
def digest(data): return hashlib.sha256(data).hexdigest()
def stable(value): return json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False)
def uid(value):
    if not isinstance(value,str): fail(400,"invalid-id")
    try:
        if str(uuid.UUID(value))!=value: fail(400,"invalid-id")
    except ValueError: fail(400,"invalid-id")
    return value
def id_for(owner,op,kind): return str(uuid.uuid5(uuid.NAMESPACE_URL,"bassnote:"+owner+":"+op+":"+kind))
def label(value,n=200):
    if not isinstance(value,str) or not value.strip() or len(value)>n or any(ord(c)<32 for c in value): fail(400,"invalid-label")
    return value
def authorize(claims,issuer,client,owner,now,scope,audience=None):
    # Signature, issuer and audience are enforced by API Gateway JWT authorizer.
    # Only its trusted requestContext.authorizer.jwt.claims reaches here.
    if not isinstance(claims,dict): fail(401,"authentication-required")
    try:
        if (claims.get("iss")!=issuer or claims.get("client_id")!=client or claims.get("token_use")!="access"
            or int(claims.get("exp",0))<=now or ("nbf" in claims and int(claims["nbf"])>now)
            or ("aud" in claims and claims["aud"]!=(audience or client))): fail(401,"invalid-token")
    except (ValueError,TypeError): fail(401,"invalid-token")
    scopes=claims.get("scope")
    if not isinstance(scopes,str) or scope not in scopes.split(): fail(403,"scope-denied")
    if not owner or claims.get("sub")!=owner: fail(403,"owner-denied")
    return owner

# Deliberately the exact allowlisted declaration in D. Parsing only the copy;
# ElementTree has no external resolver here. Remaining declarations fail closed.
_DTD=re.compile(r"""<!DOCTYPE\s+score-partwise\s+PUBLIC\s+(['"])-//Recordare//DTD MusicXML (?:[1-4]\.0|3\.1) Partwise//EN\1\s+(['"])https?://www\.musicxml\.org/dtds/partwise\.dtd\2\s*>""",re.I)
def validate_musicxml(raw,filename):
    if not isinstance(raw,bytes) or not 1<=len(raw)<=MAX_FILE or not isinstance(filename,str) or not re.search(r"\.(?:musicxml|xml)$",filename,re.I): fail(422,"unsupported-file")
    try: text=raw.decode("utf-8-sig",errors="strict")
    except UnicodeError: fail(422,"unsupported-encoding")
    if "\0" in text or re.search(r"<!ENTITY\b|<!DOCTYPE[^>]*\[",text,re.I): fail(422,"unsupported-declaration")
    if re.search(r"""^\s*<\?xml\b[^>]*encoding\s*=\s*['"](?!utf-8['"])[^'"]+""",text,re.I): fail(422,"unsupported-encoding")
    body=_DTD.sub("",text,count=1)
    if re.search(r"<!DOCTYPE\b",body,re.I): fail(422,"unsupported-declaration")
    try: root=ET.fromstring(body)
    except (ET.ParseError,ValueError): fail(422,"invalid-xml")
    parts=root.findall("part")
    if root.tag!="score-partwise" or not 1<=len(parts)<=16 or any(len(p.findall(".//measure"))>600 for p in parts) or len(root.findall(".//note"))>24000: fail(422,"unsupported-size")
    # Require explicitly declared TAB staff and at least one string position
    # on that staff, including D's explicitly muted/unpitched exception.
    def tab(part):
        staffs={c.get("number","1") for c in part.findall(".//attributes/clef") if (c.findtext("sign") or "").strip()=="TAB"}
        tuned={d.get("number","1") for d in part.findall(".//attributes/staff-details") if d.findall("staff-tuning")}
        for n in part.findall("./measure/note"):
            staff=(n.findtext("staff") or "1").strip()
            if staff not in staffs or staff not in tuned: continue
            st=n.findtext("notations/technical/string")
            if not st or not re.fullmatch(r"[1-8]",st.strip()): continue
            fret=n.findtext("notations/technical/fret")
            if fret is not None and re.fullmatch(r"\d+",fret.strip()) and n.find("pitch") is not None: return True
            if n.find("unpitched") is not None and (n.findtext("notehead") or "").strip().lower()=="x" and (n.findtext("play/mute") or "").strip()=="on": return True
        return False
    if not any(tab(p) for p in parts): fail(422,"no-supported-tab")
    return digest(raw)

@dataclass(frozen=True)
class Write:
    key:str
    expected:int|None
    value:object

def version(item):return item.get("_v") if item is not None else None
def value(item):return {k:v for k,v in item.items() if k!="_v"} if item else {}

class MemoryRepo:
    """Transactional test double; per-instance owner partition."""
    def __init__(self):
        self.items={};self.lock=threading.RLock();self.fail_next=False
    def get(self,key):
        with self.lock:return deepcopy(self.items.get(key))
    def query(self,prefix):
        with self.lock:return [(k,deepcopy(v)) for k,v in sorted(self.items.items()) if k.startswith(prefix)]
    def transact(self,writes):
        with self.lock:
            keys=[w.key for w in writes]
            if len(keys)!=len(set(keys)):raise AssertionError("same item twice")
            if self.fail_next:self.fail_next=False;raise StorageFailure()
            if any(version(self.items.get(w.key))!=w.expected for w in writes):raise Race()
            for w in writes:
                if w.value is not CHECK:self.items[w.key]={**deepcopy(w.value),"_v":(w.expected or 0)+1}

class MemoryObjects:
    """Versioned exact object test double. No real URLs or network."""
    def __init__(self):self.staged={};self.canonical={};self.lock=threading.RLock()
    def policy(self,key,size,checksum,expires):
        return {"url":"https://invalid.example/staging","fields":{"key":key,"x-amz-checksum-sha256":base64.b64encode(bytes.fromhex(checksum)).decode(),"success_action_status":"201"},"key":key,"expiresAt":expires,"maxBytes":size}
    def put_staging(self,key,body):
        v=str(uuid.uuid4());self.staged[(key,v)]=bytes(body);return v
    def read_stage(self,key,v,max_bytes):
        data=self.staged.get((key,v))
        if data is None or len(data)>max_bytes: raise StorageFailure()
        return data
    def put_immutable(self,key,data,checksum):
        with self.lock:
            existing=self.canonical.get(key)
            if existing is not None:
                if digest(existing[1])!=checksum or existing[1]!=data: raise StorageFailure()
                return existing[0]
            v=str(uuid.uuid4());self.canonical[key]=(v,bytes(data));return v
    def read_committed(self,key,v):
        pair=self.canonical.get(key)
        if not pair or pair[0]!=v:raise StorageFailure()
        return pair[1]
    def signed_get(self,key,v,expiry):return {"url":"https://invalid.example/download","key":key,"versionId":v,"expiresIn":expiry}
    def find_immutable(self,key):
        pair=self.canonical.get(key);return pair[0] if pair else None
    def delete_immutable(self,key,v):
        with self.lock:
            pair=self.canonical.get(key)
            if pair is None:return True
            if pair[0]!=v:raise StorageFailure()
            del self.canonical[key];return True
    def cleanup_stage(self,key):
        for k in list(self.staged):
            if k[0]==key:del self.staged[k]
        return True

class Library:
    def __init__(self,repo,objects,clock=time.time,owner=None,cursor_key=None,max_bytes=CAP_BYTES,max_songs=CAP_SONGS):
        if not owner or not cursor_key:raise ValueError("owner and cursor key required")
        self.repo=repo;self.objects=objects;self.clock=clock;self.owner=owner;self.cursor_key=cursor_key;self.max_bytes=max_bytes;self.max_songs=max_songs
        self.prefix="library/"+digest(owner.encode())+"/"
    def now(self):return int(self.clock())
    def get(self,k):return self.repo.get(k)
    def q(self):
        old=self.get("QUOTA")
        return old,{"bytes":0,"reserved":0,"songs":0,"reservedSongs":0,**value(old)}
    def txn(self,writes):
        try:self.repo.transact(writes)
        except Race:fail(409,"concurrent-update")
        except StorageFailure:fail(503,"pending-reconciliation")
    def active(self,sid,allow_deleted=False):
        uid(sid);m=self.get("SCORE#"+sid+"#META")
        if not m or (m.get("deletedAt") is not None and not allow_deleted):fail(404,"score-not-found")
        return m
    def branch(self,sid,b):return self.get("SCORE#"+sid+"#BRANCH#"+b)
    def op(self,op):return self.get("OP#"+uid(op))
    def revision(self,sid,rid):
        uid(rid)
        for k,v in self.repo.query("SCORE#"+sid+"#REV#"):
            if v.get("revisionId")==rid:return v
        fail(404,"revision-not-found")
    def op_status(self,op):
        x=self.op(op)
        if not x:fail(404,"operation-not-found")
        status={"state":x["state"],"receipt":x.get("receipt")}
        if x["state"]=="pending" and x.get("uploadId"):
            # Recover a lost begin response without returning a signed policy.
            status.update(uploadId=x["uploadId"],expiresAt=x["expiresAt"])
        if x["state"]=="rejected":
            status["rejection"]=x.get("rejection",{"code":x.get("reason")})
        if x["state"]=="abandoned":
            status["cleanupAfter"]=max(x["expiresAt"]+86400,x["abandonedAt"]+900)
        return status
    def abandon_upload(self,op_id,upload_id):
        uid(op_id);uid(upload_id)
        # An explicit owner action fences publication, but cannot revoke a
        # previously issued signed POST. Keep all reservations and objects.
        for _ in range(4):
            a=self.op(op_id)
            if not a or a.get("uploadId")!=upload_id:fail(404,"upload-not-found")
            if a["state"]!="pending":return self.op_status(op_id)
            u=self.get("UPLOAD#"+upload_id)
            if not u or u.get("opId")!=op_id or u.get("state")!="pending":fail(503,"pending-reconciliation")
            try:
                self.repo.transact([Write("OP#"+op_id,version(a),{**value(a),"state":"abandoned","abandonedAt":self.now()}),Write("UPLOAD#"+upload_id,version(u),{**value(u),"state":"abandoned"})])
                return self.op_status(op_id)
            except Race:continue
            except StorageFailure:fail(503,"pending-reconciliation")
        fail(503,"pending-reconciliation")
    def check_prior(self,op,fp):
        prior=self.op(op)
        if prior and prior["fingerprint"]!=fp:fail(409,"operation-mismatch")
        return prior
    def validate_request(self,r):
        if not isinstance(r,dict):fail(400,"invalid-request")
        allowed={"opId","recordingId","songId","songTitle","scoreTitle","recordingLabel","mode","scoreId","copyOf","branch","expectedRevision","filename","size","sha256"}
        if set(r)-allowed:fail(400,"unknown-field")
        if r.get("mode") not in {"new","copy","revise"} or r.get("branch") not in BRANCHES:fail(400,"invalid-mode")
        for k in ("opId","recordingId","songId"):uid(r.get(k))
        if type(r.get("size")) is not int or not 1<=r["size"]<=MAX_FILE:fail(422,"file-limit")
        if not isinstance(r.get("sha256"),str) or not re.fullmatch(r"[0-9a-f]{64}",r["sha256"]):fail(400,"invalid-checksum")
        label(r.get("filename"),255)
        if "/" in r["filename"] or "\\" in r["filename"] or not re.search(r"\.(?:musicxml|xml)$",r["filename"],re.I):fail(422,"unsupported-file")
        if r["mode"]=="revise":uid(r.get("scoreId"))
        else:
            if r.get("scoreId") is not None or r.get("expectedRevision") is not None or r["branch"]!="original":fail(400,"new-original-only")
            label(r.get("songTitle"));label(r.get("recordingLabel"))
            if "scoreTitle" in r:label(r["scoreTitle"])
        if r["mode"]=="copy":uid(r.get("copyOf"))
        elif r.get("copyOf") is not None:fail(400,"invalid-copy")
        if r.get("expectedRevision") is not None:uid(r["expectedRevision"])
        return deepcopy(r)
    def begin(self,r):
        r=self.validate_request(r);op=r["opId"];fp=digest(stable(r).encode());prior=self.check_prior(op,fp)
        if prior:
            if prior["state"]=="committed":return {"receipt":prior["receipt"],"state":"committed"}
            if prior["state"]!="pending" or self.now()>=prior["expiresAt"]:fail(409,"operation-terminal-or-expired")
            return self.policy(prior)
        sid=r.get("scoreId") or id_for(self.owner,op,"score");up=id_for(self.owner,op,"upload")
        meta=self.get("SCORE#"+sid+"#META");original=None
        song=self.get("SONG#"+r["songId"]);rec=self.get("REC#"+r["songId"]+"#"+r["recordingId"])
        if r["mode"]=="revise":
            meta=self.active(sid)
            if meta["recordingId"]!=r["recordingId"] or meta["songId"]!=r["songId"]:fail(409,"recording-mismatch")
            h=self.branch(sid,r["branch"])
            if (h or {}).get("revisionId")!=r.get("expectedRevision"):fail(409,"stale-head",current=(h or {}).get("revisionId"))
        else:
            if r["mode"]=="copy":
                original=self.active(r["copyOf"])
                if original["songId"]!=r["songId"] or original["recordingId"]!=r["recordingId"]:fail(409,"copy-recording-mismatch")
            else:
                duplicate=self.get("DEDUP#"+r["recordingId"]+"#"+r["sha256"])
                if duplicate:fail(409,"duplicate",scoreId=duplicate["scoreId"])
            if song and song["title"]!=r["songTitle"]:fail(409,"song-mismatch")
            if rec and rec["label"]!=r["recordingLabel"]:fail(409,"recording-mismatch")
        old,q=self.q()
        # Reserve both staging and canonical bytes; repeated signed POST versions
        # remain a measured risk until exact version cleanup. No claim of a hard AWS cap.
        new_song=1 if r["mode"]!="revise" and not (song or {}).get("activeScores",0) else 0
        reserve=2*r["size"]
        if q["bytes"]+q["reserved"]+reserve>=self.max_bytes or q["songs"]+q["reservedSongs"]+new_song>=self.max_songs:
            fail(409,"usage-review-required")
        key=self.prefix+"staging/"+up
        a={"request":r,"fingerprint":fp,"state":"pending","scoreId":sid,"uploadId":up,"key":key,"expiresAt":self.now()+STAGING_TTL,"reserve":reserve,"reserveSong":new_song,"metadataVersion":version(meta),"copyOfVersion":version(original)}
        q["reserved"]+=reserve;q["reservedSongs"]+=new_song
        self.txn([Write("OP#"+op,None,a),Write("UPLOAD#"+up,None,{"opId":op,"key":key,"state":"pending"}),Write("QUOTA",version(old),q)])
        return self.policy(a)
    def policy(self,a):
        r=a["request"];return {**self.objects.policy(a["key"],r["size"],r["sha256"],a["expiresAt"]),"uploadId":a["uploadId"],"scoreId":a["scoreId"],"state":"pending"}
    def commit(self,upload_id,op_id,stage_version):
        uid(upload_id);uid(op_id)
        if not isinstance(stage_version,str) or not stage_version or len(stage_version)>1024:fail(422,"invalid-version")
        # Do not consider a different staged version an idempotent replay.
        a=self.op(op_id)
        if not a or a.get("uploadId")!=upload_id:fail(404,"upload-not-found")
        if a["state"]=="committed":
            if a.get("stageVersion")!=stage_version:fail(409,"operation-mismatch")
            return a["receipt"]
        if a["state"]!="pending" or self.now()>=a["expiresAt"]+86400-900:fail(409,"operation-terminal-or-expired")
        r=a["request"];sid=a["scoreId"];b=r["branch"]
        try:raw=self.objects.read_stage(a["key"],stage_version,MAX_FILE)
        except StorageFailure:fail(422,"invalid-stage-version")
        if len(raw)!=r["size"] or digest(raw)!=r["sha256"]:fail(422,"checksum-mismatch")
        validate_musicxml(raw,r["filename"])
        # Freeze the exact stage version before creating a canonical object.
        if a.get("stageVersion") not in (None,stage_version):fail(409,"operation-mismatch")
        if not a.get("stageVersion"):
            self.txn([Write("OP#"+op_id,version(a),{**value(a),"stageVersion":stage_version})])
            a=self.op(op_id)
        rid=id_for(self.owner,op_id,"rev");key=self.prefix+"score/"+sid+"/"+b+"/"+rid+".musicxml"
        try:v=self.objects.put_immutable(key,raw,r["sha256"])
        except StorageFailure:fail(503,"pending-reconciliation")
        # The unique canonical key is recoverable via OP, even if DB commit is aborted.
        for _ in range(4):
            a=self.op(op_id)
            if a["state"]=="committed":
                if a["stageVersion"]!=stage_version:fail(409,"operation-mismatch")
                return a["receipt"]
            if a["state"]!="pending":fail(409,"operation-terminal")
            mk="SCORE#"+sid+"#META";bk="SCORE#"+sid+"#BRANCH#"+b
            meta=self.get(mk);head=self.get(bk);u=self.get("UPLOAD#"+upload_id);old,q=self.q()
            sk="SONG#"+r["songId"];rk="REC#"+r["songId"]+"#"+r["recordingId"];song=self.get(sk);rec=self.get(rk)
            add=[]
            new=r["mode"]!="revise"
            if new:
                if meta or head:fail(409,"score-exists")
                dk="DEDUP#"+r["recordingId"]+"#"+r["sha256"];d=self.get(dk)
                if r["mode"]=="new" and d:self.reject(a,key,v,"duplicate",scoreId=d["scoreId"])
                if song and song["title"]!=r["songTitle"] or rec and rec["label"]!=r["recordingLabel"]:fail(409,"recording-mismatch")
                if r["mode"]=="copy":
                    parent=self.get("SCORE#"+r["copyOf"]+"#META")
                    if not parent or parent.get("deletedAt") is not None or version(parent)!=a.get("copyOfVersion"):self.reject(a,key,v,"stale-metadata")
                    add.append(Write("SCORE#"+r["copyOf"]+"#META",version(parent),CHECK))
                m={"scoreId":sid,"recordingId":r["recordingId"],"songId":r["songId"],"title":r.get("scoreTitle",r["songTitle"]),"songTitle":r["songTitle"],"recordingLabel":r["recordingLabel"],"filename":r["filename"],"sourceKey":key,"sourceVersionId":v,"sourceSha256":r["sha256"],"sourceSize":r["size"],"createdAt":self.now(),"deletedAt":None,"restoreUntil":None,"copyOf":r.get("copyOf")}
                active_count=(song or {}).get("activeScores",0)
                if active_count==0:
                    # The last active score may have been deleted after begin().
                    # Count all other reservations, and replace (not double count)
                    # this operation's original reservation. QUOTA and SONG versions
                    # participate in the same conditional transaction below.
                    if q["songs"]+q["reservedSongs"]-a["reserveSong"]+1>=self.max_songs:
                        fail(409,"usage-review-required")
                    q["songs"]+=1
                add.extend([Write(mk,None,m),Write(sk,version(song),{"title":r["songTitle"],"activeScores":active_count+1}),Write(rk,version(rec),{"recordingId":r["recordingId"],"label":r["recordingLabel"]})])
                if not d:add.append(Write(dk,None,{"scoreId":sid}))
            else:
                if not meta or meta.get("deletedAt") is not None:self.reject(a,key,v,"score-deleted")
                if version(meta)!=a.get("metadataVersion"):self.reject(a,key,v,"stale-metadata")
                if (head or {}).get("revisionId")!=r.get("expectedRevision"):self.reject(a,key,v,"stale-head",current=(head or {}).get("revisionId"))
                add.append(Write(mk,version(meta),CHECK))
            seq=(head or {}).get("sequence",0)+1;rev={"scoreId":sid,"branch":b,"revisionId":rid,"sequence":seq,"parent":(head or {}).get("revisionId"),"undoTarget":None,"key":key,"versionId":v,"sha256":r["sha256"],"size":r["size"],"filename":r["filename"],"reason":"upload","createdAt":self.now()}
            receipt={**rev,"opId":op_id}
            q["reserved"]-=r["size"];q["reservedSongs"]-=a["reserveSong"];q["bytes"]+=r["size"]
            writes=[*add,Write("SCORE#"+sid+"#REV#"+b+"#"+str(seq).zfill(10),None,rev),Write(bk,version(head),{"revisionId":rid,"sequence":seq,"updatedAt":self.now()}),Write("OP#"+op_id,version(a),{**value(a),"state":"committed","stageVersion":stage_version,"receipt":receipt,"committedAt":self.now()}),Write("UPLOAD#"+upload_id,version(u),{**value(u),"state":"committed"}),Write("QUOTA",version(old),q)]
            try:self.repo.transact(writes)
            except Race:continue
            except StorageFailure:
                observed=self.op(op_id)
                if observed and observed["state"]=="committed":return observed["receipt"]
                fail(503,"pending-reconciliation")
            self.cleanup_committed(op_id);return receipt
        fail(503,"pending-reconciliation")
    def reject(self,a,key,v,code,**details):
        op=a["request"]["opId"];u=self.get("UPLOAD#"+a["uploadId"])
        # Persist only the conflict code and the owner-scoped identifiers needed
        # by the preserved-draft UI, even if the HTTP 409 is lost.
        rejection={"code":code,**{k:details[k] for k in ("current","scoreId") if k in details}}
        self.txn([Write("OP#"+op,version(a),{**value(a),"state":"rejected","canonicalKey":key,"canonicalVersion":v,"rejectedAt":self.now(),"reason":code,"rejection":rejection}),Write("UPLOAD#"+a["uploadId"],version(u),{**value(u),"state":"rejected"})])
        fail(409,code,**details)
    def cleanup_rejected(self,op_id):
        # Terminal operation is fenced. Reclaim only after a day of grace,
        # sufficient for a bounded Lambda invocation and signed POST expiry.
        a=self.op(op_id)
        if not a or a["state"]!="rejected" or a.get("clean") or self.now()<max(a["expiresAt"],a["rejectedAt"]+86400):return False
        key,v=a["canonicalKey"],a["canonicalVersion"]
        # A strong complete reference scan in the owner partition is required.
        for _,item in self.repo.query("SCORE#"):
            if item.get("key")==key or item.get("sourceKey")==key:return False
        try:
            if not self.objects.delete_immutable(key,v) or not self.objects.cleanup_stage(a["key"]):return False
            qold,q=self.q();q["reserved"]-=a["reserve"];q["reservedSongs"]-=a["reserveSong"]
            self.repo.transact([Write("OP#"+op_id,version(a),{**value(a),"clean":True}),Write("QUOTA",version(qold),q)])
            return True
        except (Race,StorageFailure):return False
    def expire_pending(self,op_id):
        # Only a separately triggered maintenance invocation should call this;
        # no automatic scheduler is created. Committing invocations have stopped
        # at least 15 minutes before this fence (preflight Lambda timeout <=900s).
        a=self.op(op_id)
        if not a or a["state"] not in {"pending","expired","abandoned"} or a.get("clean"):return False
        if self.now()<max(a["expiresAt"]+86400,a.get("abandonedAt",0)+900):return False
        if a["state"]=="pending":
            u=self.get("UPLOAD#"+a["uploadId"])
            try:self.repo.transact([Write("OP#"+op_id,version(a),{**value(a),"state":"expired"}),Write("UPLOAD#"+a["uploadId"],version(u),{**value(u),"state":"expired"})])
            except (Race,StorageFailure):return False
            a=self.op(op_id)
        r=a["request"];key=self.prefix+"score/"+a["scoreId"]+"/"+r["branch"]+"/"+id_for(self.owner,op_id,"rev")+".musicxml"
        try:
            v=self.objects.find_immutable(key)
            if v:
                if any(item.get("key")==key or item.get("sourceKey")==key for _,item in self.repo.query("SCORE#")):return False
                if not self.objects.delete_immutable(key,v):return False
            if not self.objects.cleanup_stage(a["key"]):return False
            old,q=self.q();q["reserved"]-=a["reserve"];q["reservedSongs"]-=a["reserveSong"]
            self.repo.transact([Write("OP#"+op_id,version(a),{**value(a),"clean":True}),Write("QUOTA",version(old),q)]);return True
        except (Race,StorageFailure):return False
    def cleanup_committed(self,op_id):
        # Terminal state fences future commit. Cleanup is safe only for expired
        # signed policy (otherwise the bearer could create another stage version).
        a=self.op(op_id)
        if not a or a["state"]!="committed" or a.get("stageClean") or self.now()<a["expiresAt"]:return False
        try:
            if not self.objects.cleanup_stage(a["key"]):return False
            old,q=self.q();q["reserved"]-=a["request"]["size"]
            self.repo.transact([Write("OP#"+op_id,version(a),{**value(a),"stageClean":True}),Write("QUOTA",version(old),q)])
            return True
        except (Race,StorageFailure):return False
    def get_score(self,sid,allow_deleted=False):
        m=self.active(sid,allow_deleted)
        return {**value(m),"metadataVersion":version(m),"heads":{b:{**value(h),**value(self.revision(sid,h["revisionId"]))} for b in sorted(BRANCHES) if (h:=self.branch(sid,b))}}
    def revisions(self,sid,b=None):
        self.active(sid)
        if b is not None and b not in BRANCHES:fail(400,"invalid-branch")
        return [value(r) for _,r in self.repo.query("SCORE#"+sid+"#REV#"+(b+"#" if b else ""))]
    def list_revisions(self,sid,b=None,cursor=None):
        rows=self.revisions(sid,b);last=""
        if cursor:
            x=self.unseal_cursor(cursor)
            if x.get("type")!="revisions" or x.get("sid")!=sid or x.get("branch")!=b:fail(400,"bad-cursor")
            last=x.get("last","")
            if not isinstance(last,str) or not re.fullmatch(r"(original|four-string):[0-9]{10}",last):fail(400,"bad-cursor")
        def order(r):return r["branch"]+":"+str(r["sequence"]).zfill(10)
        rows=sorted((r for r in rows if order(r)>last),key=order)
        page=rows[:50]
        return {"items":page,"cursor":self.seal_cursor({"type":"revisions","sid":sid,"branch":b,"last":order(page[-1])}) if len(rows)>50 else None}
    def download(self,sid,rid):
        self.active(sid);r=self.revision(sid,rid)
        return {**self.objects.signed_get(r["key"],r["versionId"],300),"sha256":r["sha256"],"size":r["size"],"filename":r["filename"],"revisionId":rid,"branch":r["branch"]}
    def seal_cursor(self,data):
        p=stable({"owner":self.owner,**data}).encode();sig=hmac.new(self.cursor_key,p,hashlib.sha256).digest();return base64.urlsafe_b64encode(p+sig).decode()
    def unseal_cursor(self,c):
        if not isinstance(c,str) or len(c)>1024:fail(400,"bad-cursor")
        try:
            raw=base64.urlsafe_b64decode(c);data,sig=raw[:-32],raw[-32:]
            if not hmac.compare_digest(sig,hmac.new(self.cursor_key,data,hashlib.sha256).digest()):fail(400,"bad-cursor")
            x=json.loads(data)
            if x["owner"]!=self.owner:fail(400,"bad-cursor")
            return x
        except (ValueError,KeyError,TypeError):fail(400,"bad-cursor")
    def cursor(self,last,deleted):return self.seal_cursor({"type":"scores","last":last,"deleted":deleted})
    def decode_cursor(self,c,deleted):
        x=self.unseal_cursor(c)
        if x.get("type")!="scores" or x.get("deleted")!=deleted:fail(400,"bad-cursor")
        return uid(x.get("last"))
    def list_scores(self,cursor=None,deleted=False):
        last=self.decode_cursor(cursor,deleted) if cursor else ""
        ids=sorted(v["scoreId"] for k,v in self.repo.query("SCORE#") if k.endswith("#META") and (v.get("deletedAt") is not None)==deleted and v["scoreId"]>last)
        page=ids[:50]
        _,q=self.q()
        usage={"activeSongs":q["songs"],"retainedBytes":q["bytes"],"reservedBytes":q["reserved"],"songLimit":self.max_songs,"byteLimit":self.max_bytes}
        return {"items":[self.get_score(sid,deleted) for sid in page],"cursor":self.cursor(page[-1],deleted) if len(ids)>50 else None,"usage":usage}
    def mutate_meta(self,sid,op,expected,restore):
        uid(op);m=self.active(sid,True)
        fp=digest(stable({"type":"restore" if restore else "delete","scoreId":sid,"expected":expected}).encode());prior=self.check_prior(op,fp)
        if prior:return prior["receipt"]
        if type(expected) is not int or version(m)!=expected:fail(409,"stale-metadata")
        if restore and (m["deletedAt"] is None or self.now()>=m["restoreUntil"]):fail(409,"restore-unavailable")
        if not restore and m["deletedAt"] is not None:fail(409,"already-deleted")
        sk="SONG#"+m["songId"];song=self.get(sk);old,q=self.q();num=song["activeScores"]
        if restore and num==0:
            if q["songs"]+q["reservedSongs"]+1>=self.max_songs:fail(409,"usage-review-required")
            q["songs"]+=1
        if not restore and num==1:q["songs"]-=1
        new={**value(m),"deletedAt":None if restore else self.now(),"restoreUntil":None if restore else self.now()+WINDOW}
        receipt={**new,"metadataVersion":expected+1}
        self.txn([Write("SCORE#"+sid+"#META",expected,new),Write(sk,version(song),{**value(song),"activeScores":num+(1 if restore else -1)}),Write("QUOTA",version(old),q),Write("OP#"+op,None,{"fingerprint":fp,"state":"committed","receipt":receipt})]);return receipt
    def delete_score(self,sid,op,expected):return self.mutate_meta(sid,op,expected,False)
    def restore_score(self,sid,op,expected):return self.mutate_meta(sid,op,expected,True)
    def undo(self,sid,rid,op,b,expected):
        uid(op);uid(expected)
        if b not in BRANCHES:fail(400,"invalid-branch")
        m=self.active(sid);old=self.revision(sid,rid)
        if old["branch"]!=b:fail(409,"branch-mismatch")
        fp=digest(stable({"type":"undo","sid":sid,"rid":rid,"b":b,"expected":expected}).encode())
        prior=self.check_prior(op,fp)
        if prior:return prior["receipt"]
        head=self.branch(sid,b)
        if not head or head["revisionId"]!=expected:fail(409,"stale-head")
        seq=head["sequence"]+1;new={**value(old),"revisionId":id_for(self.owner,op,"rev"),"sequence":seq,"parent":expected,"undoTarget":rid,"reason":"restore","createdAt":self.now()}
        # Immutable object is referenced by both revisions, no duplicate physical bytes.
        self.txn([Write("SCORE#"+sid+"#META",version(m),CHECK),Write("SCORE#"+sid+"#BRANCH#"+b,version(head),{"revisionId":new["revisionId"],"sequence":seq,"updatedAt":self.now()}),Write("SCORE#"+sid+"#REV#"+b+"#"+str(seq).zfill(10),None,new),Write("OP#"+op,None,{"state":"committed","fingerprint":fp,"receipt":new})])
        return new
