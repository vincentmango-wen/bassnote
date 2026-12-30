import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium,webkit} from 'playwright-core';
let server,browser,base;
before(async()=>{
 server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;if(!/^\/[a-z0-9-]+\.js$/.test(path)&&path!=='/')throw Error();
 if(path==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><body></body></html>')}
 res.setHeader('Content-Type','text/javascript');if(path==='/shell.js')return res.end("export const VERSION='mock';export const ASSETS={}");
 res.end(await readFile(new URL('../src'+path,import.meta.url)));}catch{res.statusCode=404;res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 browser=process.env.WEBKIT_PATH?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-dev-shm-usage']});
});
after(async()=>{await browser?.close();await new Promise(r=>server?.close(r))});
test('D v1 rows and frozen P2 draft survive old-version write plus return',async()=>{
 const ctx=await browser.newContext();try{let page=await ctx.newPage();await page.goto(base);
 const value=await page.evaluate(async()=>{
  const {saveScore,listSaved,loadSaved}=await import('/storage.js');
  const {CloudStore,syncDraft}=await import('/cloud-store.js');
  const {sha256}=await import('/cloud-auth.js');
  const original=Uint8Array.from([1,2,3]);const four=Uint8Array.from([4,5,6]);
  const id=await saveScore({original:{name:'one.musicxml',source:original},four:{name:'four.musicxml',source:four}});
  const store=new CloudStore();const opId=crypto.randomUUID();
  await store.park(id,'original',{opId,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'one',recordingLabel:'take 1',expectedRevision:null,branch:'original'});
  // D's unmodified legacy save path can add and edit local rows during rollback.
  const second=await saveScore({original:{name:'two.musicxml',source:Uint8Array.from([7,8,9])}});
  await saveScore({id,original:{name:'one.musicxml',source:Uint8Array.from([8,2,3])},four:{name:'four.musicxml',source:four}});
  const draft=await store.getDraft(opId);
  let calls=0;const api={request:async()=>{calls++;throw Error('should not send')}};await syncDraft(store,api,opId,false).catch(()=>{});
  const rows=await listSaved();let dbVersion=await new Promise((resolve,reject)=>{const r=indexedDB.open('bassnote-ipad-local',1);r.onsuccess=()=>{resolve(r.result.version);r.result.close()};r.onerror=()=>reject(r.error)});
  return {dbVersion,calls,rows:rows.length,second:[...(await loadSaved(second)).original.bytes],draft:[...draft.bytes],hash:draft.request.sha256,expected:await sha256(original)};
 });assert.deepEqual(value,{dbVersion:1,calls:0,rows:2,second:[7,8,9],draft:[1,2,3],hash:value.expected,expected:value.expected});
 await page.reload();assert.equal(await page.evaluate(async()=> (await new (await import('/cloud-store.js')).CloudStore().drafts()).length),1);
 }finally{await ctx.close()}
});
test('manual synchronization retries identical pinned commit, records receipt once, preserves conflict draft',async()=>{
 const ctx=await browser.newContext();try{let page=await ctx.newPage();await page.goto(base);
 const result=await page.evaluate(async()=>{
 const {saveScore}=await import('/storage.js');const {CloudStore,syncDraft}=await import('/cloud-store.js');
 const {ApiError}=await import('/cloud-api.js');
 const id=await saveScore({original:{name:'one.musicxml',source:new Uint8Array([1,2,3])}});
 const store=new CloudStore(),op=crypto.randomUUID();await store.park(id,'original',{opId:op,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'one',recordingLabel:'one',expectedRevision:null,branch:'original'});
 let attempts=0,uploads=0;const d=await store.getDraft(op);const receipt={opId:op,sha256:d.request.sha256,size:3,branch:'original',scoreId:'server-score',revisionId:'r1',filename:'one.musicxml'};
 const api={request:async(path,method,body)=>{if(path==='/api/uploads')return {uploadId:'up',fields:{}};if(path.startsWith('/api/operations'))return {state:'pending'};if(path.endsWith('/commit')){if(++attempts===1)throw Error('lost');if(body.pinnedVersionId!=='pinned')throw Error('wrong pinned');return receipt}},upload:async()=>{uploads++;return 'pinned'}};
 await syncDraft(store,api,op,true).catch(()=>{});await syncDraft(store,api,op,true);
 const row=await store.getDraft(op);const second=crypto.randomUUID();await store.park(id,'original',{...d.request,opId:second});
 const bad={request:async()=>{throw new ApiError(409,'stale-head',{current:'r2'})}};
 await syncDraft(store,bad,second,true).catch(()=>{});
 return {attempts,uploads,state:row.state,conflict:(await store.getDraft(second)).state,draft:[...(await store.getDraft(second)).bytes]};
 });assert.deepEqual(result,{attempts:2,uploads:1,state:'committed',conflict:'conflict',draft:[1,2,3]});
 }finally{await ctx.close()}
});
test('conflict copy uses frozen original/four and explicit name, leaves previous draft and legacy row intact',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const result=await page.evaluate(async()=>{
  const {saveScore,loadSaved}=await import('/storage.js'),{CloudStore}=await import('/cloud-store.js');
  const id=await saveScore({original:{name:'o.musicxml',source:new Uint8Array([1,2])},four:{name:'f.musicxml',source:new Uint8Array([3,4])}});
  const store=new CloudStore(),op=crypto.randomUUID();
  await store.park(id,'four-string',{opId:op,mode:'revise',songTitle:'Original song',recordingLabel:'Take',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),scoreId:crypto.randomUUID(),expectedRevision:crypto.randomUUID()});
  await store.conflict(op,{code:'stale-head',current:'other'});
  await saveScore({id,original:{name:'o.musicxml',source:new Uint8Array([9,9])}});
  const copy=await store.copyDraft(op,'My copy',crypto.randomUUID()),old=await loadSaved(id),fresh=await loadSaved(copy.localId);
  return {name:copy.draft.request.scoreTitle,original:[...fresh.original.bytes],four:[...fresh.four.bytes],old:[...old.original.bytes],state:(await store.getDraft(op)).state,distinct:copy.localId!==id}
 });assert.deepEqual(result,{name:'My copy',original:[1,2],four:[3,4],old:[9,9],state:'conflict',distinct:true});
 }finally{await ctx.close()}
});

test('lost terminal conflict response reconciles the frozen draft without another upload or commit',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const result=await page.evaluate(async()=>{
  const {saveScore,loadSaved}=await import('/storage.js'),{CloudStore,syncDraft}=await import('/cloud-store.js');
  const id=await saveScore({original:{name:'one.musicxml',source:new Uint8Array([1,2,3])},four:{name:'four.musicxml',source:new Uint8Array([4,5,6])}});
  const store=new CloudStore(),op=crypto.randomUUID(),scoreId=crypto.randomUUID(),latest=crypto.randomUUID();
  await store.park(id,'original',{opId:op,mode:'revise',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),scoreId,songTitle:'one',recordingLabel:'take',expectedRevision:crypto.randomUUID()});
  let uploads=0,commits=0,reads=0;const api={request:async(path)=>{if(path==='/api/uploads')return {uploadId:'up'};if(path.endsWith('/commit')){commits++;throw Error('lost HTTP response')}if(path==='/api/operations/'+op){reads++;return {state:'rejected',receipt:null,rejection:{code:'stale-head',current:latest}}}throw Error('unexpected request')},upload:async()=>{uploads++;return 'pinned'}};
  await syncDraft(store,api,op,true).catch(()=>{});const before=(await store.getDraft(op)).state;
  await syncDraft(store,api,op,true).catch(()=>{});const d=await store.getDraft(op);
  await syncDraft(store,api,op,true).catch(()=>{});
  const copy=d.state==='conflict'?await store.copyDraft(op,'Kept copy',crypto.randomUUID()):null;
  return {before,state:d.state,code:d.conflict?.code??null,current:d.conflict?.current===latest,bytes:[...d.bytes],uploads,commits,reads,copy:copy?[...(await loadSaved(copy.localId)).four.bytes]:null,copyOf:copy?.draft.request.copyOf===scoreId};
 });assert.deepEqual(result,{before:'committing',state:'conflict',code:'stale-head',current:true,bytes:[1,2,3],uploads:1,commits:1,reads:1,copy:[4,5,6],copyOf:true});
 }finally{await ctx.close()}
});

test('definitive staging rejection retries the same operation only by manual action',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const r=await page.evaluate(async()=>{
  const {saveScore}=await import('/storage.js'),{CloudStore,syncDraft}=await import('/cloud-store.js'),{ApiError}=await import('/cloud-api.js');
  const store=new CloudStore(),op=crypto.randomUUID(),localId=await saveScore({original:{name:'one.musicxml',source:new Uint8Array([1,2,3])}});
  await store.park(localId,'original',{opId:op,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'one',recordingLabel:'take',expectedRevision:null});
  let begins=[],sends=0,commits=0;const d=await store.getDraft(op);
  const api={request:async(path,method,body)=>{if(path==='/api/uploads'){begins.push(body.opId);return {uploadId:'up'}}if(path.endsWith('/commit')){commits++;return {opId:op,sha256:d.request.sha256,size:3,branch:'original',scoreId:'s',revisionId:'r1'}}},upload:async()=>{if(++sends===1)throw new ApiError(403,'upload-definitively-rejected');return 'pinned'}};
  await syncDraft(store,api,op,true).catch(()=>{});const before=(await store.getDraft(op)).state;
  await syncDraft(store,api,op,false).catch(()=>{});if(before==='stage-retry')await syncDraft(store,api,op,true);
  return {before,sends,commits,same:begins.length===2&&begins.every(x=>x===op),state:(await store.getDraft(op)).state};
 });assert.deepEqual(r,{before:'stage-retry',sends:2,commits:1,same:true,state:'committed'});
 }finally{await ctx.close()}
});
test('unknown stage can be read, explicitly fenced and restarted from frozen bytes without automatic sending',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const r=await page.evaluate(async()=>{
  const {saveScore,loadSaved}=await import('/storage.js'),{CloudStore,syncDraft,reconcileStage}=await import('/cloud-store.js');
  const store=new CloudStore(),op=crypto.randomUUID(),newOp=crypto.randomUUID(),localId=await saveScore({original:{name:'one.musicxml',source:new Uint8Array([1,2,3])},four:{name:'four.musicxml',source:new Uint8Array([4,5])}});
  await store.park(localId,'original',{opId:op,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'one',recordingLabel:'take',expectedRevision:null});
  let begins=0,sends=0,reads=0,stops=0,terminal=false;
  const api={request:async(path,method,body)=>{if(path==='/api/uploads'){begins++;return {uploadId:'up'}}if(path.endsWith('/abandon')){if(body.uploadId!=='up')throw Error('bad upload');stops++;terminal=true;throw Error('stop response lost')}if(path==='/api/operations/'+op){reads++;return {state:terminal?'abandoned':'pending',receipt:null,uploadId:'up',cleanupAfter:99}}throw Error('unexpected write')},upload:async()=>{sends++;throw Error('lost')}};
  await syncDraft(store,api,op,true).catch(()=>{});const first=(await store.getDraft(op)).state;
  await syncDraft(store,api,op,true).catch(()=>{});
  const available=typeof reconcileStage==='function';
  if(!available)return {first,available};
  await reconcileStage(store,api,op,true,false);const checked=(await store.getDraft(op)).state;
  let guarded=false;try{await store.restartDraft(op,newOp,true)}catch{guarded=true}
  await reconcileStage(store,api,op,true,true).catch(()=>{});const afterLost=(await store.getDraft(op)).state;
  await reconcileStage(store,api,op,true,false);const final=(await store.getDraft(op)).state;
  await saveScore({id:localId,original:{name:'one.musicxml',source:new Uint8Array([8,9])}});
  const fresh=await store.restartDraft(op,newOp,true),again=await store.restartDraft(op,crypto.randomUUID(),true).catch(()=>null);
  return {first,available,checked,guarded,afterLost,final,old:(await store.getDraft(op)).state,newState:fresh.state,bytes:[...fresh.bytes],four:[...fresh.fourSnapshot.bytes],local:[...(await loadSaved(localId)).original.bytes],begins,sends,reads,stops,again:again===null};
 });assert.deepEqual(r,{first:'stage-unknown',available:true,checked:'stage-unknown',guarded:true,afterLost:'stage-unknown',final:'abandoned',old:'restarted',newState:'pending',bytes:[1,2,3],four:[4,5],local:[8,9],begins:1,sends:1,reads:3,stops:1,again:true});
 }finally{await ctx.close()}
});

test('read-only unknown-stage reconciliation accepts a verified committed receipt without stop or resend',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const r=await page.evaluate(async()=>{
  const {saveScore}=await import('/storage.js'),{CloudStore,syncDraft,reconcileStage}=await import('/cloud-store.js');
  const store=new CloudStore(),op=crypto.randomUUID(),localId=await saveScore({original:{name:'one.musicxml',source:new Uint8Array([1,2,3])}});
  await store.park(localId,'original',{opId:op,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'one',recordingLabel:'take',expectedRevision:null});
  const d=await store.getDraft(op),receipt={opId:op,sha256:d.request.sha256,size:3,branch:'original',scoreId:'s',revisionId:'r1'};
  let reads=0,writes=0,sends=0;const api={request:async(path)=>{if(path==='/api/uploads'){writes++;return {uploadId:'up'}}if(path==='/api/operations/'+op){reads++;return {state:'committed',receipt}}writes++;throw Error('unexpected write')},upload:async()=>{sends++;throw Error('lost')}};
  await syncDraft(store,api,op,true).catch(()=>{});await reconcileStage(store,api,op,true,true);
  return {state:(await store.getDraft(op)).state,reads,writes,sends,links:(await store.links()).length};
 });assert.deepEqual(r,{state:'committed',reads:1,writes:1,sends:1,links:1});
 }finally{await ctx.close()}
});

test('lost begin response recovers exact reserved upload, fences once and restarts frozen draft',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const r=await page.evaluate(async()=>{
  const {saveScore}=await import('/storage.js'),{CloudStore,syncDraft,reconcileStage}=await import('/cloud-store.js'),{ApiError}=await import('/cloud-api.js');
  const store=new CloudStore(),op=crypto.randomUUID(),newOp=crypto.randomUUID(),localId=await saveScore({original:{name:'one.musicxml',source:new Uint8Array([1,2,3])},four:{name:'four.musicxml',source:new Uint8Array([4,5])}});
  await store.park(localId,'original',{opId:op,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'one',recordingLabel:'take',expectedRevision:null});
  let reserved=false,terminal=false,reads=0,begins=0,stops=0,sends=0;
  const api={request:async(path,method,body)=>{
   if(path==='/api/uploads'){begins++;if(body.opId!==op)throw Error('changed op');if(reserved)throw new ApiError(409,'operation-terminal-or-expired');reserved=true;throw Error('lost begin response')}
   if(path==='/api/operations/'+op){reads++;if(!reserved)throw new ApiError(404,'operation-not-found');return terminal?{state:'abandoned',receipt:null,cleanupAfter:99}:{state:'pending',receipt:null,uploadId:'reserved-id',expiresAt:1}}
   if(path.endsWith('/abandon')){if(body.uploadId!=='reserved-id')throw Error('bad upload');stops++;terminal=true;throw Error('lost stop response')}
   throw Error('unexpected request')
  },upload:async()=>{sends++;throw Error('unexpected upload')}};
  const absent=await reconcileStage(store,api,op,true,true);
  await syncDraft(store,api,op,true).catch(()=>{});await syncDraft(store,api,op,true).catch(()=>{});
  const before=await store.getDraft(op);
  const checked=await reconcileStage(store,api,op,true,false);
  await reconcileStage(store,api,op,true,true).catch(()=>{});
  const fixed=await reconcileStage(store,api,op,true,false);
  const fresh=await store.restartDraft(op,newOp,true);
  return {absent:absent.state,before:before.state,noUploadId:!before.uploadId,checked:checked.state,fixed:fixed.state,old:(await store.getDraft(op)).state,newState:fresh.state,bytes:[...fresh.bytes],four:[...fresh.fourSnapshot.bytes],reads,begins,stops,sends};
 });assert.deepEqual(r,{absent:'not-started',before:'pending',noUploadId:true,checked:'pending',fixed:'abandoned',old:'restarted',newState:'pending',bytes:[1,2,3],four:[4,5],reads:4,begins:2,stops:1,sends:0});
 }finally{await ctx.close()}
});

test('expired lost commit can be read, explicitly stopped and restarted without another upload',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const r=await page.evaluate(async()=>{
  const {saveScore,loadSaved}=await import('/storage.js'),{CloudStore,syncDraft,reconcileStage}=await import('/cloud-store.js'),{ApiError}=await import('/cloud-api.js');
  const store=new CloudStore(),op=crypto.randomUUID(),freshOp=crypto.randomUUID(),localId=await saveScore({original:{name:'one.musicxml',source:new Uint8Array([1,2,3])},four:{name:'four.musicxml',source:new Uint8Array([4,5])}});
  await store.park(localId,'original',{opId:op,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'one',recordingLabel:'take',expectedRevision:null});
  let begins=0,sends=0,commits=0,reads=0,stops=0,terminal=false,expired=false;
  const expiresAt=Math.floor(Date.now()/1000)-86400;
  const api={request:async(path,method='GET',body)=>{
   if(path==='/api/uploads'){begins++;return {uploadId:'up'}}
   if(path.endsWith('/commit')){commits++;if(expired)throw new ApiError(409,'operation-terminal-or-expired');throw Error('commit request never delivered')}
   if(path==='/api/operations/'+op){if(method!=='GET')throw Error('status must be read-only');reads++;return terminal?{state:'abandoned',cleanupAfter:99}:{state:'pending',uploadId:'up',expiresAt}}
   if(path.endsWith('/abandon')){if(method!=='POST'||body.uploadId!=='up')throw Error('wrong stop');stops++;terminal=true;throw Error('stop response lost')}
   throw Error('unexpected request')
  },upload:async()=>{sends++;return 'pinned'}};
  await syncDraft(store,api,op,true).catch(()=>{});expired=true;await syncDraft(store,api,op,true).catch(()=>{});
  const initial=(await store.getDraft(op)).state;
  const result=await reconcileStage(store,api,op,true,false);
  let premature=false;try{await store.restartDraft(op,freshOp,true)}catch{premature=true}
  await reconcileStage(store,api,op,true,true).catch(()=>{});
  const uncertain=(await store.getDraft(op)).state;
  const confirmed=await reconcileStage(store,api,op,true,false);
  await saveScore({id:localId,original:{name:'one.musicxml',source:new Uint8Array([9])}});
  const fresh=await store.restartDraft(op,freshOp,true);
  return {initial,checked:result.state,premature,uncertain,confirmed:confirmed.state,old:(await store.getDraft(op)).state,newState:fresh.state,bytes:[...fresh.bytes],four:[...fresh.fourSnapshot.bytes],local:[...(await loadSaved(localId)).original.bytes],begins,sends,commits,reads,stops};
 });assert.deepEqual(r,{initial:'committing',checked:'pending',premature:true,uncertain:'committing',confirmed:'abandoned',old:'restarted',newState:'pending',bytes:[1,2,3],four:[4,5],local:[9],begins:1,sends:1,commits:2,reads:4,stops:1});
 }finally{await ctx.close()}
});

test('committing stop reconciliation retains a receipt if commit won the race',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const r=await page.evaluate(async()=>{
  const {saveScore}=await import('/storage.js'),{CloudStore,syncDraft,reconcileStage}=await import('/cloud-store.js');
  const store=new CloudStore(),op=crypto.randomUUID(),localId=await saveScore({original:{name:'one.musicxml',source:new Uint8Array([1,2,3])}});
  const d=await store.park(localId,'original',{opId:op,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'one',recordingLabel:'take',expectedRevision:null});
  const receipt={opId:op,sha256:d.request.sha256,size:3,branch:'original',scoreId:'s',revisionId:'r1'};
  let reads=0,stops=0,sends=0,commits=0;
  const api={request:async(path,method,body)=>{if(path==='/api/uploads')return {uploadId:'up'};if(path.endsWith('/commit')){commits++;throw Error('lost response')}if(path.endsWith('/abandon')){stops++;if(body.uploadId!=='up')throw Error('bad upload');return {state:'committed',receipt}}if(path==='/api/operations/'+op){reads++;return {state:'pending',uploadId:'up'}}throw Error('unexpected')},upload:async()=>{sends++;return 'pinned'}};
  await syncDraft(store,api,op,true).catch(()=>{});
  const fixed=await reconcileStage(store,api,op,true,true);
  const restarted=await store.restartDraft(op,crypto.randomUUID(),true).catch(()=>null);
  return {state:fixed.state,local:(await store.getDraft(op)).state,links:(await store.links()).length,reads,stops,sends,commits,restarted:restarted!==null};
 });assert.deepEqual(r,{state:'committed',local:'committed',links:1,reads:1,stops:1,sends:1,commits:1,restarted:false});
 }finally{await ctx.close()}
});

test('deleted parent conflict creates independent new original while preserving both frozen variants',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const r=await page.evaluate(async()=>{
  const {saveScore,loadSaved}=await import('/storage.js'),{CloudStore,syncDraft}=await import('/cloud-store.js'),{ApiError}=await import('/cloud-api.js'),{sha256}=await import('/cloud-auth.js');
  const id=await saveScore({original:{name:'o.musicxml',source:new Uint8Array([1,2])},four:{name:'f.musicxml',source:new Uint8Array([3,4])}});
  const store=new CloudStore(),op=crypto.randomUUID(),scoreId=crypto.randomUUID(),songId=crypto.randomUUID(),recordingId=crypto.randomUUID();
  await store.park(id,'four-string',{opId:op,mode:'revise',songTitle:'Original song',recordingLabel:'Take',songId,recordingId,scoreId,expectedRevision:crypto.randomUUID()});
  await syncDraft(store,{request:async path=>{if(path==='/api/uploads')return {uploadId:'up'};throw new ApiError(409,'score-deleted')},upload:async()=> 'pinned'},op,true).catch(()=>{});
  await saveScore({id,original:{name:'o.musicxml',source:new Uint8Array([9,9])}});
  const copy=await store.copyDraft(op,'Independent copy',crypto.randomUUID()),newRequest=copy.draft.request,original=await loadSaved(copy.localId),old=await store.getDraft(op);
  // Submit only the new original using the unchanged API contract; parent IDs and copyOf cannot be reused.
  let newBegins=0,newSends=0;
  const newScore=crypto.randomUUID();
  const api={request:async(path,method,body)=>{if(path==='/api/uploads'){newBegins++;if(body.mode!=='new'||body.scoreId!==undefined||body.copyOf!==undefined||body.expectedRevision!==null||body.recordingId===recordingId||body.songId===songId)throw Error('not independent');return {uploadId:'new-up'}}if(path.endsWith('/commit'))return {opId:newRequest.opId,sha256:newRequest.sha256,size:newRequest.size,branch:'original',scoreId:newScore,revisionId:'r1'};throw Error('unexpected')},upload:async()=>{newSends++;return 'new-pinned'}};
  await syncDraft(store,api,newRequest.opId,true);
  const links=await store.links(),d=await store.getDraft(newRequest.opId);
  return {mode:newRequest.mode,copyOf:'copyOf'in newRequest,oldScore:'scoreId'in newRequest,base:newRequest.expectedRevision,title:newRequest.scoreTitle,branch:newRequest.branch,original:[...original.original.bytes],four:[...original.four.bytes],oldFrozen:[...old.bytes],oldState:old.state,oldCode:old.conflict.code,oldRow:[...(await loadSaved(id)).original.bytes],newState:d.state,hash:newRequest.sha256===await sha256(new Uint8Array([1,2])),newBegins,newSends,links:links.map(l=>({localId:l.localId===copy.localId,scoreId:l.scoreId===newScore,branch:l.branch}))};
 });assert.deepEqual(r,{mode:'new',copyOf:false,oldScore:false,base:null,title:'Independent copy',branch:'original',original:[1,2],four:[3,4],oldFrozen:[3,4],oldState:'conflict',oldCode:'score-deleted',oldRow:[9,9],newState:'committed',hash:true,newBegins:1,newSends:1,links:[{localId:true,scoreId:true,branch:'original'}]});
 }finally{await ctx.close()}
});

test('begin-time missing revision or copy parent preserves frozen draft and permits only an explicit independent copy',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const results=await page.evaluate(async()=>{
  const {saveScore,loadSaved}=await import('/storage.js'),{CloudStore,syncDraft}=await import('/cloud-store.js'),{ApiError}=await import('/cloud-api.js');
  const results=[];
  for(const mode of ['revise','copy']){
   const id=await saveScore({original:{name:'o.musicxml',source:new Uint8Array([1,2])},four:{name:'f.musicxml',source:new Uint8Array([3,4])}});
   const store=new CloudStore(),op=crypto.randomUUID(),parent=crypto.randomUUID(),songId=crypto.randomUUID(),recordingId=crypto.randomUUID();
   await store.park(id,mode==='revise'?'four-string':'original',{opId:op,mode,songTitle:'Song',recordingLabel:'Take',songId,recordingId,...(mode==='revise'?{scoreId:parent,expectedRevision:crypto.randomUUID()}:{copyOf:parent,expectedRevision:null})});
   let calls=[],uploads=0;const api={request:async(path,method)=>{calls.push([path,method]);throw new ApiError(404,'score-not-found')},upload:async()=>{uploads++;throw Error('never upload')}};
   let errors=[];for(let i=0;i<2;i++)try{await syncDraft(store,api,op,true)}catch(e){errors.push(e.message)}
   const old=await store.getDraft(op);await saveScore({id,original:{name:'o.musicxml',source:new Uint8Array([9,9])}});
   let fresh=null;if(old.state==='conflict')fresh=await store.copyDraft(op,'Independent',crypto.randomUUID());
   const saved=fresh?await loadSaved(fresh.localId):null,req=fresh?.draft.request;
   results.push({mode,state:old.state,code:old.conflict?.code,parent:old.conflict?.scoreId===parent,oldBytes:[...old.bytes],calls,uploads,errors,independent:req?.mode==='new'&&!('scoreId'in req)&&!('copyOf'in req)&&req.songId!==songId&&req.recordingId!==recordingId&&req.expectedRevision===null&&req.branch==='original',freshState:fresh?.draft.state,original:saved?[...saved.original.bytes]:null,four:saved?[...saved.four.bytes]:null,oldState:(await store.getDraft(op)).state,links:(await store.links()).length});
  }return results;
 });for(const r of results)assert.deepEqual(r,{mode:r.mode,state:'conflict',code:'score-not-found',parent:true,oldBytes:r.mode==='revise'?[3,4]:[1,2],calls:[['/api/uploads','POST']],uploads:0,errors:['score-not-found','conflict-preserved'],independent:true,freshState:'pending',original:[1,2],four:[3,4],oldState:'conflict',links:0});
 }finally{await ctx.close()}
});

test('only the exact begin-time parent 404 is a recoverable conflict; other errors retain operation state',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const result=await page.evaluate(async()=>{
  const {saveScore}=await import('/storage.js'),{CloudStore,syncDraft}=await import('/cloud-store.js'),{ApiError}=await import('/cloud-api.js');
  const id=await saveScore({original:{name:'o.musicxml',source:new Uint8Array([1,2])}}),store=new CloudStore();const states=[];
  for(const [mode,status,code,phase] of [['new',404,'score-not-found','begin'],['revise',404,'unknown','begin'],['revise',503,'score-not-found','begin'],['revise',404,'score-not-found','commit'],['revise',404,'score-not-found','concurrent']]){
   const op=crypto.randomUUID();await store.park(id,'original',{opId:op,mode,songTitle:'Song',recordingLabel:'Take',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),...(mode==='revise'?{scoreId:crypto.randomUUID(),expectedRevision:crypto.randomUUID()}:{expectedRevision:null})});
   const api={request:async path=>{if(phase==='commit'&&path==='/api/uploads')return {uploadId:'up'};if(phase==='concurrent'){await store.claimUpload(op,'other-up');await store.pinStage(op,'other-version')}throw new ApiError(status,code)},upload:async()=> 'pinned'};
   await syncDraft(store,api,op,true).catch(()=>{});const d=await store.getDraft(op);states.push([d.state,d.conflict?.code??null,d.pinnedVersionId??null]);
  }return states;
 });assert.deepEqual(result,[['pending',null,null],['pending',null,null],['pending',null,null],['committing',null,'pinned'],['committing',null,'other-version']]);
 }finally{await ctx.close()}
});

test('copy conflict without score detail preserves parent and allows confirmed recovery when parent persists or disappears',async()=>{
 const ctx=await browser.newContext();try{const page=await ctx.newPage();await page.goto(base);
 const outcomes=await page.evaluate(async()=>{
  const {saveScore,loadSaved}=await import('/storage.js'),{CloudStore,syncDraft}=await import('/cloud-store.js'),{ApiError}=await import('/cloud-api.js');
  const outcomes=[];
  for(const missing of [false,true]){
   const store=new CloudStore(),id=await saveScore({original:{name:'o.musicxml',source:new Uint8Array([1,2])},four:{name:'f.musicxml',source:new Uint8Array([3,4])}}),op=crypto.randomUUID(),parent=crypto.randomUUID(),songId=crypto.randomUUID(),recordingId=crypto.randomUUID();
   await store.park(id,'original',{opId:op,mode:'copy',copyOf:parent,songTitle:'Song',scoreTitle:'First copy',recordingLabel:'Take',songId,recordingId,expectedRevision:null});
   await syncDraft(store,{request:async path=>{if(path==='/api/uploads')return {uploadId:'up'};throw new ApiError(409,'stale-metadata')},upload:async()=> 'pinned'},op,true).catch(()=>{});
   await saveScore({id,original:{name:'o.musicxml',source:new Uint8Array([9,9])}});
   const second=await store.copyDraft(op,'Second copy',crypto.randomUUID()),pending=second.draft,source=await loadSaved(second.localId);let begins=0,uploads=0;
   let statusError=null;try{await syncDraft(store,{request:async(path,method,body)=>{
    if(path==='/api/uploads'){begins++;if(body.copyOf!==parent)throw new ApiError(400,'invalid-id');if(missing)throw new ApiError(404,'score-not-found');return {uploadId:'second-up'}}
    return {opId:pending.opId,sha256:pending.request.sha256,size:pending.request.size,branch:'original',scoreId:crypto.randomUUID(),revisionId:'r1'};
   },upload:async()=>{uploads++;return 'second-pinned'}},pending.opId,true)}catch(e){statusError=e.message}
   const after=await store.getDraft(pending.opId),old=await store.getDraft(op);let independent=null;
   if(after.state==='conflict'&&after.conflict?.code==='score-not-found'){
    const result=await store.copyDraft(pending.opId,'Independent',crypto.randomUUID()),r=result.draft.request,row=await loadSaved(result.localId);
    independent={mode:r.mode,noParent:!('copyOf'in r)&&!('scoreId'in r),fresh:r.songId!==songId&&r.recordingId!==recordingId,original:[...row.original.bytes],four:[...row.four.bytes],state:result.draft.state};
   }
   outcomes.push({missing,parent:pending.request.copyOf===parent,copyMode:pending.request.mode,sameRecording:pending.request.recordingId===recordingId&&pending.request.songId===songId,original:[...source.original.bytes],four:[...source.four.bytes],oldState:old.state,oldCode:old.conflict.code,oldBytes:[...old.bytes],oldRow:[...(await loadSaved(id)).original.bytes],state:after.state,statusError,begins,uploads,independent,secondState:(await store.getDraft(pending.opId)).state});
  }return outcomes;
 });for(const r of outcomes)assert.deepEqual(r,{missing:r.missing,parent:true,copyMode:'copy',sameRecording:true,original:[1,2],four:[3,4],oldState:'conflict',oldCode:'stale-metadata',oldBytes:[1,2],oldRow:[9,9],state:r.missing?'conflict':'committed',statusError:r.missing?'score-not-found':null,begins:1,uploads:r.missing?0:1,independent:r.missing?{mode:'new',noParent:true,fresh:true,original:[1,2],four:[3,4],state:'pending'}:null,secondState:r.missing?'conflict':'committed'});
 }finally{await ctx.close()}
});
