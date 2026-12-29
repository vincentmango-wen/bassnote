"""AWS SDK adapters; dependency injection keeps offline verification network-free.
The Lambda entrypoint alone may instantiate these after future resource approval.
No credentials/configuration are included.
"""
from __future__ import annotations
import base64,json,time
from .private_library import CHECK,Race,StorageFailure,stable,digest

def error_code(e):
    return getattr(e,"response",{}).get("Error",{}).get("Code","")

class DynamoRepo:
    def __init__(self,client,table,owner):
        self.client=client;self.table=table;self.pk="OWNER#"+owner
    def key(self,sk):return {"PK":{"S":self.pk},"SK":{"S":sk}}
    @staticmethod
    def decode(item):
        if not item:return None
        return {**json.loads(item["Payload"]["S"]),"_v":int(item["Version"]["N"])}
    def get(self,key):
        try:return self.decode(self.client.get_item(TableName=self.table,Key=self.key(key),ConsistentRead=True).get("Item"))
        except Exception as e:raise StorageFailure() from e
    def query(self,prefix):
        result=[];start=None
        try:
            while True:
                args={"TableName":self.table,"KeyConditionExpression":"PK = :pk AND begins_with(SK, :sk)","ExpressionAttributeValues":{":pk":{"S":self.pk},":sk":{"S":prefix}},"ConsistentRead":True,"Limit":100}
                if start:args["ExclusiveStartKey"]=start
                page=self.client.query(**args)
                result.extend((i["SK"]["S"],self.decode(i)) for i in page.get("Items",[]))
                if len(result)>10000:raise StorageFailure()
                start=page.get("LastEvaluatedKey")
                if not start:return result
        except Exception as e:raise StorageFailure() from e
    def transact(self,writes):
        if not 1<=len(writes)<=100 or len({w.key for w in writes})!=len(writes):raise StorageFailure()
        items=[]
        for w in writes:
            cond={"ConditionExpression":"attribute_not_exists(PK)"} if w.expected is None else {
                "ConditionExpression":"#v = :version","ExpressionAttributeNames":{"#v":"Version"},"ExpressionAttributeValues":{":version":{"N":str(w.expected)}}}
            common={"TableName":self.table,**cond}
            if w.value is CHECK:items.append({"ConditionCheck":{**common,"Key":self.key(w.key)}})
            else:
                payload=stable(w.value)
                if len(payload.encode())>300000:raise StorageFailure()
                items.append({"Put":{**common,"Item":{**self.key(w.key),"Version":{"N":str((w.expected or 0)+1)},"Payload":{"S":payload}}}})
        try:self.client.transact_write_items(TransactItems=items)
        except Exception as e:
            if error_code(e)=="TransactionCanceledException":
                reasons=getattr(e,"response",{}).get("CancellationReasons",[])
                if reasons and all(r.get("Code") in ("None","ConditionalCheckFailed","TransactionConflict") for r in reasons) and any(r.get("Code") in ("ConditionalCheckFailed","TransactionConflict") for r in reasons):raise Race() from e
            raise StorageFailure() from e

class S3Objects:
    def __init__(self,client,bucket,prefix,clock=time.time):
        self.client=client;self.bucket=bucket;self.prefix=prefix;self.clock=clock
    def guard(self,key,kind):
        if not isinstance(key,str) or not key.startswith(self.prefix+kind+"/") or ".." in key.split("/") or "\\" in key:raise StorageFailure()
    def policy(self,key,size,checksum,expires):
        self.guard(key,"staging");remaining=min(300,expires-int(self.clock()))
        if remaining<=0:raise StorageFailure()
        fields={"Content-Type":"application/xml","x-amz-checksum-algorithm":"SHA256","x-amz-checksum-sha256":base64.b64encode(bytes.fromhex(checksum)).decode(),"success_action_status":"201"}
        try:
            response=self.client.generate_presigned_post(Bucket=self.bucket,Key=key,Fields=fields,Conditions=[["content-length-range",size,size],*[{k:v} for k,v in fields.items()]],ExpiresIn=remaining)
            return {**response,"key":key,"expiresAt":expires,"maxBytes":size}
        except Exception as e:raise StorageFailure() from e
    def _read(self,key,v,bound):
        try:
            r=self.client.get_object(Bucket=self.bucket,Key=key,VersionId=v)
            body=r["Body"]
            try:
                if r.get("VersionId")!=v or not 1<=r["ContentLength"]<=bound:raise StorageFailure()
                raw=body.read(bound+1)
                if len(raw)!=r["ContentLength"]:raise StorageFailure()
                return raw
            finally:body.close()
        except Exception as e:raise StorageFailure() from e
    def read_stage(self,key,v,max_bytes):self.guard(key,"staging");return self._read(key,v,max_bytes)
    def read_committed(self,key,v):self.guard(key,"score");return self._read(key,v,4*1024*1024)
    def put_immutable(self,key,data,checksum):
        self.guard(key,"score")
        if digest(data)!=checksum:raise StorageFailure()
        # A lost response or precondition failure can only be accepted after
        # reading the exact existing version and checking all bytes.
        try:
            response=self.client.put_object(Bucket=self.bucket,Key=key,Body=data,ContentType="application/xml",ChecksumSHA256=base64.b64encode(bytes.fromhex(checksum)).decode(),IfNoneMatch="*",ServerSideEncryption="AES256")
            v=response.get("VersionId")
        except Exception:
            try:v=self.client.head_object(Bucket=self.bucket,Key=key).get("VersionId")
            except Exception as e:raise StorageFailure() from e
        if not v or v=="null" or self._read(key,v,len(data))!=data:raise StorageFailure()
        return v
    def signed_get(self,key,v,expiry):
        self.guard(key,"score")
        try:return {"url":self.client.generate_presigned_url("get_object",Params={"Bucket":self.bucket,"Key":key,"VersionId":v},ExpiresIn=min(300,expiry),HttpMethod="GET"),"versionId":v,"expiresIn":min(300,expiry)}
        except Exception as e:raise StorageFailure() from e
    def find_immutable(self,key):
        self.guard(key,"score")
        try:
            v=self.client.head_object(Bucket=self.bucket,Key=key).get("VersionId")
            if not v or v=="null":raise StorageFailure()
            return v
        except Exception as e:
            if error_code(e) in ("404","NoSuchKey","NotFound"):return None
            raise StorageFailure() from e
    def delete_immutable(self,key,v):
        self.guard(key,"score")
        try:
            self.client.delete_object(Bucket=self.bucket,Key=key,VersionId=v)
            try:self.client.head_object(Bucket=self.bucket,Key=key,VersionId=v)
            except Exception as e:
                if error_code(e) in ("404","NoSuchVersion","NotFound","NoSuchKey"):return True
            return False
        except Exception as e:raise StorageFailure() from e
    def cleanup_stage(self,key):
        self.guard(key,"staging")
        # Delete only explicit exact key versions, not any prefix neighbor.
        try:
            entries=[];markers={}
            while True:
                p=self.client.list_object_versions(Bucket=self.bucket,Prefix=key,**markers)
                entries.extend({"Key":x["Key"],"VersionId":x["VersionId"]} for x in p.get("Versions",[])+p.get("DeleteMarkers",[]) if x["Key"]==key)
                if len(entries)>10000:raise StorageFailure()
                if not p.get("IsTruncated"):break
                markers={"KeyMarker":p["NextKeyMarker"],"VersionIdMarker":p["NextVersionIdMarker"]}
            for e in entries:self.client.delete_object(Bucket=self.bucket,**e)
            # A readback is required; no implicit success from delete markers.
            p=self.client.list_object_versions(Bucket=self.bucket,Prefix=key)
            return not p.get("IsTruncated") and not any(x["Key"]==key for x in p.get("Versions",[])+p.get("DeleteMarkers",[]))
        except Exception as e:raise StorageFailure() from e
