import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createServer as createHttpsServer} from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import {test,before,after} from 'node:test';
import {chromium,webkit} from 'playwright-core';
let browser,server,origin;
before(async()=>{
 const build=spawnSync(process.execPath,['build.mjs'],{encoding:'utf8'});assert.equal(build.status,0,build.stderr);
 server=createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost'),name=u.pathname==='/'?'index.html':u.pathname.slice(1);try{
  if(name.includes('..')||name.startsWith('api/')){res.statusCode=404;return res.end()}
  res.setHeader('Content-Type',({html:'text/html',js:'text/javascript',css:'text/css',musicxml:'application/xml'})[name.split('.').at(-1)]??'application/octet-stream');res.setHeader('Cache-Control','no-store');
  res.end(await readFile(new URL('../dist/'+name,import.meta.url)))}catch{res.statusCode=404;res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 browser=process.env.WEBKIT_PATH?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-dev-shm-usage']});
});
after(async()=>{await browser?.close();await new Promise(r=>server?.close(r))});
test('library signed out, local scores survive and no upload or private listing occurs at all sizes',async()=>{
 for(const [width,height] of [[320,800],[390,844],[820,1100],[1180,820],[1200,900]]){
  const ctx=await browser.newContext({viewport:{width,height},locale:width===320?'ja-JP':'en-US'});try{const page=await ctx.newPage();const privateRequests=[];page.on('request',r=>{if(r.url().includes('/api/'))privateRequests.push(r.url())});
   await page.goto(origin+'/library.html');await page.locator('#cloud-status').waitFor({state:'visible'});assert.equal(await page.locator('html').getAttribute('lang'),'zh-Hant');
   assert.equal(await page.locator('#login').isVisible(),true);assert.equal(await page.locator('#cloud-filter').isDisabled(),true);assert.equal(await page.locator('#trash').isDisabled(),true);
   await page.evaluate(async()=>{const {saveScore}=await import('/storage.js');const bytes=new Uint8Array(await (await fetch('/assets/night-road-01.musicxml')).arrayBuffer());await saveScore({original:{name:'本機練習.musicxml',source:bytes}})});
   await page.reload();await page.getByRole('button',{name:/本機練習/}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(privateRequests,[]);
   assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length&&b.getBoundingClientRect().height<43.5).map(b=>b.textContent)),[]);
   await page.getByRole('button',{name:/本機練習/}).click();await page.locator('#open-local').click();
   await page.locator('#score svg').first().waitFor({state:'visible'});assert.equal(await page.locator('#four').isDisabled(),true);
  }finally{await ctx.close()}
 }
});

test('local TLS simulated Google/API interaction: explicit upload, conflict copy, private download, trash restore and logout',async t=>{
 // Use actual loopback HTTPS endpoints for the synthetic provider. No external
 // hostname is resolved, even if an engine fails to intercept a request.
 const temp=await mkdtemp(join(tmpdir(),'bassnote-local-tls-'));
 t.after(()=>rm(temp,{recursive:true,force:true}));
 const cert=join(temp,'cert.pem'),priv=join(temp,'key.pem');
 const made=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',priv,'-out',cert],{encoding:'utf8'});assert.equal(made.status,0,made.stderr);
 const tls={key:await readFile(priv),cert:await readFile(cert)};
 let handle=async(_u,_req,res)=>{res.statusCode=503;res.end()};
 const local=async()=>{let srv; srv=createHttpsServer(tls,(req,res)=>{const u=new URL(req.url,'https://127.0.0.1:'+srv.address().port);handle(u,req,res).catch(()=>{res.statusCode=500;res.end()})});await new Promise(r=>srv.listen(0,'127.0.0.1',r));t.after(()=>{srv.closeAllConnections();return new Promise(r=>srv.close(r))});return 'https://127.0.0.1:'+srv.address().port};
 const [A,L,issuer,S]=await Promise.all([local(),local(),local(),local()]),I=issuer+'/pool';
 const cfg={issuer:I,domain:L,clientId:'synthetic-client',origin:A,callback:A+'/auth/callback.html',logout:A+'/library.html',storageOrigin:S,scopes:['openid','email','profile','library/read','library/write']};
 const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);jwk.kid='test';jwk.use='sig';jwk.alg='RS256';
 const encoding=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const sign=async x=>{const p=encoding({alg:'RS256',kid:'test'})+'.'+encoding(x);return p+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,Buffer.from(p))).toString('base64url')};
 const bytes=await readFile(new URL('../dist/assets/night-road-01.musicxml',import.meta.url));
 const {createHash,randomUUID}=await import('node:crypto');const sha=createHash('sha256').update(bytes).digest('hex');
 for(const [width,height] of [[390,844],[820,1100],[1200,900]]){
 const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block',acceptDownloads:true,ignoreHTTPSErrors:true});try{
  const page=await ctx.newPage(),sid=randomUUID(),rid=randomUUID(),songId=randomUUID(),recordingId=randomUUID(),trashId=randomUUID(),recoveryOp=randomUUID(),commitRecoveryOp=randomUUID(),deletedOp=randomUUID(),missingOp=randomUUID(),staleCopyOp=randomUUID(),recordingLabel='合成錄音';
  let authNonce,authChallenge,authState,deleteDone=false,mode='duplicate',uploadReq=null,postCount=0,writes=0,copyTitle=null,unknown=0,stageAbandoned=false,stageReads=0,stageStops=0,stageReserved=false,commitReads=0,commitStops=0,commitAbandoned=false,deletedCopyTitle=null,missingBegins=0;
  const meta={scoreId:sid,title:'合成曲譜',songTitle:'合成曲譜',songId,recordingId,recordingLabel,metadataVersion:1,heads:{original:{revisionId:rid,sequence:1,filename:'synthetic.musicxml',sha256:sha,size:bytes.length}}};
  const cors={'Access-Control-Allow-Origin':A,'Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Expose-Headers':'x-amz-version-id','Cache-Control':'no-store'};
  page.setDefaultTimeout(5000);const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.name));
  handle=async(u,raw,res)=>{
   const chunks=[];for await(const chunk of raw)chunks.push(chunk);const body=Buffer.concat(chunks).toString();
   const req={method:()=>raw.method,headers:()=>raw.headers,postData:()=>body,postDataJSON:()=>JSON.parse(body)},path=u.pathname;
   const route={fulfill:async({status=200,headers={},contentType,body=''})=>{res.writeHead(status,{...headers,...(contentType?{'Content-Type':contentType}:{})});res.end(body)},abort:async()=>{res.statusCode=404;res.end()}};

   if(path==='/favicon.ico')return route.fulfill({status:204});
   const json=(x,status=200)=>route.fulfill({status,contentType:'application/json',headers:cors,body:JSON.stringify(x)});
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   if(u.origin===L&&path==='/oauth2/authorize'){authNonce=u.searchParams.get('nonce');authChallenge=u.searchParams.get('code_challenge');authState=u.searchParams.get('state');return route.fulfill({status:200,contentType:'text/html',body:'<html><body>synthetic authorization</body></html>'})}
   if(u.origin===L&&path==='/oauth2/token'){
    const verifier=new URLSearchParams(req.postData()).get('code_verifier');assert.equal(createHash('sha256').update(verifier).digest('base64url'),authChallenge);
    const exp=Math.floor(Date.now()/1000)+600;
    return json({id_token:await sign({iss:I,sub:'sim',aud:cfg.clientId,token_use:'id',exp,nonce:authNonce}),access_token:await sign({iss:I,sub:'sim',client_id:cfg.clientId,token_use:'access',scope:'library/read library/write',exp}),refresh_token:'discard'})
   }
   if(u.origin===L&&path==='/logout')return route.fulfill({status:200,contentType:'text/html',body:'<html><body>synthetic logout</body></html>'});
   if(u.origin===new URL(I).origin&&path.endsWith('/.well-known/jwks.json'))return json({keys:[jwk]});
   if(u.origin===S&&path==='/staging'&&req.method()==='POST'){postCount++;if(mode==='stage-recovery')return route.fulfill({status:500,headers:cors,body:''});return route.fulfill({status:201,headers:{...cors,'x-amz-version-id':'v1'},body:''})}
   if(u.origin===S&&path==='/download')return route.fulfill({status:200,headers:cors,body:bytes});
   if(u.origin===A&&path.startsWith('/api/')){
    assert.match(req.headers().authorization??'',/^Bearer /);
    if(path==='/api/session')return json({authorized:true});
    if(path==='/api/scores'&&req.method()==='GET')return json({items:u.searchParams.get('deleted')==='true'?(deleteDone?[]:[{...meta,scoreId:trashId,title:'最近刪除譜',restoreUntil:Math.floor(Date.now()/1000)+86400}]):[meta],cursor:null});
    if(path==='/api/uploads'&&req.method()==='POST'){
     writes++;uploadReq=req.postDataJSON();
     if(mode==='duplicate'){mode='copy';return json({error:'duplicate',scoreId:sid},409)}
     if(mode==='missing-parent'){missingBegins++;assert.equal(uploadReq.opId,missingOp);assert.equal(uploadReq.mode,'revise');return json({error:'score-not-found'},404)}
     if(mode==='stage-recovery'){assert.equal(uploadReq.opId,recoveryOp);stageReserved=true;}else if(mode==='deleted-copy'){deletedCopyTitle=uploadReq.scoreTitle;assert.equal(uploadReq.mode,'new');assert.equal(uploadReq.branch,'original');assert.equal(uploadReq.copyOf,undefined);assert.equal(uploadReq.scoreId,undefined);assert.equal(uploadReq.expectedRevision,null);assert.notEqual(uploadReq.recordingId,recordingId);assert.notEqual(uploadReq.songId,songId)}else{if(mode==='copy-retry'&&uploadReq.copyOf!==sid)return json({error:'invalid-id'},400);copyTitle=uploadReq.scoreTitle;assert.equal(uploadReq.copyOf,sid);assert.equal(uploadReq.mode,'copy')}
     return json({state:'pending',uploadId:'up',key:'library/test/staging/up',url:S+'/staging',maxBytes:uploadReq.size,fields:{key:'library/test/staging/up',success_action_status:'201','Content-Type':'application/xml','x-amz-checksum-algorithm':'SHA256','x-amz-checksum-sha256':Buffer.from(uploadReq.sha256,'hex').toString('base64')}});
    }
    if(path==='/api/operations/'+recoveryOp&&req.method()==='GET'){stageReads++;if(!stageReserved)return json({error:'operation-not-found'},404);return json({state:stageAbandoned?'abandoned':'pending',receipt:null,uploadId:'up',cleanupAfter:Math.floor(Date.now()/1000)+86400})}
    if(path==='/api/operations/'+recoveryOp+'/abandon'&&req.method()==='POST'){stageStops++;assert.deepEqual(req.postDataJSON(),{uploadId:'up'});stageAbandoned=true;return json({state:'abandoned',receipt:null,cleanupAfter:Math.floor(Date.now()/1000)+86400})}
    if(path==='/api/operations/'+commitRecoveryOp&&req.method()==='GET'){commitReads++;return json({state:commitAbandoned?'abandoned':'pending',receipt:null,uploadId:'commit-up',expiresAt:Math.floor(Date.now()/1000)-86400,cleanupAfter:Math.floor(Date.now()/1000)+86400})}
    if(path==='/api/operations/'+commitRecoveryOp+'/abandon'&&req.method()==='POST'){commitStops++;assert.deepEqual(req.postDataJSON(),{uploadId:'commit-up'});commitAbandoned=true;return json({state:'abandoned',receipt:null,cleanupAfter:Math.floor(Date.now()/1000)+86400})}
    if(path==='/api/uploads/up/commit'){writes++;assert.equal(req.postDataJSON().pinnedVersionId,'v1');if(mode==='copy-stale')return json({error:'stale-metadata'},409);return json({opId:uploadReq.opId,sha256:uploadReq.sha256,size:uploadReq.size,branch:'original',scoreId:randomUUID(),revisionId:randomUUID()})}
    if(path==='/api/scores/'+sid)return json(meta);
    if(path==='/api/scores/'+sid+'/download')return json({url:S+'/download',sha256:sha,size:bytes.length,filename:'synthetic.musicxml',revisionId:rid,branch:'original'});
    if(path==='/api/scores/'+trashId+'/restore'){writes++;deleteDone=true;return json({scoreId:trashId,metadataVersion:2})}
    return json({error:'unknown'},404)
   }
   if(u.origin===A&&path==='/cloud-config.js')return route.fulfill({contentType:'text/javascript',body:'export const cloudConfig='+JSON.stringify(cfg)});
   if(u.origin===A){
    const name=path==='/'?'index.html':path.slice(1);
    try{let body=await readFile(new URL('../dist/'+name,import.meta.url));if(name.endsWith('.html'))body=body.toString().replace("connect-src 'self';","connect-src 'self' "+L+' '+new URL(I).origin+' '+S+";");
      return route.fulfill({status:200,contentType:({html:'text/html',js:'text/javascript',css:'text/css',musicxml:'application/xml'})[name.split('.').at(-1)]??'application/octet-stream',body})}catch{return route.fulfill({status:404,body:'missing'})}
   }
   unknown++;return route.abort();
  };
  await page.goto(A+'/library.html');await page.locator('#login').waitFor();
  await page.evaluate(async ({opId,commitRecoveryOp,deletedOp,missingOp,staleCopyOp,sid,songId,recordingId,rid})=>{
   const {saveScore}=await import('/storage.js'),{CloudStore}=await import('/cloud-store.js'),st=new CloudStore();
   const raw=new Uint8Array(await(await fetch('/assets/night-road-01.musicxml')).arrayBuffer());
   await saveScore({original:{name:'合成譜.musicxml',source:raw}});
   const localId=await saveScore({original:{name:'復原測試.musicxml',source:raw}});
   await st.park(localId,'original',{opId,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'復原測試',recordingLabel:'合成',expectedRevision:null});
   const commitId=await saveScore({original:{name:'提交復原.musicxml',source:raw}});
   await st.park(commitId,'original',{opId:commitRecoveryOp,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'提交復原',recordingLabel:'合成',expectedRevision:null});
   await st.claimUpload(commitRecoveryOp,'commit-up');await st.pinStage(commitRecoveryOp,'v1');
   const deletedId=await saveScore({original:{name:'刪除衝突.musicxml',source:raw},four:{name:'刪除四弦.musicxml',source:raw}});
   await st.park(deletedId,'four-string',{opId:deletedOp,mode:'revise',songId,recordingId,scoreId:sid,songTitle:'合成曲譜',recordingLabel:'合成錄音',expectedRevision:rid});
   await st.conflict(deletedOp,{code:'score-deleted'});
   const missingId=await saveScore({original:{name:'原譜不存在.musicxml',source:raw},four:{name:'原譜不存在四弦.musicxml',source:raw}});
   await st.park(missingId,'four-string',{opId:missingOp,mode:'revise',songId,recordingId,scoreId:sid,songTitle:'合成曲譜',recordingLabel:'合成錄音',expectedRevision:rid});
   const copyId=await saveScore({original:{name:'既有副本.musicxml',source:raw},four:{name:'既有副本四弦.musicxml',source:raw}});
   await st.park(copyId,'original',{opId:staleCopyOp,mode:'copy',copyOf:sid,songId,recordingId,songTitle:'合成曲譜',scoreTitle:'既有副本',recordingLabel:'合成錄音',expectedRevision:null});
  },{opId:recoveryOp,commitRecoveryOp,deletedOp,missingOp,staleCopyOp,sid,songId,recordingId,rid});await page.reload();
  await page.getByRole('button',{name:/合成譜.musicxml/}).waitFor();
  assert.equal(writes,0);await page.locator('#login').click();await page.waitForURL(L+'/oauth2/authorize?*');await page.goto(cfg.callback+'?state='+authState+'&code=synthetic');try{await page.getByRole('button',{name:/合成曲譜/}).waitFor()}catch(e){console.log('STATE',new URL(page.url()).pathname,(await page.locator('body').innerText()).slice(0,500));throw e}assert.equal(writes,0);
  assert.equal(await page.evaluate(()=>location.search),'');await page.getByRole('button',{name:/合成譜.musicxml/}).click();await page.locator('#save-cloud').click();
  await page.locator('#dialog-fields select').nth(1).selectOption(sid);
  await page.locator('#confirm-action').click();await page.locator('#conflict').waitFor({state:'visible'});assert.equal(writes,1);assert.equal(postCount,0);
  await page.locator('#copy-draft').focus();await page.keyboard.press('Enter');await page.locator('#dialog-fields input').waitFor();assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('#dialog-fields input')),true);await page.locator('#dialog-fields input').fill('特別副本');await page.keyboard.press('Escape');await page.locator('#confirm-dialog').waitFor({state:'hidden'});await page.waitForFunction(()=>document.activeElement===document.querySelector('#copy-draft'));assert.equal(writes,1);
  await page.locator('#copy-draft').click();await page.locator('#dialog-fields input').fill('特別副本');await page.locator('#confirm-action').click();
  await page.getByText('已取得提交收據，正在核對雲端版本。',{exact:true}).waitFor();assert.equal(copyTitle,'特別副本');assert.equal(postCount,1);
  await page.locator('#cloud-filter').click();await page.getByRole('button',{name:/合成曲譜/}).first().click();await page.locator('#download-cloud').click();
  await page.locator('#confirm-action').click();await page.getByText('檔案驗證及本機讀回完成。',{exact:true}).waitFor();
  await page.locator('#trash').click();await page.getByText('最近刪除譜',{exact:true}).waitFor();await page.getByRole('button',{name:'還原至曲庫',exact:true}).click();await page.locator('#confirm-action').click();await page.getByText('已讀回復原結果。',{exact:true}).waitFor();assert.equal(deleteDone,true);
  mode='stage-recovery';await page.locator('#trash-back').click();await page.locator('#local-filter').click();await page.getByRole('button',{name:/復原測試.musicxml/}).click();
  await page.getByRole('button',{name:'核對上傳結果',exact:true}).click();await page.getByText('目前未查到雲端操作；保留同一草稿，可手動同步。',{exact:true}).waitFor();assert.equal(stageReads,1);assert.equal(stageStops,0);
  await page.getByRole('button',{name:'手動同步',exact:true}).click();await page.locator('#confirm-action').click();
  await page.getByText(/上傳結果待確認/).waitFor();assert.equal(postCount,2);assert.deepEqual(await page.locator('#pending button').evaluateAll(bs=>bs.filter(b=>b.getBoundingClientRect().height<43.5).map(b=>b.textContent)),[]);
  await page.getByRole('button',{name:'核對上傳結果',exact:true}).click();await page.getByText('上傳結果仍未確認；不會重送。',{exact:true}).waitFor();assert.equal(stageReads,2);assert.equal(stageStops,0);
  await page.getByRole('button',{name:'停止此同步',exact:true}).focus();await page.keyboard.press('Enter');await page.locator('#cancel-action').click();assert.equal(stageStops,0);
  await page.getByRole('button',{name:'停止此同步',exact:true}).click();await page.locator('#confirm-action').click();await page.getByText(/已停止此同步/).waitFor();assert.equal(stageStops,1);assert.equal(postCount,2);
  await page.getByRole('button',{name:'以原草稿重新建立待同步',exact:true}).click();await page.locator('#confirm-action').click();await page.getByRole('button',{name:'手動同步',exact:true}).waitFor();
  const recovery=await page.evaluate(async id=>{const {CloudStore}=await import('/cloud-store.js'),{sha256}=await import('/cloud-auth.js');const st=new CloudStore(),old=await st.getDraft(id),fresh=await st.getDraft(old.restartedAs);return {old:old.state,newState:fresh.state,hash:await sha256(fresh.bytes)}},recoveryOp);
  assert.deepEqual(recovery,{old:'restarted',newState:'pending',hash:sha});assert.equal(postCount,2);
  await page.getByRole('button',{name:/提交復原.musicxml/}).click();
  await page.getByText(/提交結果待確認/).waitFor();await page.getByRole('button',{name:'核對提交結果',exact:true}).click();
  await page.getByText('提交結果仍未確認；不會重送。',{exact:true}).waitFor();assert.equal(commitReads,1);assert.equal(commitStops,0);
  assert.equal(await page.getByRole('button',{name:'匯出保留草稿',exact:true}).isEnabled(),true);
  assert.deepEqual(await page.locator('#pending button').evaluateAll(bs=>bs.filter(b=>b.getBoundingClientRect().height<43.5).map(b=>b.textContent)),[]);
  await page.getByRole('button',{name:'停止此同步',exact:true}).click();await page.locator('#cancel-action').click();assert.equal(commitStops,0);
  await page.getByRole('button',{name:'停止此同步',exact:true}).click();await page.locator('#confirm-action').click();await page.getByText(/已停止此同步/).waitFor();assert.equal(commitStops,1);assert.equal(commitReads,2);assert.equal(postCount,2);
  await page.getByRole('button',{name:'以原草稿重新建立待同步',exact:true}).click();await page.locator('#confirm-action').click();await page.getByRole('button',{name:'手動同步',exact:true}).waitFor();
  const commitRecovery=await page.evaluate(async id=>{const {CloudStore}=await import('/cloud-store.js'),{sha256}=await import('/cloud-auth.js');const st=new CloudStore(),old=await st.getDraft(id),fresh=await st.getDraft(old.restartedAs);return {old:old.state,newState:fresh.state,hash:await sha256(fresh.bytes)}},commitRecoveryOp);
  assert.deepEqual(commitRecovery,{old:'restarted',newState:'pending',hash:sha});assert.equal(postCount,2);
  mode='deleted-copy';await page.getByRole('button',{name:/刪除衝突.musicxml/}).click();await page.getByRole('button',{name:'查看衝突',exact:true}).click();
  await page.getByText(/原雲端曲譜已刪除/).waitFor();await page.locator('#copy-draft').click();await page.locator('#dialog-fields input').fill('刪除後的獨立副本');
  assert.match(await page.locator('#dialog-copy').innerText(),/不復原或覆寫/);await page.locator('#confirm-action').click();
  await page.getByText('已取得提交收據，正在核對雲端版本。',{exact:true}).waitFor();assert.equal(deletedCopyTitle,'刪除後的獨立副本');assert.equal(postCount,3);
  const deletedCopy=await page.evaluate(async id=>{const {CloudStore}=await import('/cloud-store.js'),{loadSaved}=await import('/storage.js'),{sha256}=await import('/cloud-auth.js');const st=new CloudStore(),old=await st.getDraft(id),fresh=(await st.drafts()).find(d=>d.request.scoreTitle==='刪除後的獨立副本'),row=await loadSaved(fresh.localId),ls=(await st.links()).filter(x=>x.localId===fresh.localId);return {old:old.state,newState:fresh.state,original:await sha256(row.original.bytes),four:await sha256(row.four.bytes),links:ls.map(l=>l.branch)}},deletedOp);
  assert.deepEqual(deletedCopy,{old:'conflict',newState:'committed',original:sha,four:sha,links:['original']});
  mode='missing-parent';await page.getByRole('button',{name:/原譜不存在.musicxml/}).click();await page.getByRole('button',{name:'手動同步',exact:true}).click();await page.locator('#confirm-action').click();
  await page.locator('#conflict').waitFor({state:'visible'});await page.getByText(/原雲端曲譜已不存在/).waitFor();assert.equal(missingBegins,1);assert.equal(postCount,3);
  await page.locator('#copy-draft').click();await page.locator('#dialog-fields input').fill('不存在後的獨立副本');assert.match(await page.locator('#dialog-copy').innerText(),/不復原或覆寫/);
  mode='deleted-copy';await page.locator('#confirm-action').click();await page.getByText('已取得提交收據，正在核對雲端版本。',{exact:true}).waitFor();assert.equal(deletedCopyTitle,'不存在後的獨立副本');assert.equal(postCount,4);assert.equal(missingBegins,1);
  const missingCopy=await page.evaluate(async id=>{const {CloudStore}=await import('/cloud-store.js'),{loadSaved}=await import('/storage.js'),{sha256}=await import('/cloud-auth.js');const st=new CloudStore(),old=await st.getDraft(id),fresh=(await st.drafts()).find(d=>d.request.scoreTitle==='不存在後的獨立副本'),row=await loadSaved(fresh.localId),ls=(await st.links()).filter(x=>x.localId===fresh.localId);return {old:old.state,code:old.conflict.code,newState:fresh.state,original:await sha256(row.original.bytes),four:await sha256(row.four.bytes),links:ls.map(l=>l.branch)}},missingOp);
  assert.deepEqual(missingCopy,{old:'conflict',code:'score-not-found',newState:'committed',original:sha,four:sha,links:['original']});
  mode='copy-stale';await page.getByRole('button',{name:/既有副本/}).click();await page.getByRole('button',{name:'手動同步',exact:true}).click();await page.locator('#confirm-action').click();
  await page.locator('#conflict').waitFor({state:'visible'});assert.equal(postCount,5);await page.locator('#copy-draft').click();await page.locator('#dialog-fields input').fill('再次另存副本');
  mode='copy-retry';await page.locator('#confirm-action').click();await page.getByText('已取得提交收據，正在核對雲端版本。',{exact:true}).waitFor();assert.equal(copyTitle,'再次另存副本');assert.equal(postCount,6);
  const repeatedCopy=await page.evaluate(async ({op,parent})=>{const {CloudStore}=await import('/cloud-store.js'),{loadSaved}=await import('/storage.js'),{sha256}=await import('/cloud-auth.js');const st=new CloudStore(),old=await st.getDraft(op),fresh=(await st.drafts()).find(d=>d.request.scoreTitle==='再次另存副本'),row=await loadSaved(fresh.localId);return {old:old.state,code:old.conflict.code,mode:fresh.request.mode,parent:fresh.request.copyOf===parent,newState:fresh.state,original:await sha256(row.original.bytes),four:await sha256(row.four.bytes)}},{op:staleCopyOp,parent:sid});
  assert.deepEqual(repeatedCopy,{old:'conflict',code:'stale-metadata',mode:'copy',parent:true,newState:'committed',original:sha,four:sha});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('#logout').click();await page.waitForURL(L+'/logout?*');await page.goto(cfg.logout);await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#cloud-filter').isDisabled(),true);
  assert.equal(unknown,0);assert.deepEqual(pageErrors,[]);
 }finally{await ctx.close()}
 }
});
test('P2 library reopens offline 3/3 with local drafts, callback/API responses not cached',async()=>{
 const ctx=await browser.newContext({viewport:{width:820,height:1100}});try{
 let page=await ctx.newPage();await page.goto(origin+'/library.html');
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),undefined,{timeout:10000});
 assert.equal(await page.evaluate(async()=>await (await import('/storage.js')).shellComplete()),true);
 const original=await page.evaluate(async()=>{
  const {saveScore}=await import('/storage.js'),{CloudStore}=await import('/cloud-store.js'),{sha256}=await import('/cloud-auth.js');
  const bytes=new Uint8Array(await(await fetch('/assets/night-road-01.musicxml')).arrayBuffer());
  const id=await saveScore({original:{name:'offline-library.musicxml',source:bytes}});
  const opId=crypto.randomUUID();await new CloudStore().park(id,'original',{opId,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'合成譜',recordingLabel:'版本',expectedRevision:null});
  await fetch('/auth/callback.html?code=synthetic');await fetch('/api/session');
  const cached=[];for(const name of await caches.keys())for(const request of await(await caches.open(name)).keys())cached.push(request.url);
  return {hash:await sha256(bytes),opId,privateCache:cached.filter(x=>x.includes('/api/')||x.includes('/auth/callback'))}
 });assert.deepEqual(original.privateCache,[]);
 await ctx.setOffline(true);
 for(let i=0;i<3;i++){
  assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),true);await page.close();page=await ctx.newPage();await page.goto(origin+'/library.html');await page.getByRole('button',{name:/offline-library.musicxml/}).waitFor();
  const draft=await page.evaluate(async id=>{const {CloudStore}=await import('/cloud-store.js'),{sha256}=await import('/cloud-auth.js');const d=await new CloudStore().getDraft(id);return {state:d.state,hash:await sha256(d.bytes)}},original.opId);
  assert.deepEqual(draft,{state:'pending',hash:original.hash});
 }
 await ctx.setOffline(false);await page.locator('#cloud-status').waitFor();assert.equal(await page.locator('#cloud-filter').isDisabled(),true);
 }finally{await ctx.close()}
});
