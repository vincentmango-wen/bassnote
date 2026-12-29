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
