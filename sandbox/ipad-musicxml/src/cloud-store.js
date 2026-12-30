import {sha256} from './cloud-auth.js';
import {ApiError} from './cloud-api.js';
import {loadSaved,saveScore} from './storage.js';
const DB='bassnote-p2-library',STORE='entries';
const fail=code=>new Error(code);
const conflictCodes=['stale-head','stale-metadata','duplicate','score-deleted'];
const branchKey=b=>b==='original'?'original':b==='four-string'?'four':null;
function database(){return new Promise((resolve,reject)=>{
 const r=indexedDB.open(DB,2);
 r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE,{keyPath:'id'})};
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(fail('cloud-store-blocked'));
})}
async function transact(mode,fn){
 const db=await database();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),s=tx.objectStore(STORE);let result;
  tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??fail('cloud-transaction-aborted'));
  try{fn(s,v=>{result=v},()=>tx.abort())}catch(e){tx.abort();reject(e)}
 })}finally{db.close()}
}
function read(id){return transact('readonly',(s,done)=>{const r=s.get(id);r.onsuccess=()=>done(r.result??null)})}
function all(){return transact('readonly',(s,done)=>{const r=s.getAll();r.onsuccess=()=>done(r.result)})}
function insert(value){return transact('readwrite',(s,done)=>{const r=s.add(value);r.onsuccess=()=>done(value)})}
function change(id,allowed,patch,extra){
 return transact('readwrite',(s,done,abort)=>{const r=s.get(id);r.onsuccess=()=>{
  const value=r.result;if(!value||!allowed.includes(value.state)){done(false);return}
  const updated={...value,...patch};s.put(updated);if(extra)s.put(extra(updated));done(updated);
 }})
}
const draftId=id=>'draft:'+id;
const linkId=(localId,branch)=>'link:'+localId+':'+branch;
export class CloudStore{
 async park(localId,branch,intent){
  const row=await loadSaved(localId),key=branchKey(branch),source=key?row?.[key]:null;
  if(!source||!(source.bytes instanceof Uint8Array)||!source.bytes.length||source.bytes.length>4*1024*1024)throw fail('local-source-missing');
  const bytes=source.bytes.slice(),hash=await sha256(bytes);
  const request={...intent,branch,filename:source.name,sha256:hash,size:bytes.length};
  if(typeof request.opId!=='string')throw fail('op-id-required');
  const old=await this.getDraft(request.opId);
  if(old){if(JSON.stringify(old.request)!==JSON.stringify(request)||old.localId!==localId||old.request.sha256!==hash)throw fail('operation-mismatch');return old}
  // Bytes, branch and base revision are frozen in one IndexedDB transaction.
  return insert({id:draftId(request.opId),kind:'draft',opId:request.opId,localId,request,bytes,originalSnapshot:{name:row.original.name,bytes:row.original.bytes.slice()},fourSnapshot:row.four?{name:row.four.name,bytes:row.four.bytes.slice()}:null,state:'pending',createdAt:Date.now()});
 }
 getDraft(id){return read(draftId(id))}
 async drafts(){return (await all()).filter(x=>x.kind==='draft')}
 async links(){return (await all()).filter(x=>x.kind==='link')}
 async claimUpload(id,uploadId){
  return transact('readwrite',(s,done)=>{const r=s.get(draftId(id));r.onsuccess=()=>{
   const d=r.result;if(!d||!['pending','stage-retry'].includes(d.state)||(d.uploadId&&d.uploadId!==uploadId)){done(false);return}
   const updated={...d,state:'stage-unknown',uploadId};s.put(updated);done(updated)
  }})
 }
 async rejectedStage(id){return change(draftId(id),['stage-unknown'],{state:'stage-retry'})}
 async pinStage(id,version){return change(draftId(id),['stage-unknown'],{state:'committing',pinnedVersionId:version})}
 async stopStage(id,status){
  if(!['abandoned','expired'].includes(status.state))throw fail('unconfirmed-terminal');
  return change(draftId(id),['pending','stage-unknown','stage-retry','committing'],{state:'abandoned',terminalState:status.state,cleanupAfter:status.cleanupAfter??null})
 }
 async restartDraft(id,opId,manual){
  if(manual!==true||typeof opId!=='string'||opId===id)throw fail('manual-confirmation-required');
  // Check and create in one transaction, so double-taps cannot fork a draft.
  return transact('readwrite',(s,done,abort)=>{const r=s.get(draftId(id));r.onsuccess=()=>{
   const d=r.result;if(!d||d.state!=='abandoned'){abort();return}
   const fresh={id:draftId(opId),kind:'draft',opId,localId:d.localId,request:{...d.request,opId},bytes:d.bytes,originalSnapshot:d.originalSnapshot,fourSnapshot:d.fourSnapshot,state:'pending',createdAt:Date.now(),restartOf:id};
   s.add(fresh);s.put({...d,state:'restarted',restartedAs:opId});done(fresh)
  }})
 }
 async conflict(id,detail){
  const d=await this.getDraft(id);if(!d)return false;
  return change(draftId(id),detail.code==='score-not-found'?['pending']:['pending','committing','stage-unknown','stage-retry'],{state:'conflict',conflict:{code:detail.code??'conflict',current:detail.current??null,scoreId:detail.scoreId??null}})
 }
 async recordReceipt(id,receipt){
  const d=await this.getDraft(id);if(!d||receipt.opId!==d.opId||receipt.sha256!==d.request.sha256||receipt.size!==d.request.size||receipt.branch!==d.request.branch||typeof receipt.scoreId!=='string'||typeof receipt.revisionId!=='string')throw fail('receipt-mismatch');
  if(d.state==='committed')return d.receipt;
  const updated=await change(draftId(id),['pending','committing','stage-unknown','stage-retry'],{state:'committed',receipt},()=>({id:linkId(d.localId,d.request.branch),kind:'link',localId:d.localId,branch:d.request.branch,scoreId:receipt.scoreId,revisionId:receipt.revisionId,sha256:receipt.sha256,size:receipt.size,recordingId:d.request.recordingId,songId:d.request.songId,songTitle:d.request.songTitle,recordingLabel:d.request.recordingLabel,title:d.request.scoreTitle??d.request.songTitle}));
  if(!updated){const current=await this.getDraft(id);if(current?.state==='committed'&&current.receipt.revisionId===receipt.revisionId)return current.receipt;throw fail('receipt-state-conflict')}return receipt;
 }
 async copyDraft(id,name,opId){
  const d=await this.getDraft(id);if(!d||d.state!=='conflict'||!name.trim()||name.length>100)throw fail('invalid-copy');
  const key=branchKey(d.request.branch);
  if(!d.originalSnapshot)throw fail('source-missing');
  const original=key==='original'?{name:d.request.filename,source:d.bytes}:{name:d.originalSnapshot.name,source:d.originalSnapshot.bytes};
  const four=key==='four'?{name:d.request.filename,source:d.bytes}:d.fourSnapshot?{name:d.fourSnapshot.name,source:d.fourSnapshot.bytes}:null;
  const localId=await saveScore({original,...(four?{four}:{})});
  // A deleted or missing source is not an active copy parent. Explicitly create an
  // independent song/recording/score identity without reviving the old one.
  const deleted=['score-deleted','score-not-found'].includes(d.conflict?.code);
  const intent={...d.request,opId,mode:deleted?'new':'copy',scoreTitle:name,branch:'original',expectedRevision:null};
  if(deleted){intent.songId=crypto.randomUUID();intent.recordingId=crypto.randomUUID();delete intent.copyOf}
  else intent.copyOf=d.request.copyOf??d.request.scoreId??d.conflict?.scoreId;
  delete intent.scoreId;delete intent.filename;delete intent.size;delete intent.sha256;
  const newDraft=await this.park(localId,'original',intent);
  return {localId,draft:newDraft};
 }
 async prepareDownload({scoreId,original,four,metadata={}}){
  if(!original?.bytes)throw fail('original-required');
  const localId=crypto.randomUUID(),id='download:'+localId;
  const item={id,kind:'download',state:'prepared',localId,scoreId,original,four:four??null,metadata};
  await insert(item);return item;
 }
 async finishDownload(item){
  // App has already validated each byte array with the D reader; after a crash
  // compare exact immutable byte copies before marking the sidecar complete.
  let existing=await loadSaved(item.localId);
  if(!existing){
   await saveScore({id:item.localId,original:{name:item.original.filename,source:item.original.bytes},...(item.four?{four:{name:item.four.filename,source:item.four.bytes}}:{})});
   existing=await loadSaved(item.localId);
  }
  for(const [k,v] of [['original',item.original],['four',item.four]]){
   if(!v){if(existing[k])throw fail('download-readback-mismatch');continue}
   if(!existing[k]||existing[k].name!==v.filename||await sha256(existing[k].bytes)!==v.sha256||existing[k].bytes.length!==v.bytes.length)throw fail('download-readback-mismatch');
  }
  await transact('readwrite',(s,done)=>{
   const r=s.get(item.id);r.onsuccess=()=>{
    if(!r.result||r.result.state!=='prepared'){done(false);return}
    for(const [k,v] of [['original',item.original],['four-string',item.four]])if(v)s.put({id:linkId(item.localId,k),kind:'link',localId:item.localId,branch:k,scoreId:item.scoreId,revisionId:v.revisionId,sha256:v.sha256,size:v.bytes.length,...item.metadata});
    s.put({...r.result,state:'verified'});done(true);
   }
  });return item.localId;
 }
 async recoverDownloads(){return (await all()).filter(x=>x.kind==='download'&&x.state==='prepared')}
}
async function applyOperationStatus(store,id,status){
 if(status.state==='committed')return {state:'committed',receipt:await store.recordReceipt(id,status.receipt)};
 if(status.state==='rejected'&&conflictCodes.includes(status.rejection?.code)){
  const {code,current,scoreId}=status.rejection;
  await store.conflict(id,{code,current,scoreId});throw new ApiError(409,code,{current,scoreId});
 }
 if(['abandoned','expired'].includes(status.state)){await store.stopStage(id,status);return {state:'abandoned'};}
 if(status.state!=='pending')throw fail('operation-terminal');
 return {state:'pending'};
}
export async function reconcileStage(store,api,id,manual,stop=false){
 if(manual!==true)throw fail('manual-confirmation-required');
 const d=await store.getDraft(id);
 if(!d||!['pending','stage-unknown','stage-retry','committing'].includes(d.state)||(d.state!=='pending'&&!d.uploadId))throw fail('unexpected-draft-state');
 // First read: no upload, commit or new operation. A lost stop response can
 // be reconciled by repeating the read without repeating the write.
 const path='/api/operations/'+encodeURIComponent(id);
 let status;
 try{status=await api.request(path)}
 catch(e){
  // No reservation seen at this instant is not proof of a terminal op.
  // Keep the same frozen intent; another tab could be beginning it.
  if(d.state==='pending'&&!d.uploadId&&e.status===404&&e.code==='operation-not-found')return {state:'not-started'};
  throw e;
 }
 if(status.state!=='pending')return applyOperationStatus(store,id,status);
 const uploadId=status.uploadId;
 if(typeof uploadId!=='string'||!uploadId||(d.uploadId&&d.uploadId!==uploadId))throw fail('invalid-upload-id');
 if(stop!==true)return applyOperationStatus(store,id,status);
 const fenced=await api.request(path+'/abandon','POST',{uploadId});
 if(fenced.state==='pending')throw fail('unconfirmed-terminal');
 return applyOperationStatus(store,id,fenced);
}
export async function syncDraft(store,api,id,manual){
 if(manual!==true)throw fail('manual-confirmation-required');
 let d=await store.getDraft(id);if(!d)throw fail('draft-missing');
 if(d.state==='committed')return d.receipt;
 if(d.state==='conflict')throw fail('conflict-preserved');
 if(await sha256(d.bytes)!==d.request.sha256||d.bytes.length!==d.request.size)throw fail('draft-checksum');
 try{
  if(d.state==='stage-unknown')throw fail('unknown-upload-preserved');
  if(d.state==='pending'||d.state==='stage-retry'){
   let u;
   try{u=await api.request('/api/uploads','POST',d.request)}catch(e){
    // Only the exact missing-parent response at initiation proves this intent
    // could not reserve. Never replace a concurrently claimed upload.
    const parent=d.request.mode==='revise'?d.request.scoreId:d.request.mode==='copy'?d.request.copyOf:null;
    if(parent&&d.state==='pending'&&!d.uploadId&&e.status===404&&e.code==='score-not-found')await store.conflict(id,{code:e.code,scoreId:parent});
    throw e;
   }
   if(u.state==='committed')return store.recordReceipt(id,u.receipt);
   if(typeof u.uploadId!=='string'||!u.uploadId)throw fail('invalid-upload-id');
   if(!await store.claimUpload(id,u.uploadId))throw fail('operation-in-progress');
   let pinned;
   try{pinned=await api.upload(u,d.bytes,d.request.filename,d.request.sha256)}
   catch(e){if(e.code==='upload-definitively-rejected')await store.rejectedStage(id);throw e}
   if(!await store.pinStage(id,pinned))throw fail('operation-in-progress');
   d=await store.getDraft(id);
  }else if(d.state==='committing'){
   const status=await api.request('/api/operations/'+encodeURIComponent(id));
   const resolved=await applyOperationStatus(store,id,status);
   if(resolved.state==='committed')return resolved.receipt;
   if(resolved.state!=='pending')throw fail('operation-terminal');
  }else throw fail('unexpected-draft-state');
  const rec=await api.request('/api/uploads/'+encodeURIComponent(d.uploadId)+'/commit','POST',{opId:id,pinnedVersionId:d.pinnedVersionId});
  return store.recordReceipt(id,rec);
 }catch(e){
  if(e.status===409&&conflictCodes.includes(e.code))await store.conflict(id,{code:e.code,...e.detail});
  throw e;
 }
}
