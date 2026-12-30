import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { test, before, after } from 'node:test';
import { longFixture } from '../tools/long-fixture.mjs';
import { chromium, webkit } from 'playwright-core';

const sample = new URL('../../../fixtures/night-road-01/answer.musicxml', import.meta.url);
let browser, server, origin, networkReads=0, releaseOverride;const networkPaths=[];
before(async () => {
  const b = spawnSync(process.execPath, ['build.mjs'], {encoding:'utf8'});
  assert.equal(b.status, 0, b.stderr);
  server = createServer(async(req,res) => {
    networkReads++;
    networkPaths.push(new URL(req.url,"http://localhost").pathname);
    const path = new URL(req.url, 'http://localhost').pathname;
    const name = path === '/' ? '/index.html' : path;
    const types = {html:'text/html', js:'text/javascript', css:'text/css', musicxml:'application/xml', json:'application/json', woff2:'font/woff2', woff:'font/woff'};
    try {
      res.setHeader('Content-Type', types[name.split('.').at(-1)] ?? 'application/octet-stream');
      res.setHeader('Cache-Control','no-store');
      res.end(releaseOverride?.get(name.slice(1)) ?? await readFile(new URL('../dist' + name, import.meta.url)));
    } catch { res.statusCode=404; res.end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  browser = process.env.WEBKIT_PATH ? await webkit.launch({executablePath:process.env.WEBKIT_PATH}) : await chromium.launch({executablePath, args:['--disable-dev-shm-usage']});
});
after(async () => { await browser?.close(); await new Promise(resolve => server ? server.close(resolve) : resolve()); });
async function open(t, locale='zh-TW') {
  const ctx = await browser.newContext({locale,viewport:{width:810,height:1080}, acceptDownloads:true});
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(origin);
  return {ctx,page};
}
async function toolsOpen(page) {
  const tools=page.locator('#tools');
  if(await tools.count()&&!(await tools.evaluate(el=>el.open)))await tools.locator('summary').click();
}
async function libraryOpen(page) {
  const toggle=page.locator('#library-toggle');
  if(await toggle.count()&&await toggle.isVisible()&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
}
async function download(page, id = '#backup') {
  await toolsOpen(page);
  const event = page.waitForEvent('download');
  await page.locator(id).click();
  const bytes=await readFile(await (await event).path());
  if(await page.locator('#tools[open]').count())await page.locator('#tools summary').click();
  return bytes;
}
async function ready(page) { await page.locator('#score > .score-pane:not(.render-candidate) svg').first().waitFor({state:'visible'}); }
test('import renders actual four-string TAB and backup preserves BOM, line endings and source bytes', async t => {
  const {page} = await open(t);
  const xml = await readFile(sample, 'utf8');
  const bytes = Buffer.from('\ufeff' + xml.replaceAll('\n','\r\n'));
  await page.locator('#file').setInputFiles({name:'exact.musicxml', mimeType:'application/xml', buffer:bytes});
  await ready(page);
  assert.equal(await page.locator('#score').getAttribute('data-strings'), '4');
  assert.equal(await page.locator('#score').getAttribute('data-first-note'), '4:0:4');
  assert.match(await page.locator('#score').innerHTML(), /<svg/);
  assert.equal(await page.locator('#score').getAttribute('data-effects'), '2:4:3');
  assert.ok((await page.locator('#score svg text').allTextContents()).some(label=>label.trim()==='x'),
    'a dead note is visible in the TAB, not just preserved in XML');
  assert.deepEqual(await download(page), bytes);
  await page.locator('#file').setInputFiles({name:'broken.musicxml', mimeType:'application/xml', buffer:Buffer.from('<score-partwise><part>')});
  await page.locator('[role=alert]').waitFor({state:'visible'});
  assert.deepEqual(await download(page), bytes, 'bad file did not replace previous source');
  await page.locator('#file').dispatchEvent('cancel');
  assert.deepEqual(await download(page), bytes, 'cancel did not replace previous source');
});
test('the native file picker does not filter out unregistered MusicXML extensions', async t => {
  const {page} = await open(t);
  const chosen = page.waitForEvent('filechooser');
  await page.locator('#pick').click();
  const picker = await chosen;
  assert.equal(await picker.element().getAttribute('accept'), null,
    'iPadOS must not map .musicxml through an OS file-type filter');
  const bytes = Buffer.from(longFixture(await readFile(sample, 'utf8')));
  await picker.setFiles({name:'bassnote-long-208.musicxml', mimeType:'application/octet-stream', buffer:bytes});
  await page.locator('#score[data-start="1"][data-total="208"] svg').first().waitFor({state:'visible'});
  assert.deepEqual(await download(page), bytes);
});

test('an unrelated file shows import guidance without blanking or replacing the current score', async t => {
  const {page} = await open(t);
  await page.locator('#sample').click();
  await ready(page);
  const original = await download(page);
  const chosen = page.waitForEvent('filechooser');
  await page.locator('#pick').click();
  // Even valid MusicXML bytes under an unsupported filename must be rejected.
  await (await chosen).setFiles({name:'unrelated.txt', mimeType:'text/plain', buffer:original});
  const alert = page.locator('#error[role=alert]');
  await alert.waitFor({state:'visible'});
  assert.match(await alert.textContent(), /請選擇 MusicXML 檔案（\.musicxml 或 \.xml）。原本的譜仍保留。/);
  assert.equal(await page.locator('#score svg').first().isVisible(), true);
  assert.deepEqual(await download(page), original);
});

test('bundled revision differs independently, and a 208-measure file jumps to the later TAB', async t => {
  const {page} = await open(t);
  const original = await readFile(sample);
  await page.locator('#sample').click();
  await ready(page);
  assert.deepEqual(await download(page), original);
  await page.locator('#four').click();
  await page.locator('#score[data-first-note="3:7:4"] svg').first().waitFor({state:'visible'});
  assert.notDeepEqual(await download(page), original);
  await page.locator('#original').click();
  await page.locator('#score[data-first-note="4:0:4"] svg').first().waitFor();
  assert.deepEqual(await download(page), original);
  await page.locator('#file').setInputFiles({name:'long.musicxml', mimeType:'application/xml', buffer:Buffer.from(longFixture(original.toString('utf8')))});
  await page.locator('#score[data-total="208"] svg').first().waitFor({state:'visible'});
  await page.locator('#measure').fill('208');
  await page.locator('#jump').click();
  await page.locator('#score[data-start="208"] svg').first().waitFor({state:'visible'});
  assert.deepEqual(await download(page), Buffer.from(longFixture(original.toString('utf8'))));
});

test('an offline reload renders both saved revisions and jumps to real TAB without the server', async t => {
  const {ctx,page} = await open(t);
  const original=await readFile(sample);
  await page.locator('#sample').click();
  await ready(page);
  await toolsOpen(page);await page.locator('#save').click();
  await page.locator('#offline[data-state="ready"]').waitFor();
  await ctx.setOffline(true);
  const priorReads=networkReads;
  await page.reload();
  await libraryOpen(page);await page.locator('#saved button').first().click();
  await ready(page);
  await page.locator('#offline[data-state="ready"]').waitFor();
  assert.deepEqual(await download(page),original);
  await page.locator('#four').click();
  await page.locator('#score[data-first-note="3:7:4"] svg').first().waitFor({state:'visible'});
  await page.locator('#measure').fill('16');
  await page.locator('#jump').click();
  await page.locator('#score[data-start="16"] svg').first().waitFor({state:'visible'});
  assert.notDeepEqual(await download(page),original);
  assert.equal(networkReads,priorReads,'offline rendering and backup reached no server');
});
test('a missing cached font or missing record is never still marked offline-ready', async t => {
  const {page} = await open(t);
  await page.locator('#sample').click();
  await ready(page);
  await toolsOpen(page);await page.locator('#save').click();
  await page.locator('#offline[data-state="ready"]').waitFor();
  await page.evaluate(async () => {
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      await cache.delete(new URL('/assets/font/Bravura.woff2',location.href));
    }
  });
  await toolsOpen(page);await page.locator('#recheck').click();
  await page.locator('#offline[data-state="shell-missing"]').waitFor();
  await page.evaluate(async () => {
    const db = await new Promise((resolve,reject)=>{
      const r=indexedDB.open('bassnote-ipad-local');
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('scores','readwrite');
      tx.objectStore('scores').clear();tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });
    db.close();
  });
  await toolsOpen(page);await page.locator('#recheck').click();
  await page.locator('#offline[data-state="record-missing"]').waitFor();
  assert.deepEqual(await download(page),await readFile(sample));
});
test('a quota failure retains the score in memory without claiming offline storage', async t => {
  const {page} = await open(t);
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = () => {throw new DOMException('test quota', 'QuotaExceededError');};
  });
  await page.reload();
  await page.locator('#sample').click();
  await ready(page);
  await toolsOpen(page);await page.locator('#save').click();
  await page.locator('#offline[data-state="save-failed"]').waitFor();
  assert.deepEqual(await download(page),await readFile(sample));
});

test('conflict and retry exercise sends no data and keeps original bytes', async t => {
  const {page,ctx}=await open(t);
  await page.locator('#sample').click();
  await ready(page);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const requests=[];
  ctx.on('request', r=>requests.push(r));
  await toolsOpen(page);await page.locator('#sync-conflict').click();
  await page.locator('#sync-status[data-state="conflict"]').waitFor();
  await toolsOpen(page);await page.locator('#keep-local').click();
  assert.deepEqual(await download(page,'#sync-backup'),await readFile(sample));
  await toolsOpen(page);await page.locator('#sync-retry').click();
  await page.locator('#sync-status[data-state="replayed"]').waitFor();
  assert.equal(requests.filter(r=>r.url().startsWith('http')).length,0);
  assert.deepEqual(await download(page),await readFile(sample));
});

test('Traditional Chinese UI is fixed across locale preferences and phone/iPad/desktop widths', async t => {
  for(const locale of ['zh-TW','ja-JP','en-US']) {
    const {page}=await open(t,locale);
    await page.locator('#sample').click();
    await ready(page);
    await toolsOpen(page);await page.locator('#sync-conflict').click();
    await page.locator('#tools summary').click();
    for(const viewport of [{width:320,height:700},{width:390,height:844},{width:820,height:1180},{width:1180,height:820},{width:1200,height:900}]) {
      await page.setViewportSize(viewport);
      assert.equal(await page.locator('html').getAttribute('lang'),'zh-Hant');
      assert.equal(await page.locator('#language, label[for=language], select').count(),0);
      assert.equal(await page.locator('[data-copy=simulated]').textContent(),'模擬：未上傳');
      assert.equal(await page.locator('#pick').textContent(),'選擇 MusicXML');
      assert.equal(await page.locator('#score').getAttribute('aria-label'),'貝斯 TAB');
      assert.equal(await page.locator('#sync-status').getAttribute('aria-live'),'polite');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
      assert.equal(await page.locator('button:visible, input[type=number]:visible').evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().height>=44)),true);
      await page.locator('#pick').focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'sample');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'original');
      assert.equal(await page.locator('#original').evaluate(el=>el.matches(':focus-visible')),true);
    }
  }
});
test('the saved 208-measure original reopens offline without inventing a revision', async t=>{
  const {ctx,page}=await open(t,'en-US');
  const bytes=Buffer.from(longFixture(await readFile(sample,'utf8')));
  await page.locator('#file').setInputFiles({name:'長譜-208.musicxml',mimeType:'application/xml',buffer:bytes});
  await page.locator('#score[data-total="208"] svg').first().waitFor();
  await toolsOpen(page);await page.locator('#save').click();
  await page.locator('#offline[data-state="ready"]').waitFor();
  assert.equal(await page.locator('#offline').textContent(),'離線可開啟');
  const priorReads=networkReads;
  await ctx.setOffline(true);
  await page.close();
  const again=await ctx.newPage();
  await again.goto(origin);
  await libraryOpen(again);await again.getByRole('button',{name:'長譜-208.musicxml'}).click();
  await again.locator('#score[data-total="208"] svg').first().waitFor();
  assert.equal(await again.locator('#four').isDisabled(),true);
  await again.locator('#measure').fill('208');
  await again.locator('#jump').click();
  await again.locator('#score[data-start="208"] svg').first().waitFor();
  assert.deepEqual(await download(again),bytes);
  assert.equal(networkReads,priorReads);
});

test('invalid external declarations and unsupported files leave the open score intact', async t => {
  const {page} = await open(t);
  const original=await readFile(sample);
  await page.locator('#sample').click();
  await ready(page);
  for(const [name,buffer] of [
    ['bad.mxl',original],
    ['timewise.xml',Buffer.from('<score-timewise/>')],
    ['external.musicxml',Buffer.from('<!DOCTYPE score-partwise SYSTEM "https://example.invalid/not-fetched.dtd">\n<score-partwise/>')]
  ]){
    await page.locator('#file').setInputFiles({name,mimeType:'application/xml',buffer});
    await page.locator('[role=alert]').waitFor({state:'visible'});
    assert.deepEqual(await download(page),original);
  }
});

test('standard MusicXML 3.1 Partwise imports offline and backs up the exact declaration and bytes', async t => {
  const {ctx,page} = await open(t);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const requests=[];
  ctx.on('request', r=>requests.push(r.url()));
  await ctx.setOffline(true);
  const priorReads=networkReads;
  const xml=await readFile(sample,'utf8');
  const body=xml.replace('<score-partwise version="4.0">','<score-partwise version="3.1">');
  const declaration='<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">';
  const bytes=Buffer.from('\ufeff' + body.replace('?>\n','?>\n'+declaration+'\n').replaceAll('\n','\r\n'));
  await page.locator('#file').setInputFiles({name:'standard-31.musicxml',mimeType:'application/xml',buffer:bytes});
  await ready(page);
  assert.equal(await page.locator('#score').getAttribute('data-strings'),'4');
  assert.equal(await page.locator('#score').getAttribute('data-first-note'),'4:0:4');
  assert.deepEqual(await download(page),bytes);
  const invalid=[
    declaration.replace('3.1 Partwise','3.2 Partwise'),
    declaration.replace('www.musicxml.org','example.invalid'),
    declaration.replace('dtd">','dtd" []>'),
    declaration.replace('dtd">','dtd" [<!ENTITY fixture "text">]>')
  ];
  for(const [i,bad] of invalid.entries()) {
    // Clear the previous alert without changing the selected score.
    await page.locator('#file').setInputFiles({name:'standard-31.musicxml',mimeType:'application/xml',buffer:bytes});
    await page.locator('[role=alert]').waitFor({state:'hidden'});
    await ready(page);
    await page.locator('#file').setInputFiles({name:'unsupported-'+i+'.musicxml',mimeType:'application/xml',buffer:Buffer.from(body.replace('?>\n','?>\n'+bad+'\n'))});
    await page.locator('[role=alert]').waitFor({state:'visible'});
    assert.deepEqual(await download(page),bytes);
  }
  assert.deepEqual(requests.filter(url=>/^https?:/.test(url) && new URL(url).origin!==origin),[],
    'local import/export did not request a DTD or any external asset');
  assert.equal(networkReads,priorReads,'cached local assets did not reach the server');
});

test('a corrupt candidate does not activate; complete B and restored A reopen saved bytes on the same origin', async t => {
  const {ctx,page}=await open(t);
  const sha=b=>createHash('sha256').update(b).digest('hex');
  const root=fileURLToPath(new URL('../dist/',import.meta.url));
  const names=(await readdir(root,{recursive:true,withFileTypes:true})).filter(e=>e.isFile())
    .map(e=>relative(root,join(e.parentPath,e.name)).split(sep).join('/')).sort();
  const a=new Map(await Promise.all(names.map(async n=>[n,await readFile(join(root,n))])));
  const aShell=a.get('shell.js').toString();
  const versionOf=body=>body.match(/VERSION="([a-f0-9]+)"/)[1];
  const versionA=versionOf(aShell);
  const b=new Map(a);
  b.set('style.css',Buffer.concat([a.get('style.css'),Buffer.from('\n/* synthetic B release */\n')]));
  const hashes=Object.fromEntries(names.filter(n=>n!=='shell.js').map(n=>[n,sha(b.get(n))]));
  const versionB=sha(JSON.stringify(hashes)).slice(0,24);
  const assets=Object.fromEntries(Object.entries(hashes).filter(([n])=>n!=='sw.js'&&n!=='auth/callback.html'&&!n.endsWith('.txt')));
  b.set('shell.js',Buffer.from('export const VERSION='+JSON.stringify(versionB)+';\nexport const ASSETS='+JSON.stringify(assets)+';\n'));
  const broken=new Map(b);
  broken.set('style.css',Buffer.from('corrupt bytes'));
  t.after(()=>{releaseOverride=undefined;});
  await page.locator('#sample').click(); await ready(page);
  await toolsOpen(page);await page.locator('#save').click();
  await page.locator('#offline[data-state="ready"]').waitFor();
  const original=await download(page);
  const cacheKey=v=>'bassnote-ipad-shell-%2F:'+v;
  const checkCache=async(p,v)=>p.evaluate(async key=>(await caches.keys()).filter(k=>k.startsWith('bassnote-ipad-shell-')).join()===key,cacheKey(v));
  assert.equal(await checkCache(page,versionA),true);
  await page.locator('#version[data-page-version="'+versionA+'"][data-active-version="'+versionA+'"]').waitFor();
  releaseOverride=broken;
  // Observe the attempted candidate installation go redundant; no cache eviction.
  await page.evaluate(async()=>{
    const registration=await navigator.serviceWorker.getRegistration();
    const failed=new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('candidate install not observed')),10000);
      registration.addEventListener('updatefound',()=>{
        const worker=registration.installing;
        worker.addEventListener('statechange',()=>{if(worker.state==='redundant'){clearTimeout(timeout);resolve();}});
      },{once:true});
    });
    await registration.update(); await failed;
  });
  assert.equal(await checkCache(page,versionA),true);
  assert.deepEqual(await download(page),original);
  // A fresh valid B install uses changed bytes distinct from A; wait for normal
  // activation by closing all old clients, not skipWaiting or storage deletion.
  const switchRelease=async(p,map,version)=>{
    releaseOverride=map;
    await p.evaluate(async()=>{
      const registration=await navigator.serviceWorker.getRegistration();
      const installed=new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('candidate install not observed')),10000);
        registration.addEventListener('updatefound',()=>{
          const worker=registration.installing;
          worker.addEventListener('statechange',()=>{
            if(worker.state==='installed'||worker.state==='activated'){clearTimeout(timeout);resolve();}
            if(worker.state==='redundant'){clearTimeout(timeout);reject(Error('candidate rejected'));}
          });
        },{once:true});
      });
      await registration.update();await installed;
    });
    await p.locator('#version[data-update="waiting"]').waitFor();
    assert.match(await p.locator('#version').getAttribute('title'),/關閉.*重開/);
    await p.close();
    const next=await ctx.newPage();
    await next.goto(origin);
    await next.waitForFunction(async key=>Boolean(navigator.serviceWorker.controller)&&(await caches.keys()).filter(k=>k.startsWith('bassnote-ipad-shell-')).join()===key,cacheKey(version));
    await next.reload();
    await next.locator('#version[data-page-version="'+version+'"][data-active-version="'+version+'"]').waitFor();
    await libraryOpen(next);await next.locator('#saved button').first().click();await ready(next);
    await next.locator('#offline[data-state="ready"]').waitFor();
    assert.deepEqual(await download(next),original);
    return next;
  };
  const pageB=await switchRelease(page,b,versionB);
  const pageA=await switchRelease(pageB,a,versionA);
  await ctx.setOffline(true);
  const reads=networkReads;
  await pageA.reload();
  await libraryOpen(pageA);await pageA.locator('#saved button').first().click();await ready(pageA);
  await pageA.locator('#offline[data-state="ready"]').waitFor();
  assert.deepEqual(await download(pageA),original);
  assert.equal(networkReads,reads,JSON.stringify(networkPaths.slice(reads)));
});

test('all 13 tie destinations and adjacent controls have full-score bounds and actual visible TAB', async t=>{
  const {page}=await open(t);await instrumentLayout(page);const bytes=await loadFixture(page,208);
  const before=await page.evaluate(()=>[layoutProbe.calls,layoutProbe.layouts]);
  for(const target of [...Array.from({length:13},(_,i)=>[7+16*i,8+16*i,9+16*i]).flat(),208]){
    await jumpTo(page,target);
    assert.equal(await visibleTarget(page,target),true);
    assert.equal(await page.locator('#error').isVisible(),false);
    assert.equal(await page.locator('#score').getAttribute('data-range-start'),'1');
    assert.equal(await page.locator('#score').getAttribute('data-range-end'),'208');
    assert.equal(await page.locator('#measure').inputValue(),String(target));
  }
  assert.equal(await page.evaluate(()=>Array.from({length:208},(_,i)=>layoutProbe.apis.at(-1).boundsLookup.findMasterBarByIndex(i)).every(Boolean)),true);
  // Both sides of tie 23→24 are present in the same layout, no missing origin renderer.
  await jumpTo(page,24);
  assert.equal(await page.evaluate(()=>{
    const api=layoutProbe.apis.at(-1),staff=api.score.tracks[0].staves[0];
    const tie=staff.bars[23].voices.flatMap(v=>v.beats).flatMap(b=>b.notes).find(n=>n.tieOrigin?.beat?.voice?.bar?.index===22);
    if(!tie)return false;
    const groups=[tie.beat.id,tie.tieOrigin.beat.id].flatMap(id=>[...document.querySelectorAll('#score svg g.b'+id)]);
    return Boolean(api.boundsLookup.findMasterBarByIndex(22)&&api.boundsLookup.findMasterBarByIndex(23)&&groups.some(g=>g.querySelector('path')));
  }),true,'23→24 tie origin exists and its glyph curve is rendered');
  await page.locator('#top').click();await page.locator('#score[data-start="1"]').waitFor();
  assert.deepEqual(await page.evaluate(()=>[layoutProbe.calls,layoutProbe.layouts]),before);
  assert.deepEqual(await download(page),bytes);
});
test('replacement renderer fault preserves the last actual TAB and source; valid recovery clears guidance',async t=>{
 const {page}=await open(t);await instrumentLayout(page);const bytes=await loadFixture(page,208);
 await jumpTo(page,24);
 await page.evaluate(()=>{
  const p=alphaTab.AlphaTabApi.prototype,original=p.renderScore;
  p.renderScore=function(...args){if(args[0].masterBars.length===16)throw Error('synthetic render fault');return original.apply(this,args);};
 });
 await page.locator('#sample').click();
 await page.locator('#error').waitFor({state:'visible'});
 assert.equal(await page.locator('#score').getAttribute('data-start'),'24');
 assert.equal(await page.locator('#score > .score-pane:not(.render-candidate) svg').first().isVisible(),true);
 assert.deepEqual(await download(page),bytes);
 await jumpTo(page,25);
 assert.equal(await page.locator('#error').isVisible(),false);
 assert.deepEqual(await download(page),bytes);
});
test('superseded replacement callbacks cannot publish over a newer candidate or resize',async t=>{
 const {page}=await open(t);await instrumentLayout(page);const bytes=await loadFixture(page,208);
 await jumpTo(page,24);
 await page.evaluate(()=>{
   const p=alphaTab.AlphaTabApi.prototype, original=p.renderScore;
   const callbacks=new WeakMap(),initialApi=layoutProbe.apis.at(-1);
   for(const proto of new Set([Object.getPrototypeOf(initialApi.postRenderFinished),Object.getPrototypeOf(initialApi.error)])){
     const on=proto.on;proto.on=function(fn){const list=callbacks.get(this)??[];list.push(fn);return on.call(this,fn);};
   }
   let delayed=false;
   p.renderScore=function(...args){
     if(args[0].masterBars.length===16){
       if(!delayed){delayed=true;globalThis.lateCallbacks=()=>{for(const fn of callbacks.get(this.error)??[])fn(Error('late error'));for(const fn of callbacks.get(this.postRenderFinished)??[])fn();};}
       return;
     }
     return original.apply(this,args);
   };
 });
 await page.locator('#sample').click();await page.waitForFunction(()=>typeof lateCallbacks==='function');
 assert.equal(await page.locator('#score').getAttribute('data-start'),'24');
 assert.ok(await page.locator('#score > .score-pane:not(.render-candidate) svg').count());
 // Supersede import with a jump on the original, rotate and wait for replacement at new width.
 await page.setViewportSize({width:390,height:844});
 await jumpTo(page,25);
 await page.waitForFunction(()=>!document.querySelector('#score .render-candidate'));
 await page.evaluate(()=>lateCallbacks());
 assert.equal(await page.locator('#score').getAttribute('data-start'),'25');
 assert.equal(await page.locator('#error').isVisible(),false);
 assert.equal(await page.locator('#score > .score-pane').count(),1);
 assert.equal(await page.evaluate(()=>{const pane=document.querySelector('#score .score-pane:not(.render-candidate)');return pane.querySelector('.score-surface').offsetWidth===pane.clientWidth;}),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&scrollY===0),true);
 assert.deepEqual(await download(page),bytes);
});

test('local 208 timing diagnostics are opt-in, bounded and do not change operation-to-render status', async t=>{
  const {page}=await open(t);
  assert.equal(await page.evaluate(()=>typeof globalThis.__bassnoteTiming),'undefined');
  await page.goto(origin+'/?debugTiming=1');
  const bytes=Buffer.from(longFixture(await readFile(sample,'utf8')));
  await page.locator('#file').setInputFiles({name:'ties.musicxml',mimeType:'application/xml',buffer:bytes});
  await page.locator('#score[data-total="208"] svg').first().waitFor({state:'visible'});
  await page.locator('#measure').fill('208');await page.locator('#jump').click();
  await page.locator('#score[data-start="208"] svg').first().waitFor({state:'visible'});
  const log=await page.evaluate(()=>globalThis.__bassnoteTiming);
  assert.equal(log.length,1);
  assert.equal(log[0].target,208);
  assert.equal(log[0].outcome,'rendered');
  assert.ok(log[0].totalMs>=0&&log[0].createMs>=0&&log[0].layoutMs>=0&&log[0].disposeMs>=0);
  assert.deepEqual(Object.keys(log[0]).sort(),['createMs','disposeMs','first','last','layoutMs','operation','outcome','preRenderMs','target','totalMs','width']);
  assert.equal(await page.locator('#score').getAttribute('data-render-ms'),String(log[0].totalMs));
});

test('invalid bar targets reject without movement or source loss; valid EOF remains visible',async t=>{
 const {page}=await open(t);await instrumentLayout(page);const bytes=await loadFixture(page,208);await jumpTo(page,24);
 const p=page.locator('#score .score-pane');
 const y=await p.evaluate(el=>el.scrollTop);
 for(const n of ['0','209','1.5','']){
   await page.locator('#measure').fill(n);await page.locator('#jump').click();
   await page.locator('#error').waitFor({state:'visible'});
   assert.equal(await p.evaluate(el=>el.scrollTop),y);
   assert.equal(await page.locator('#score').getAttribute('data-start'),'24');
 }
 await jumpTo(page,208);assert.equal(await visibleTarget(page,208),true);
 assert.equal(await page.locator('#error').isVisible(),false);
 assert.deepEqual(await download(page),bytes);
});
test('orientation replacement retains old TAB until the new geometry paints its exact target',async t=>{
 const {page}=await open(t);await instrumentLayout(page);const bytes=await loadFixture(page,208);await jumpTo(page,24);
 const priorWidth=await page.locator('#score .score-surface').evaluate(el=>el.offsetWidth);
 await page.setViewportSize({width:390,height:844});
 await page.waitForFunction(w=>{const live=document.querySelector('#score .score-pane:not(.render-candidate) .score-surface');return live&&live.offsetWidth!==w&&!document.querySelector('.render-candidate');},priorWidth);
 assert.equal(await page.locator('#score').getAttribute('data-start'),'24');
 assert.equal(await visibleTarget(page,24),true);
 assert.equal(await page.locator('#error').isVisible(),false);
 assert.deepEqual(await download(page),bytes);
});

async function instrumentLayout(page) {
  await page.evaluate(()=>{
    const proto=alphaTab.AlphaTabApi.prototype, render=proto.renderScore;
    globalThis.layoutProbe={calls:0,layouts:0,apis:[]};
    proto.renderScore=function(...args) {
      layoutProbe.calls++; layoutProbe.apis.push(this);
      this.renderStarted.on(()=>layoutProbe.layouts++);
      return render.apply(this,args);
    };
  });
}
async function loadFixture(page,length) {
  const bytes=Buffer.from(longFixture(await readFile(sample,'utf8'),length));
  const prior=Number(await page.locator('#score').getAttribute('data-completed'));
  await page.locator('#file').setInputFiles({name:'fixture-'+length+'.musicxml',mimeType:'application/xml',buffer:bytes});
  await page.waitForFunction(({length,prior})=>{const d=document.querySelector('#score').dataset;return +d.completed>prior&&+d.total===length&&+d.start===1;},{length,prior});
  return bytes;
}
async function jumpTo(page,target) {
  const prior=Number(await page.locator('#score').getAttribute('data-completed'));
  await page.locator('#measure').fill(String(target));await page.locator('#jump').click();
  await page.waitForFunction(({prior,target})=>{const d=document.querySelector('#score').dataset;return +d.completed>prior&&+d.start===target;},{prior,target});
}
async function visibleTarget(page,target) {
  return page.evaluate(n=>{
    const api=layoutProbe.apis.at(-1), pane=document.querySelector('#score .score-pane:not(.render-candidate)');
    if(!pane||!api)return false;
    const bar=api.score.masterBars[n-1], bounds=api.boundsLookup.findMasterBarByIndex(n-1);
    if(!bar||!bounds)return false;
    const ids=api.score.tracks[0].staves.flatMap(s=>(s.bars[n-1]?.voices??[]).flatMap(v=>v.beats.map(b=>b.id)));
    const r=pane.getBoundingClientRect();
    return ids.some(id=>Array.from(pane.querySelectorAll('svg g.b'+id)).some(g=>{
      const a=g.getBoundingClientRect();return g.childElementCount>0&&a.width>0&&a.height>0&&a.bottom>r.top&&a.top<r.bottom&&a.right>r.left&&a.left<r.right;
    }));
  },target);
}
test('v2 fixed score frame stays identical for short long and 600 measures', async t=>{
  const {page}=await open(t);
  await instrumentLayout(page);
  let baseline;
  for(const n of [16,208,600,16]){
    const bytes=await loadFixture(page,n);
    const pane=page.locator('#score .score-pane:not(.render-candidate)');
    assert.equal(await pane.count(),1,'one dedicated visible scroll pane, not document paging');
    const geometry=await pane.boundingBox();
    if(!baseline)baseline=geometry;
    assert.deepEqual(geometry,baseline,'pane geometry is independent of score length');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth&&scrollY===0),true);
    assert.equal(await visibleTarget(page,1),true);
    if(n===600)console.log('V2 STRESS 600 cold-render-ms '+await page.locator('#score').getAttribute('data-render-ms'));
    assert.equal(await page.evaluate(n=>Array.from({length:n},(_,i)=>layoutProbe.apis.at(-1).boundsLookup.findMasterBarByIndex(i)).every(Boolean),n),true);
    await jumpTo(page,n);
    assert.equal(await visibleTarget(page,n),true,'the last bar actually paints within the pane');
    assert.deepEqual(await download(page),bytes);
  }
});
test('v2 cold distant jump and warm return paint exact target without a new layout, then ten timed jumps',async t=>{
  const {page}=await open(t);
  await instrumentLayout(page);const bytes=await loadFixture(page,208);
  const counts=await page.evaluate(()=>[layoutProbe.calls,layoutProbe.layouts]);
  const location=await page.evaluate(()=>scrollY);
  assert.equal(await visibleTarget(page,208),false,'208 has never been visited');
  await jumpTo(page,208);assert.equal(await visibleTarget(page,208),true);
  await jumpTo(page,1);await jumpTo(page,208);assert.equal(await visibleTarget(page,208),true);
  const times=[];
  for(const target of [1,24,49,73,97,121,145,169,193,208]){
    await jumpTo(page,target);assert.equal(await visibleTarget(page,target),true);
    times.push(Number(await page.locator('#score').getAttribute('data-render-ms')));
  }
  console.log('V2 JUMPS '+JSON.stringify(times));
  assert.ok(times.filter(ms=>ms<=250).length>=9&&times.every(ms=>ms<=500),JSON.stringify(times));
  assert.deepEqual(await page.evaluate(()=>[layoutProbe.calls,layoutProbe.layouts]),counts);
  assert.equal(await page.evaluate(()=>scrollY),location);
  await page.evaluate(()=>{
    const el=document.getElementById('measure'),jump=document.getElementById('jump');
    el.value='208';jump.click();el.value='24';jump.click();
  });
  await page.locator('#score[data-start="24"]').waitFor();
  await page.waitForTimeout(200);
  assert.equal(await visibleTarget(page,24),true);
  assert.equal(await page.locator('#score').getAttribute('data-start'),'24');
  assert.deepEqual(await download(page),bytes);
});

test('manual scrolling and keyboard stay inside the fixed pane; a failed lazy paint restores the readable position',async t=>{
  const {page}=await open(t);await instrumentLayout(page);const bytes=await loadFixture(page,208);
  const pane=page.locator('#score .score-pane:not(.render-candidate)');
  const fixed=await page.locator('header').boundingBox(), frame=await pane.boundingBox();
  await jumpTo(page,24);
  const good=await pane.evaluate(el=>el.scrollTop);
  // Simulate a lazy-render error while a manual scroll is moving into a new area.
  await page.evaluate(()=>{
    const p=document.querySelector('#score .score-pane:not(.render-candidate)');
    p.dispatchEvent(new WheelEvent('wheel',{deltaY:300}));
    p.scrollTop+=300;
    layoutProbe.apis.at(-1).error.trigger(Error('synthetic lazy paint fault'));
  });
  await page.locator('#error').waitFor({state:'visible'});
  assert.equal(await pane.evaluate(el=>el.scrollTop),good);
  assert.equal(await visibleTarget(page,24),true);
  await jumpTo(page,24);
  assert.equal(await page.locator('#error').isVisible(),false);
  await page.locator('#score').focus();await page.keyboard.press('PageDown');
  await page.waitForFunction(y=>document.querySelector('#score .score-pane:not(.render-candidate)').scrollTop>y,good);
  assert.deepEqual(await page.locator('header').boundingBox(),fixed);
  assert.deepEqual(await pane.boundingBox(),frame);
  assert.equal(await page.evaluate(()=>scrollY),0);
  assert.deepEqual(await download(page),bytes);
});
test('orientation and original/four switch preserve a logical measure with accessible fixed controls',async t=>{
  const {page}=await open(t);await instrumentLayout(page);
  await page.locator('#sample').click();await ready(page);
  await jumpTo(page,12);await page.locator('#four').click();
  await page.locator('#score[data-first-note="3:7:4"][data-start="12"]').waitFor();
  assert.equal(await visibleTarget(page,12),true);
  await page.locator('#original').click();
  await page.locator('#score[data-first-note="4:0:4"][data-start="12"]').waitFor();
  for(const viewport of [{width:820,height:1100},{width:1180,height:820},{width:390,height:844},{width:320,height:700},{width:844,height:390}]){
    await page.setViewportSize(viewport);
    await page.waitForFunction(()=>{const pane=document.querySelector('#score .score-pane:not(.render-candidate)'),surface=pane?.querySelector('.score-surface');return pane&&surface&&surface.offsetWidth===pane.clientWidth&&!document.querySelector('.render-candidate');});
    assert.equal(await visibleTarget(page,12),true);
    assert.equal(await page.locator('#backup').isVisible(),viewport.width>=600&&viewport.height>=600,'fixed footer backup on larger viewports, auxiliary menu on phones');
    assert.equal(await page.evaluate(()=>{const p=document.querySelector('#score .score-pane:not(.render-candidate)');return document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth&&p.clientHeight>80&&p.scrollWidth<=p.clientWidth+1&&scrollY===0;}),true);
    assert.equal(await page.locator('button:visible,input[type=number]:visible,summary:visible').evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().height>=44)),true);
  }
  assert.deepEqual(await download(page),await readFile(sample));
});

test('five cold and warm synthetic imports meet unchanged short and long timing gates',async t=>{
  for(const n of [16,208]){
    const samples={cold:[],warm:[]};
    for(let i=0;i<5;i++){
      const {page}=await open(t);await instrumentLayout(page);
      await loadFixture(page,n);
      samples.cold.push(Number(await page.locator('#score').getAttribute('data-render-ms')));
      assert.equal(await visibleTarget(page,1),true);
      await loadFixture(page,n);
      samples.warm.push(Number(await page.locator('#score').getAttribute('data-render-ms')));
      assert.equal(await visibleTarget(page,1),true);
      await page.close();
    }
    const median=a=>[...a].sort((x,y)=>x-y)[2];
    console.log('V2 IMPORT '+n+' '+JSON.stringify(samples));
    for(const a of Object.values(samples)){
      assert.ok(median(a)<=(n===16?1000:3000),JSON.stringify(a));
      assert.ok(Math.max(...a)<=(n===16?2000:5000),JSON.stringify(a));
    }
  }
});

// The fixed previous release is an optional external, hash-verified local
// test input; it is never added to the repo, build, or deployment ZIP.
for(const [baselineDir,baselineVersion,continuousBaseline] of [[process.env.BASSNOTE_BASELINE_DIST,'75a36fe41c4d572f28fe5987',false],[process.env.BASSNOTE_C_BASELINE_DIST,'32a8c43e362fdc3e79ec55e5',true],[process.env.BASSNOTE_D_BASELINE_DIST,'e03b8bbf80488112c4b3a555',true]]) if(baselineDir)test('exact deployed '+baselineVersion+' to candidate and rollback preserves saved scores and offline bytes',async t=>{
  const readRelease=async (root,expectedCount)=>{
    const names=(await readdir(root,{recursive:true,withFileTypes:true})).filter(x=>x.isFile()).map(x=>relative(root,join(x.parentPath,x.name)).split(sep).join('/')).sort();
    assert.equal(names.length,expectedCount);
    return new Map(await Promise.all(names.map(async n=>[n,await readFile(join(root,n))])));
  };
  const baseline=await readRelease(baselineDir,17);
  const fresh=await readRelease(fileURLToPath(new URL('../dist/',import.meta.url)),25);
  const version=map=>map.get('shell.js').toString().match(/VERSION="([a-f0-9]+)"/)[1];
  const vb=version(baseline),vc=version(fresh);
  assert.equal(vb,baselineVersion);assert.notEqual(vb,vc);
  releaseOverride=baseline;t.after(()=>{releaseOverride=undefined;});
  let {ctx,page}=await open(t);
  // CDP sets page offline, but Chromium's independent worker update jobs
  // may still reach a local HTTP server. Model the actual loss of transport
  // too: close the listener and all sockets for each offline interval.
  // All bytes must be served by the controlling cache; no private request is
  // allowed and the server-read counter remains unchanged.
  const port=server.address().port;
  let disconnected=false;const privateAttempts=[];
  ctx.on("request",r=>{const u=new URL(r.url());if(disconnected&&(/^\/api\//.test(u.pathname)||(/^https?:$/.test(u.protocol)&&u.origin!==origin)))privateAttempts.push(u.pathname)});
  const disconnect=async()=>{
    await ctx.setOffline(true);
    await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});
    disconnected=true;
  };
  const connect=async()=>{
    if(disconnected){await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));disconnected=false}
    await ctx.setOffline(false);
  };
  t.after(async()=>{if(disconnected)await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve))});
  const original=await readFile(sample);
  const four=baseline.get('assets/night-road-01-four.musicxml');
  const long=Buffer.from(longFixture(original.toString('utf8')));
  await page.locator('#sample').click();await page.locator('#score[data-total="16"] svg').first().waitFor();
  await page.locator('#save').click();await page.locator('#offline[data-state="ready"]').waitFor();
  await page.locator('#file').setInputFiles({name:'migration-208.musicxml',mimeType:'application/xml',buffer:long});
  await page.locator('#score[data-total="208"] svg').first().waitFor();await page.locator('#save').click();await page.locator('#offline[data-state="ready"]').waitFor();
  const cacheKey=v=>'bassnote-ipad-shell-%2F:'+v;
  const switchRelease=async(map,expected,oldIsContinuous)=>{
    releaseOverride=map;
    await page.evaluate(async()=>{
      const r=await navigator.serviceWorker.getRegistration();
      const installed=new Promise((res,rej)=>{
        const timer=setTimeout(()=>rej(Error('installation not observed')),10000);
        r.addEventListener('updatefound',()=>{
          const w=r.installing;w.addEventListener('statechange',()=>{if(['installed','activated'].includes(w.state)){clearTimeout(timer);res();}else if(w.state==='redundant'){clearTimeout(timer);rej(Error('candidate failed'));}});
        },{once:true});
      });
      await r.update();await installed;
    });
    if(oldIsContinuous)await page.locator('#version[data-update="waiting"]').waitFor();
    await page.close();
    page=await ctx.newPage();await page.goto(origin);
    await page.waitForFunction(async k=>Boolean(navigator.serviceWorker.controller)&&(await caches.keys()).filter(x=>x.startsWith('bassnote-ipad-shell-')).join()===k,cacheKey(expected));
    await page.reload();
    if(expected===vc||continuousBaseline)await page.locator('#version[data-page-version="'+expected+'"][data-active-version="'+expected+'"]').waitFor();
    // Finish the browser's update check while explicitly online. Chromium's
    // service-worker update job runs outside page offline emulation and can
    // otherwise leak two late script reads into the zero-network witness.
    // This does not skip any offline request; the server count below remains
    // strict, and a still-waiting or incomplete shell fails preflight.
    await page.evaluate(async()=>{
      const r=await navigator.serviceWorker.getRegistration();
      await r.update();
      if(r.waiting||r.installing||!navigator.serviceWorker.controller)throw Error('update not settled');
    });
    assert.equal(await page.evaluate(async()=>await (await import('./storage.js')).shellComplete()),true);
  };
  const verifySaved=async(continuous)=>{
    await libraryOpen(page);
    await page.getByRole('button',{name:'migration-208.musicxml',exact:true}).click();
    await page.locator('#score[data-total="208"] svg').first().waitFor();
    await page.locator('#offline[data-state="ready"]').waitFor();
    if(continuous)await jumpTo(page,208);else {
      await page.locator('#measure').fill('208');await page.locator('#jump').click();await page.locator('#score[data-start="208"] svg').first().waitFor();
    }
    assert.deepEqual(await download(page),long);
    await libraryOpen(page);
    await page.getByRole('button',{name:'night-road-01.musicxml',exact:true}).click();
    await page.locator('#score[data-total="16"][data-first-note="4:0:4"] svg').first().waitFor();
    assert.deepEqual(await download(page),original);
    await page.locator('#four').click();
    await page.locator('#score[data-first-note="3:7:4"] svg').first().waitFor();
    assert.deepEqual(await download(page),four);
  };
  await switchRelease(fresh,vc,continuousBaseline);
  await disconnect();let reads=networkReads;await verifySaved(true);assert.equal(networkReads,reads,JSON.stringify(networkPaths.slice(reads)));
  const dToP2=vb==='e03b8bbf80488112c4b3a555';let parked;
  if(dToP2) {
    parked=await page.evaluate(async()=>{
      const {listSaved}=await import('./storage.js'),{CloudStore}=await import('./cloud-store.js');
      const row=(await listSaved()).find(x=>x.name==='migration-208.musicxml');
      const opId=crypto.randomUUID();
      const draft=await new CloudStore().park(row.id,'original',{opId,mode:'new',songId:crypto.randomUUID(),recordingId:crypto.randomUUID(),songTitle:'Synthetic long',recordingLabel:'v1',expectedRevision:null});
      return {opId,sha:draft.request.sha256};
    });
    assert.equal(parked.sha,createHash('sha256').update(long).digest('hex'));
  }
  await connect();
  await switchRelease(baseline,vb,true);
  await disconnect();reads=networkReads;await verifySaved(continuousBaseline);assert.equal(networkReads,reads,JSON.stringify(networkPaths.slice(reads)));
  if(continuousBaseline){
    if(dToP2){
      await page.locator('#file').setInputFiles({name:'new-after-rollback.musicxml',mimeType:'application/xml',buffer:original});
      await page.locator('#score[data-total="16"] svg').first().waitFor();
      await page.locator('#save').click();await page.locator('#offline[data-state="ready"]').waitFor();
    }
    await connect();await switchRelease(fresh,vc,true);
    await disconnect();reads=networkReads;await verifySaved(true);assert.equal(networkReads,reads,JSON.stringify(networkPaths.slice(reads)));
    if(dToP2){
      const witness=await page.evaluate(async(opId)=>{
        const {listSaved}=await import('./storage.js'),{CloudStore}=await import('./cloud-store.js'),{sha256}=await import('./cloud-auth.js');
        const rows=await listSaved(),d=await new CloudStore().getDraft(opId);
        return {rows:rows.map(x=>x.name),draft:d.state,hash:await sha256(d.bytes),newHash:await sha256(rows.find(x=>x.name==='new-after-rollback.musicxml').original.bytes)};
      },parked.opId);
      assert.ok(witness.rows.includes('migration-208.musicxml')&&witness.rows.includes('new-after-rollback.musicxml'));
      assert.equal(witness.draft,'pending');assert.equal(witness.hash,parked.sha);assert.equal(witness.newHash,createHash('sha256').update(original).digest('hex'));assert.equal(networkReads,reads,JSON.stringify(networkPaths.slice(reads)));
    }
  }
  await connect();assert.deepEqual(privateAttempts,[]);
  console.log('EXACT release loop '+vb+' '+vc+' '+vb+(continuousBaseline?' '+vc:'')+' SHA-256 exports equal (3/3 each)');
});

test('a jump superseding a pending resize retains the new viewport width',async t=>{
 const {page}=await open(t);await instrumentLayout(page);const bytes=await loadFixture(page,208);
 await jumpTo(page,24);
 await page.evaluate(()=>{
  const p=alphaTab.AlphaTabApi.prototype,original=p.renderScore;let delayed=false;
  p.renderScore=function(...args){if(!delayed){delayed=true;globalThis.resizeInFlight=true;return;}return original.apply(this,args);};
 });
 await page.setViewportSize({width:390,height:844});
 await page.waitForFunction(()=>globalThis.resizeInFlight===true);
 await jumpTo(page,49);
 assert.equal(await page.evaluate(()=>{const pane=document.querySelector('#score .score-pane:not(.render-candidate)');return pane.querySelector('.score-surface').offsetWidth===pane.clientWidth;}),true);
 assert.equal(await visibleTarget(page,49),true);
 assert.deepEqual(await download(page),bytes);
});

// Coordinates from the renderer's public bounds; not a test-only DOM button.
async function barPoint(page,n) {
  return page.evaluate(n=>{
    const api=layoutProbe.apis.at(-1);
    const pane=document.querySelector('#score .score-pane:not(.render-candidate)');
    const r=pane.querySelector('.at-surface').getBoundingClientRect();
    const b=api.boundsLookup.findMasterBarByIndex(n-1).realBounds;
    const p=pane.getBoundingClientRect();
    const left=Math.max(r.left+b.x,p.left+2),right=Math.min(r.left+b.x+b.w,p.right-2);
    const top=Math.max(r.top+b.y,p.top+2),bottom=Math.min(r.top+b.y+b.h,p.bottom-2);
    if(right<=left||bottom<=top)throw Error('bar not visible: '+n);
    return {x:(left+right)/2,y:(top+bottom)/2};
  },n);
}
async function tapBar(page,n,device='mouse') {
  const p=await barPoint(page,n), prior=Number(await page.locator('#score').getAttribute('data-completed'));
  if(device==='touch')await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
  await page.waitForFunction(({n,prior})=>{const d=document.querySelector('#score').dataset;return +d.completed>prior&&+d.start===n;},{n,prior});
  assert.equal(await page.locator('#measure').inputValue(),String(n));
  assert.equal(await visibleTarget(page,n),true);
}
test('direct measure click locates the painted measure without re-layout',async t=>{
  const {page}=await open(t);await instrumentLayout(page);
  const bytes=await loadFixture(page,208);await jumpTo(page,24);
  const prior=await page.evaluate(()=>[layoutProbe.calls,layoutProbe.layouts]);
  const frame=await page.locator('#score').boundingBox();
  await tapBar(page,23);await tapBar(page,24);
  await jumpTo(page,208);await tapBar(page,208);
  assert.deepEqual(await page.evaluate(()=>[layoutProbe.calls,layoutProbe.layouts]),prior);
  assert.deepEqual(await page.locator('#score').boundingBox(),frame);
  assert.deepEqual(await download(page),bytes);
});
test('direct measure touch locates while long press, drag, multi-touch and cancellation do not',async t=>{
  const ctx=await browser.newContext({locale:'zh-TW',viewport:{width:810,height:1080},hasTouch:true,isMobile:true,acceptDownloads:true});
  t.after(()=>ctx.close());const page=await ctx.newPage();await page.goto(origin);page.setDefaultTimeout(5000);
  await instrumentLayout(page);await loadFixture(page,208);await jumpTo(page,24);
  await tapBar(page,23,'touch');
  const p=await barPoint(page,24), prior=await page.locator('#score').getAttribute('data-completed');
  await page.mouse.move(p.x,p.y);await page.mouse.down();await page.waitForTimeout(550);await page.mouse.up();
  await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+24,p.y+24,{steps:4});await page.mouse.up();
  const pointer=(type,id,x,y,primary)=>({type,id,x,y,primary});
  for(const events of [
    [pointer('pointerdown',101,p.x,p.y,true),pointer('pointerdown',102,p.x+10,p.y,false),pointer('pointerup',102,p.x+10,p.y,false),pointer('pointerup',101,p.x,p.y,true)],
    [pointer('pointerdown',103,p.x,p.y,true),pointer('pointercancel',103,p.x,p.y,true),pointer('pointerup',103,p.x,p.y,true)]
  ])await page.evaluate(events=>{const pane=document.querySelector('#score .score-pane:not(.render-candidate)');for(const e of events)pane.dispatchEvent(new PointerEvent(e.type,{bubbles:true,pointerId:e.id,pointerType:'touch',isPrimary:e.primary,button:0,clientX:e.x,clientY:e.y}));},events);
  await page.waitForTimeout(150);assert.equal(await page.locator('#score').getAttribute('data-completed'),prior);
  await tapBar(page,24,'touch');
});

for(const [kind,bar] of [['rest-only','<measure number="2"><note><rest measure="yes"/><duration>16</duration><type>whole</type></note></measure>'],['empty','<measure number="2"></measure>']])test('direct measure selection handles a '+kind+' bar, orientation and four-string branch',async t=>{
  const {page}=await open(t);await instrumentLayout(page);
  const xml=(await readFile(sample,'utf8')).replace(/<measure number="2">[\s\S]*?<\/measure>/,bar);
  const bytes=Buffer.from(xml);
  await page.locator('#file').setInputFiles({name:'rest.musicxml',mimeType:'application/xml',buffer:bytes});await ready(page);
  const prior=Number(await page.locator('#score').getAttribute('data-completed')), p=await barPoint(page,2);
  await page.mouse.click(p.x,p.y);
  await page.waitForFunction(prior=>{const d=document.querySelector('#score').dataset;return +d.completed>prior&&d.start==='2';},prior);
  assert.equal(await page.locator('#measure').inputValue(),'2');
  assert.deepEqual(await download(page),bytes);
  await page.locator('#sample').click();await page.locator('#score[data-first-note="4:0:4"]').waitFor();
  await page.locator('#four').click();await page.locator('#score[data-first-note="3:7:4"]').waitFor();
  await page.setViewportSize({width:1180,height:820});
  await page.waitForFunction(()=>{const pane=document.querySelector('#score .score-pane:not(.render-candidate)');return pane.querySelector('.score-surface').offsetWidth===pane.clientWidth;});
  await tapBar(page,2);
  assert.equal(await page.locator('#four').getAttribute('aria-pressed'),'true');
});

test('direct measure ignores scroll, gaps and stale gestures; newest tap survives offline',async t=>{
  const {ctx,page}=await open(t);await instrumentLayout(page);
  const bytes=await loadFixture(page,208);await jumpTo(page,24);
  const pane=page.locator('#score .score-pane:not(.render-candidate)');
  const initial=await page.locator('#score').getAttribute('data-completed');
  const p=await barPoint(page,24);
  // Moving the pane while a pointer is held invalidates even unchanged screen coordinates.
  await page.mouse.move(p.x,p.y);await page.mouse.down();
  await pane.evaluate(e=>e.scrollTop+=34);await page.waitForTimeout(80);await page.mouse.up();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#score').getAttribute('data-completed'),initial);
  await jumpTo(page,24);
  const prior=await page.locator('#score').getAttribute('data-completed');
  // A click in the pane side-padding, outside every actual bar bound, is inert.
  const gap=await pane.evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.left+1,y:r.top+6};});
  await page.mouse.click(gap.x,gap.y);await page.waitForTimeout(100);
  assert.equal(await page.locator('#score').getAttribute('data-completed'),prior);
  // Dispatch two complete intentional gestures in a single task so only the
  // last target can complete; the real input remains accessible.
  const p23=await barPoint(page,23),p24=await barPoint(page,24);
  await page.evaluate(points=>{
    for(const [i,p] of points.entries()){
      const target=document.elementFromPoint(p.x,p.y);
      for(const type of ['pointerdown','pointerup'])target.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:50+i,pointerType:'mouse',isPrimary:true,button:0,clientX:p.x,clientY:p.y}));
    }
  },[p23,p24]);
  await page.waitForFunction(prior=>{const d=document.querySelector('#score').dataset;return +d.completed>+prior&&d.start==='24';},prior);
  assert.equal(await page.locator('#measure').inputValue(),'24');
  await page.locator('#save').click();await page.locator('#offline[data-state="ready"]').waitFor();
  await ctx.setOffline(true);const reads=networkReads;
  await page.reload();await instrumentLayout(page);await libraryOpen(page);
  await page.getByRole('button',{name:'fixture-208.musicxml',exact:true}).click();await ready(page);await jumpTo(page,24);await tapBar(page,23);
  assert.deepEqual(await download(page),bytes);assert.equal(networkReads,reads,JSON.stringify(networkPaths.slice(reads)));
});
