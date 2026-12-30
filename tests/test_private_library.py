import unittest
import hashlib
from pathlib import Path
from uuid import uuid4
from bassnote.private_library import Library, MemoryRepo, MemoryObjects, LibraryError, validate_musicxml, authorize

SAMPLE=Path("fixtures/night-road-01/answer.musicxml").read_bytes()
XML=b'<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n'+SAMPLE.split(b"?>",1)[-1].lstrip()
# Use exactly one declaration if existing fixture does not already include it.
if b'<!DOCTYPE' in SAMPLE: XML=SAMPLE
sha=lambda b:hashlib.sha256(b).hexdigest()
uid=lambda:str(uuid4())
class PrivateLibraryTests(unittest.TestCase):
 def setUp(self):
  self.now=1700000000
  self.repo=MemoryRepo()
  self.objects=MemoryObjects()
  self.svc=Library(self.repo,self.objects,clock=lambda:self.now,owner="owner-1",cursor_key=b"local-test",max_bytes=500_000_000)
  self.claims={"iss":"issuer","client_id":"client","exp":self.now+60,"token_use":"access","scope":"library/read library/write","sub":"owner-1"}
 def req(self,**kw):
  base=dict(opId=uid(),recordingId=uid(),songId=uid(),songTitle="Synthetic study",recordingLabel="take 1",mode="new",branch="original",expectedRevision=None,filename="original.musicxml",size=len(XML),sha256=sha(XML));base.update(kw);return base
 def upload(self,request,source=XML,commit=True):
  u=self.svc.begin(request);v=self.objects.put_staging(u["key"],source)
  return self.svc.commit(u["uploadId"],request["opId"],v) if commit else (u,v)
 def expect_error(self,status,fn):
  with self.assertRaises(LibraryError) as e:fn()
  self.assertEqual(e.exception.status,status)
 def test_auth_fail_closed_and_token_type(self):
  self.assertEqual(authorize(self.claims,"issuer","client","owner-1",self.now,"library/read"),"owner-1")
  for patch in [dict(sub="other"),dict(token_use="id"),dict(client_id="bad"),dict(iss="wrong"),dict(exp=self.now),dict(scope="other")]:
   self.assertRaises(LibraryError,authorize,{**self.claims,**patch},"issuer","client","owner-1",self.now,"library/read")
  self.assertRaises(LibraryError,authorize,self.claims,"issuer","client",None,self.now,"library/read")
  self.assertRaises(LibraryError,authorize,None,"issuer","client","owner-1",self.now,"library/read")
 def test_standard_dtd_source_bytes_and_forbidden_declarations(self):
  self.assertEqual(validate_musicxml(XML,"a.musicxml"),sha(XML))
  for bad in [XML.replace(b"www.musicxml.org",b"untrusted.invalid"),b'<!DOCTYPE score-partwise [<!ENTITY x SYSTEM "file:///x">]><score-partwise/>',b'<score-partwise/>',XML+b'\x00']:
   self.expect_error(422,lambda:validate_musicxml(bad,"a.musicxml"))
 def test_stage_pinned_replay_receipt_and_integrity(self):
  req=self.req();u,v=self.upload(req,commit=False)
  self.objects.put_staging(u["key"],b"bad later version")
  rec=self.svc.commit(u["uploadId"],req["opId"],v)
  self.assertEqual(self.svc.commit(u["uploadId"],req["opId"],v),rec)
  self.assertEqual(self.svc.op_status(req["opId"])["receipt"],rec)
  self.assertEqual(len(self.svc.revisions(rec["scoreId"],"original")),1)
  self.assertEqual(self.objects.read_committed(self.svc.download(rec["scoreId"],rec["revisionId"])["key"],rec["versionId"]),XML)
  self.expect_error(409,lambda:self.svc.begin({**req,"filename":"changed.musicxml"}))
 def test_hash_wrong_and_version_wrong_do_not_publish(self):
  req=self.req();u,v=self.upload(req,b"not the declared file",False)
  self.expect_error(422,lambda:self.svc.commit(u["uploadId"],req["opId"],v))
  self.assertEqual(self.svc.list_scores()["items"],[])
  req=self.req();u=self.svc.begin(req)
  self.expect_error(422,lambda:self.svc.commit(u["uploadId"],req["opId"],"wrong-version"))
 def test_two_same_base_one_conflict_independent_four(self):
  first=self.req();a=self.upload(first)
  update=lambda **kw:self.req(mode="revise",scoreId=a["scoreId"],recordingId=first["recordingId"],songId=first["songId"],expectedRevision=a["revisionId"],**kw)
  req1,req2=update(),update()
  u1,v1=self.upload(req1,commit=False);u2,v2=self.upload(req2,commit=False)
  b=self.svc.commit(u1["uploadId"],req1["opId"],v1)
  self.expect_error(409,lambda:self.svc.commit(u2["uploadId"],req2["opId"],v2))
  four=self.req(mode="revise",scoreId=a["scoreId"],recordingId=first["recordingId"],songId=first["songId"],branch="four-string",expectedRevision=None)
  f=self.upload(four)
  self.assertEqual(self.svc.get_score(a["scoreId"])["heads"]["original"]["revisionId"],b["revisionId"])
  self.assertEqual(self.svc.get_score(a["scoreId"])["heads"]["four-string"]["revisionId"],f["revisionId"])
  self.assertEqual(len(self.svc.revisions(a["scoreId"],"original")),2)
 def test_duplicates_and_explicit_copy(self):
  r=self.req();a=self.upload(r)
  duplicate={**r,"opId":uid()}
  self.expect_error(409,lambda:self.svc.begin(duplicate))
  copy={**duplicate,"opId":uid(),"mode":"copy","copyOf":a["scoreId"]}
  b=self.upload(copy)
  self.assertNotEqual(a["scoreId"],b["scoreId"])
  self.assertEqual(self.svc.get_score(b["scoreId"])["copyOf"],a["scoreId"])
 def test_soft_delete_restore_and_expiry(self):
  r=self.req();a=self.upload(r);sid=a["scoreId"]
  m=self.svc.get_score(sid)
  deleted=self.svc.delete_score(sid,uid(),m["metadataVersion"])
  self.assertEqual(self.svc.list_scores()["items"],[])
  self.expect_error(404,lambda:self.svc.download(sid,a["revisionId"]))
  self.assertEqual(self.svc.list_scores(deleted=True)["items"][0]["scoreId"],sid)
  restored=self.svc.restore_score(sid,uid(),deleted["metadataVersion"])
  self.assertEqual(restored["scoreId"],sid)
  d=self.svc.delete_score(sid,uid(),restored["metadataVersion"])
  self.now+=30*86400
  self.expect_error(409,lambda:self.svc.restore_score(sid,uid(),d["metadataVersion"]))
  self.assertEqual(self.svc.list_scores(deleted=True)["items"][0]["scoreId"],sid)
 def test_rejected_stale_canonical_is_fenced_then_reclaimed(self):
  r=self.req();a=self.upload(r)
  req1={**r,"opId":uid(),"mode":"revise","scoreId":a["scoreId"],"expectedRevision":a["revisionId"]}
  req2={**req1,"opId":uid()}
  u1,v1=self.upload(req1,commit=False);u2,v2=self.upload(req2,commit=False)
  self.svc.commit(u1["uploadId"],req1["opId"],v1)
  self.expect_error(409,lambda:self.svc.commit(u2["uploadId"],req2["opId"],v2))
  self.assertEqual(self.svc.op_status(req2["opId"])["state"],"rejected")
  self.assertFalse(self.svc.cleanup_rejected(req2["opId"]))
  self.now+=86400
  self.assertTrue(self.svc.cleanup_rejected(req2["opId"]))
  self.assertEqual(len(self.svc.revisions(a["scoreId"],"original")),2)
  self.expect_error(409,lambda:self.svc.commit(u2["uploadId"],req2["opId"],v2))
 def test_lost_stale_commit_response_has_durable_rejection_details(self):
  r=self.req();a=self.upload(r)
  r1={**r,"opId":uid(),"mode":"revise","scoreId":a["scoreId"],"expectedRevision":a["revisionId"]}
  r2={**r1,"opId":uid()}
  u1,v1=self.upload(r1,commit=False);u2,v2=self.upload(r2,commit=False)
  newest=self.svc.commit(u1["uploadId"],r1["opId"],v1)
  with self.assertRaises(LibraryError) as err:self.svc.commit(u2["uploadId"],r2["opId"],v2)
  self.assertEqual(err.exception.code,"stale-head")
  self.assertEqual(self.svc.op_status(r2["opId"]),{"state":"rejected","receipt":None,"rejection":{"code":"stale-head","current":newest["revisionId"]}})
  self.now+=86400;self.assertTrue(self.svc.cleanup_rejected(r2["opId"]))
  self.assertEqual(self.svc.op_status(r2["opId"])["rejection"],{"code":"stale-head","current":newest["revisionId"]})
  self.assertEqual(len(self.svc.revisions(a["scoreId"],"original")),2)
 def test_unreserved_reactivation_respects_active_and_reserved_song_limit(self):
  self.svc.max_songs=3
  original=self.req();a=self.upload(original);self.upload(self.req())
  delayed=self.req(songId=original["songId"])
  u,v=self.upload(delayed,commit=False)
  self.assertEqual(self.svc.op(delayed["opId"])["reserveSong"],0)
  self.svc.delete_score(a["scoreId"],uid(),self.svc.get_score(a["scoreId"])["metadataVersion"])
  third=self.req();u3,v3=self.upload(third,commit=False)
  # Even a pending reservation must be counted rather than consumed by this upload.
  with self.assertRaises(LibraryError) as err:self.svc.commit(u["uploadId"],delayed["opId"],v)
  self.assertEqual(err.exception.code,"usage-review-required")
  self.assertEqual(self.svc.op_status(delayed["opId"])["state"],"pending")
  self.assertEqual(self.repo.get("QUOTA")["songs"],1)
  b=self.svc.commit(u3["uploadId"],third["opId"],v3)
  with self.assertRaises(LibraryError) as err:self.svc.commit(u["uploadId"],delayed["opId"],v)
  self.assertEqual(err.exception.code,"usage-review-required")
  self.assertEqual(self.svc.list_scores()["usage"]["activeSongs"],2)
  self.svc.delete_score(b["scoreId"],uid(),self.svc.get_score(b["scoreId"])["metadataVersion"])
  self.svc.commit(u["uploadId"],delayed["opId"],v)
  self.assertEqual(self.svc.list_scores()["usage"]["activeSongs"],2)
  self.assertEqual(self.repo.get("QUOTA")["reservedSongs"],0)
 def test_first_pinned_version_stays_frozen_on_unknown_commit(self):
  r=self.req();u,v=self.upload(r,commit=False)
  original=self.repo.transact
  def fail_publish(writes):
   if any("#REV#" in w.key for w in writes): raise __import__('bassnote.private_library',fromlist=['StorageFailure']).StorageFailure()
   return original(writes)
  self.repo.transact=fail_publish
  self.expect_error(503,lambda:self.svc.commit(u["uploadId"],r["opId"],v))
  self.repo.transact=original
  v2=self.objects.put_staging(u["key"],XML)
  self.expect_error(409,lambda:self.svc.commit(u["uploadId"],r["opId"],v2))
  self.svc.commit(u["uploadId"],r["opId"],v)
 def test_delete_restore_fences_upload_started_before_metadata_change(self):
  first=self.req();a=self.upload(first)
  r={**first,"opId":uid(),"mode":"revise","scoreId":a["scoreId"],"expectedRevision":a["revisionId"]}
  u,v=self.upload(r,commit=False)
  m=self.svc.get_score(a["scoreId"])
  d=self.svc.delete_score(a["scoreId"],uid(),m["metadataVersion"])
  self.svc.restore_score(a["scoreId"],uid(),d["metadataVersion"])
  self.expect_error(409,lambda:self.svc.commit(u["uploadId"],r["opId"],v))
  self.assertEqual(len(self.svc.revisions(a["scoreId"],"original")),1)
 def test_committed_stage_cleanup_releases_only_staging_reservation(self):
  r=self.req();a=self.upload(r);q=self.repo.get("QUOTA")
  self.assertEqual(q["bytes"],len(XML));self.assertEqual(q["reserved"],len(XML))
  self.assertFalse(self.svc.cleanup_committed(r["opId"]))
  self.now+=301
  self.assertTrue(self.svc.cleanup_committed(r["opId"]))
  q=self.repo.get("QUOTA");self.assertEqual(q["bytes"],len(XML));self.assertEqual(q["reserved"],0)
  self.assertEqual(self.objects.read_committed(a["key"],a["versionId"]),XML)
 def test_expired_pending_operation_fences_replay_and_releases_reserved_usage(self):
  r=self.req();u,v=self.upload(r,commit=False)
  self.assertFalse(self.svc.expire_pending(r["opId"]))
  self.now+=86400+301
  self.assertTrue(self.svc.expire_pending(r["opId"]))
  self.assertEqual(self.svc.op_status(r["opId"])["state"],"expired")
  self.expect_error(409,lambda:self.svc.begin(r))
  self.expect_error(409,lambda:self.svc.commit(u["uploadId"],r["opId"],v))
  self.assertEqual(self.repo.get("QUOTA")["reserved"],0)
  self.assertEqual(self.svc.list_scores()["items"],[])
 def test_pending_status_recovers_lost_begin_response_without_credentials_or_mutation(self):
  r=self.req()
  self.expect_error(404,lambda:self.svc.op_status(r["opId"]))
  u=self.svc.begin(r);q=self.repo.get("QUOTA")
  self.now+=301
  self.expect_error(409,lambda:self.svc.begin(r))
  self.assertEqual(self.svc.op_status(r["opId"]),{"state":"pending","receipt":None,"uploadId":u["uploadId"],"expiresAt":u["expiresAt"]})
  self.assertEqual(self.repo.get("QUOTA"),q)
  self.assertEqual(self.svc.abandon_upload(r["opId"],u["uploadId"])["state"],"abandoned")
  self.assertEqual(self.repo.get("QUOTA"),q)
 def test_abandon_fences_commit_and_retains_staging_until_grace(self):
  r=self.req();u,v=self.upload(r,commit=False)
  q=self.repo.get("QUOTA")
  self.expect_error(404,lambda:self.svc.abandon_upload(r["opId"],uid()))
  result=self.svc.abandon_upload(r["opId"],u["uploadId"])
  self.assertEqual(result["state"],"abandoned")
  self.assertEqual(self.svc.abandon_upload(r["opId"],u["uploadId"]),result)
  self.assertEqual(self.svc.op_status(r["opId"]),result)
  self.assertEqual(self.repo.get("QUOTA"),q)
  self.assertEqual(self.objects.read_stage(u["key"],v,len(XML)),XML)
  self.expect_error(409,lambda:self.svc.commit(u["uploadId"],r["opId"],v))
  self.expect_error(409,lambda:self.svc.begin(r))
  self.assertFalse(self.svc.expire_pending(r["opId"]))
  self.now=result["cleanupAfter"]
  self.assertTrue(self.svc.expire_pending(r["opId"]))
  self.assertEqual(self.repo.get("QUOTA")["reserved"],0)
  self.assertEqual(self.svc.list_scores()["items"],[])
  self.assertEqual(self.svc.op_status(r["opId"])["state"],"abandoned")
 def test_commit_deadline_expired_but_pending_can_be_explicitly_fenced(self):
  r=self.req();u,v=self.upload(r,commit=False);q=self.repo.get("QUOTA")
  self.now=u["expiresAt"]+86400-900
  with self.assertRaises(LibraryError) as err:self.svc.commit(u["uploadId"],r["opId"],v)
  self.assertEqual(err.exception.code,"operation-terminal-or-expired")
  self.assertEqual(self.svc.op_status(r["opId"]),{"state":"pending","receipt":None,"uploadId":u["uploadId"],"expiresAt":u["expiresAt"]})
  self.assertEqual(self.repo.get("QUOTA"),q)
  stopped=self.svc.abandon_upload(r["opId"],u["uploadId"])
  self.assertEqual(stopped["state"],"abandoned")
  self.assertEqual(self.repo.get("QUOTA"),q)
  self.assertEqual(self.objects.read_stage(u["key"],v,len(XML)),XML)
  self.expect_error(409,lambda:self.svc.commit(u["uploadId"],r["opId"],v))
  self.assertEqual(self.svc.list_scores()["items"],[])
 def test_deleted_parent_requires_independent_new_original_and_retains_old_score(self):
  r=self.req();a=self.upload(r);sid=a["scoreId"]
  revise={**r,"opId":uid(),"mode":"revise","scoreId":sid,"expectedRevision":a["revisionId"]}
  up,v=self.upload(revise,commit=False)
  deleted=self.svc.delete_score(sid,uid(),self.svc.get_score(sid)["metadataVersion"])
  with self.assertRaises(LibraryError) as err:self.svc.commit(up["uploadId"],revise["opId"],v)
  self.assertEqual(err.exception.code,"score-deleted")
  self.assertEqual(self.svc.op_status(revise["opId"])["rejection"]["code"],"score-deleted")
  self.expect_error(404,lambda:self.svc.begin({**r,"opId":uid(),"mode":"copy","copyOf":sid}))
  draft=self.req(songTitle=r["songTitle"],scoreTitle="Independent copy",recordingLabel=r["recordingLabel"])
  receipt=self.upload(draft)
  self.assertNotEqual(receipt["scoreId"],sid)
  new=self.svc.get_score(receipt["scoreId"])
  self.assertEqual(new["title"],"Independent copy")
  self.assertIsNone(new["copyOf"])
  self.assertNotEqual(new["songId"],r["songId"])
  self.assertNotEqual(new["recordingId"],r["recordingId"])
  self.assertIsNone(new["heads"].get("four-string"))
  self.assertEqual(self.svc.list_scores(deleted=True)["items"][0]["metadataVersion"],deleted["metadataVersion"])
  self.assertEqual(self.objects.read_committed(a["key"],a["versionId"]),XML)
  self.assertEqual(self.objects.read_committed(receipt["key"],receipt["versionId"]),XML)
 def test_begin_missing_parent_rejects_before_reservation(self):
  r=self.req();receipt=self.upload(r);sid=receipt["scoreId"]
  self.svc.delete_score(sid,uid(),self.svc.get_score(sid)["metadataVersion"])
  quota=self.repo.get("QUOTA")
  for intent in [{"mode":"revise","scoreId":sid,"expectedRevision":receipt["revisionId"]},{"mode":"copy","copyOf":sid,"expectedRevision":None}]:
   req={**r,"opId":uid(),**intent}
   with self.assertRaises(LibraryError) as err:self.svc.begin(req)
   self.assertEqual((err.exception.status,err.exception.code),(404,"score-not-found"))
   self.assertIsNone(self.repo.get("OP#"+req["opId"]))
   self.assertEqual(self.repo.get("QUOTA"),quota)
   with self.assertRaises(LibraryError) as status:self.svc.op_status(req["opId"])
   self.assertEqual((status.exception.status,status.exception.code),(404,"operation-not-found"))
  self.assertEqual(self.objects.read_committed(receipt["key"],receipt["versionId"]),XML)
  self.assertEqual(self.svc.list_scores()["items"],[])
 def test_copy_parent_deleted_or_restored_rejects_stale_metadata_without_score_detail(self):
  for restore_parent in (False,True):
   with self.subTest(restored=restore_parent):
    r=self.req();parent=self.upload(r);sid=parent["scoreId"]
    copying={**r,"opId":uid(),"mode":"copy","copyOf":sid}
    up,v=self.upload(copying,commit=False)
    deleted=self.svc.delete_score(sid,uid(),self.svc.get_score(sid)["metadataVersion"])
    if restore_parent:self.svc.restore_score(sid,uid(),deleted["metadataVersion"])
    with self.assertRaises(LibraryError) as err:self.svc.commit(up["uploadId"],copying["opId"],v)
    self.assertEqual((err.exception.status,err.exception.code),(409,"stale-metadata"))
    self.assertNotIn("scoreId",self.svc.op_status(copying["opId"])["rejection"])
    retry={**copying,"opId":uid()}
    if restore_parent:
     receipt=self.upload(retry);self.assertNotEqual(receipt["scoreId"],sid)
     self.assertEqual(self.svc.get_score(receipt["scoreId"])["copyOf"],sid)
    else:
     with self.assertRaises(LibraryError) as missing:self.svc.begin(retry)
     self.assertEqual((missing.exception.status,missing.exception.code),(404,"score-not-found"))
     self.assertIsNone(self.repo.get("OP#"+retry["opId"]))
    self.assertEqual(self.objects.read_committed(parent["key"],parent["versionId"]),XML)
 def test_abandon_after_commit_returns_existing_receipt_without_deleting(self):
  r=self.req();u,v=self.upload(r,commit=False)
  receipt=self.svc.commit(u["uploadId"],r["opId"],v)
  self.assertEqual(self.svc.abandon_upload(r["opId"],u["uploadId"]),{"state":"committed","receipt":receipt})
  self.assertEqual(self.objects.read_committed(receipt["key"],receipt["versionId"]),XML)
 def test_commit_winning_the_abandon_compare_and_swap_returns_receipt(self):
  r=self.req();u,v=self.upload(r,commit=False)
  transact=self.repo.transact;receipt=None
  def commit_first(writes):
   nonlocal receipt
   if any(w.key=="OP#"+r["opId"] and isinstance(w.value,dict) and w.value.get("state")=="abandoned" for w in writes):
    self.repo.transact=transact
    receipt=self.svc.commit(u["uploadId"],r["opId"],v)
   return transact(writes)
  self.repo.transact=commit_first
  result=self.svc.abandon_upload(r["opId"],u["uploadId"])
  self.assertIsNotNone(receipt);self.assertEqual(result,{"state":"committed","receipt":receipt})
  self.assertEqual(len(self.svc.revisions(receipt["scoreId"],"original")),1)
 def test_lost_db_success_response_reconciles_receipt(self):
  r=self.req();u,v=self.upload(r,commit=False)
  transact=self.repo.transact
  def lose_response(writes):
   transact(writes)
   if any("#REV#" in w.key for w in writes):raise __import__('bassnote.private_library',fromlist=['StorageFailure']).StorageFailure()
  self.repo.transact=lose_response
  receipt=self.svc.commit(u["uploadId"],r["opId"],v)
  self.repo.transact=transact
  self.assertEqual(self.svc.commit(u["uploadId"],r["opId"],v),receipt)
  self.assertEqual(len(self.svc.revisions(receipt["scoreId"],"original")),1)
 def test_revision_history_pages_are_bound_and_usage_is_visible(self):
  first=self.req();a=self.upload(first);head=a["revisionId"]
  for i in range(51):
   rec=self.upload({**first,"opId":uid(),"mode":"revise","scoreId":a["scoreId"],"expectedRevision":head})
   head=rec["revisionId"]
  first_page=self.svc.list_revisions(a["scoreId"],"original")
  self.assertEqual(len(first_page["items"]),50)
  self.assertIsNotNone(first_page["cursor"])
  tail=self.svc.list_revisions(a["scoreId"],"original",first_page["cursor"])
  self.assertEqual(len(tail["items"]),2)
  self.expect_error(400,lambda:self.svc.list_revisions(a["scoreId"],"four-string",first_page["cursor"]))
  usage=self.svc.list_scores()["usage"];self.assertEqual(usage["activeSongs"],1)
  self.assertEqual(usage["retainedBytes"],len(XML)*52)
 def test_cursor_is_owner_bound_and_restore_branch_only(self):
  cursor=self.svc.cursor(uid(),False)
  other=Library(self.repo,self.objects,clock=lambda:self.now,owner="owner-2",cursor_key=b"local-test")
  self.expect_error(400,lambda:other.list_scores(cursor))
  first=self.req();a=self.upload(first)
  r={**first,"opId":uid(),"mode":"revise","scoreId":a["scoreId"],"expectedRevision":a["revisionId"]}
  b=self.upload(r)
  restored=self.svc.undo(a["scoreId"],a["revisionId"],uid(),"original",b["revisionId"])
  self.assertNotEqual(restored["revisionId"],a["revisionId"])
  self.assertEqual(restored["undoTarget"],a["revisionId"])
  self.assertEqual(restored["sha256"],a["sha256"])
  self.assertEqual(len(self.svc.revisions(a["scoreId"],"original")),3)
 def test_quota_and_orphan_failure_does_not_expose(self):
  tiny=Library(self.repo,self.objects,clock=lambda:self.now,owner="owner-1",cursor_key=b"k",max_bytes=len(XML))
  self.expect_error(409,lambda:tiny.begin(self.req()))
  r=self.req();u,v=self.upload(r,commit=False);self.repo.fail_next=True
  self.expect_error(503,lambda:self.svc.commit(u["uploadId"],r["opId"],v))
  self.assertEqual(self.svc.list_scores()["items"],[])
  receipt=self.svc.commit(u["uploadId"],r["opId"],v)
  self.assertEqual(len(self.svc.revisions(receipt["scoreId"],"original")),1)
if __name__=="__main__":unittest.main()
