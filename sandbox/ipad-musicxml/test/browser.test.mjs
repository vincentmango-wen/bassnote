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
let browser, server, origin, networkReads=0, releaseOverride;
before(async () => {
  const b = spawnSync(process.execPath, ['build.mjs'], {encoding:'utf8'});
  assert.equal(b.status, 0, b.stderr);
  server = createServer(async(req,res) => {
    networkReads++;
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
async function download(page, id = '#backup') {
  const event = page.waitForEvent('download');
  await page.locator(id).click();
  return await readFile(await (await event).path());
}
async function ready(page) { await page.locator('#score svg').first().waitFor({state:'visible'}); }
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
  await page.locator('#save').click();
  await page.locator('#offline[data-state="ready"]').waitFor();
  await ctx.setOffline(true);
  const priorReads=networkReads;
  await page.reload();
  await page.locator('#saved button').first().click();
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
  await page.locator('#save').click();
  await page.locator('#offline[data-state="ready"]').waitFor();
  await page.evaluate(async () => {
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      await cache.delete(new URL('/assets/font/Bravura.woff2',location.href));
    }
  });
  await page.locator('#recheck').click();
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
  await page.locator('#recheck').click();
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
  await page.locator('#save').click();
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
  await page.locator('#sync-conflict').click();
  await page.locator('#sync-status[data-state="conflict"]').waitFor();
  await page.locator('#keep-local').click();
  assert.deepEqual(await download(page,'#sync-backup'),await readFile(sample));
  await page.locator('#sync-retry').click();
  await page.locator('#sync-status[data-state="replayed"]').waitFor();
  assert.equal(requests.filter(r=>r.url().startsWith('http')).length,0);
  assert.deepEqual(await download(page),await readFile(sample));
});

test('Traditional Chinese UI is fixed across locale preferences and phone/iPad/desktop widths', async t => {
  for(const locale of ['zh-TW','ja-JP','en-US']) {
    const {page}=await open(t,locale);
    await page.locator('#sample').click();
    await ready(page);
    await page.locator('#sync-conflict').click();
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
  await page.locator('#save').click();
  await page.locator('#offline[data-state="ready"]').waitFor();
  assert.equal(await page.locator('#offline').textContent(),'離線可開啟');
  const priorReads=networkReads;
  await ctx.setOffline(true);
  await page.close();
  const again=await ctx.newPage();
  await again.goto(origin);
  await again.getByRole('button',{name:'長譜-208.musicxml'}).click();
  await again.locator('#score[data-total="208"] svg').first().waitFor();
  assert.equal(await again.locator('#four').isVisible(),false);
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
  const assets=Object.fromEntries(Object.entries(hashes).filter(([n])=>n!=='sw.js'&&!n.endsWith('.txt')));
  b.set('shell.js',Buffer.from('export const VERSION='+JSON.stringify(versionB)+';\nexport const ASSETS='+JSON.stringify(assets)+';\n'));
  const broken=new Map(b);
  broken.set('style.css',Buffer.from('corrupt bytes'));
  t.after(()=>{releaseOverride=undefined;});
  await page.locator('#sample').click(); await ready(page);
  await page.locator('#save').click();
  await page.locator('#offline[data-state="ready"]').waitFor();
  const original=await download(page);
  const cacheKey=v=>'bassnote-ipad-shell-%2F:'+v;
  const checkCache=async(p,v)=>p.evaluate(async key=>(await caches.keys()).filter(k=>k.startsWith('bassnote-ipad-shell-')).join()===key,cacheKey(v));
  assert.equal(await checkCache(page,versionA),true);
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
    await p.close();
    const next=await ctx.newPage();
    await next.goto(origin);
    await next.waitForFunction(async key=>Boolean(navigator.serviceWorker.controller)&&(await caches.keys()).filter(k=>k.startsWith('bassnote-ipad-shell-')).join()===key,cacheKey(version));
    await next.reload();
    await next.locator('#saved button').first().click();await ready(next);
    await next.locator('#offline[data-state="ready"]').waitFor();
    assert.deepEqual(await download(next),original);
    return next;
  };
  const pageB=await switchRelease(page,b,versionB);
  const pageA=await switchRelease(pageB,a,versionA);
  await ctx.setOffline(true);
  const reads=networkReads;
  await pageA.reload();
  await pageA.locator('#saved button').first().click();await ready(pageA);
  await pageA.locator('#offline[data-state="ready"]').waitFor();
  assert.deepEqual(await download(pageA),original);
  assert.equal(networkReads,reads);
});

test('all 13 tie destinations and both neighboring controls render exact bounded windows', async t=>{
  const {page}=await open(t);
  const bytes=Buffer.from(longFixture(await readFile(sample,'utf8')));
  await page.evaluate(()=>{
    const p=alphaTab.AlphaTabApi.prototype, original=p.renderScore;
    p.renderScore=function(...args){globalThis.testApi=this;return original.apply(this,args);};
  });
  await page.locator('#file').setInputFiles({name:'ties.musicxml',mimeType:'application/xml',buffer:bytes});
  await page.locator('#score[data-total="208"] svg').first().waitFor({state:'visible'});
  for(const target of [...Array.from({length:13},(_,i)=>[7+16*i,8+16*i,9+16*i]).flat(),208]){
    const first=target%16===8?target-1:target, last=Math.min(target+11,208);
    await page.locator('#measure').fill(String(target));await page.locator('#jump').click();
    await page.locator('#score[data-start="'+target+'"] svg').first().waitFor({state:'visible'});
    assert.equal(await page.locator('#error').isVisible(),false);
    const actual=await page.evaluate(()=>Array.from({length:208},(_,i)=>i+1).filter(i=>testApi.boundsLookup.findMasterBarByIndex(i-1)));
    assert.deepEqual(actual,Array.from({length:last-first+1},(_,i)=>i+first));
    assert.equal(await page.locator('#score').getAttribute('data-range-start'),String(first));
    assert.equal(await page.locator('#score').getAttribute('data-range-end'),String(last));
    assert.match(await page.locator('#timing').textContent(),new RegExp('顯示 '+first+'–'+last));
    assert.equal(await page.locator('#measure').inputValue(),String(target));
  }
  await page.locator('#measure').fill('24');await page.locator('#jump').click();
  await page.locator('#score[data-start="24"]').waitFor();
  await page.locator('#next').click();await page.locator('#score[data-start="36"]').waitFor();
  await page.locator('#prev').click();await page.locator('#score[data-start="24"]').waitFor();
  assert.deepEqual(await download(page),bytes);
});

test('renderer fault keeps prior visible view and export; a later successful jump clears guidance', async t=>{
  const {page}=await open(t);
  const bytes=Buffer.from(longFixture(await readFile(sample,'utf8')));
  await page.locator('#file').setInputFiles({name:'ties.musicxml',mimeType:'application/xml',buffer:bytes});
  await page.locator('#score[data-total="208"] svg').first().waitFor({state:'visible'});
  await page.evaluate(()=>{
    const p=alphaTab.AlphaTabApi.prototype, original=p.renderScore;
    p.renderScore=function(...args){
      if(this.settings.display.startBar===49)throw Error('synthetic render fault');
      return original.apply(this,args);
    };
  });
  await page.locator('#measure').fill('49');await page.locator('#jump').click();
  await page.locator('#error').waitFor({state:'visible'});
  assert.match(await page.locator('#error').textContent(),/小節/);
  assert.equal(await page.locator('#score').getAttribute('data-start'),'1');
  assert.equal(await page.locator('#score svg').first().isVisible(),true);
  assert.deepEqual(await download(page),bytes);
  await page.locator('#measure').fill('24');await page.locator('#jump').click();
  await page.locator('#score[data-start="24"] svg').first().waitFor({state:'visible'});
  assert.equal(await page.locator('#error').isVisible(),false);
});

test('rapid jumps and resize reject stale success/error callbacks without replacing the good TAB', async t=>{
  const {page}=await open(t);
  const bytes=Buffer.from(longFixture(await readFile(sample,'utf8')));
  await page.evaluate(()=>{
    const p=alphaTab.AlphaTabApi.prototype, original=p.renderScore;
    p.renderScore=function(...args){globalThis.initialApi=this;return original.apply(this,args);};
  });
  await page.locator('#file').setInputFiles({name:'ties.musicxml',mimeType:'application/xml',buffer:bytes});
  await page.locator('#score[data-total="208"] svg').first().waitFor({state:'visible'});
  await page.evaluate(()=>{
    const p=alphaTab.AlphaTabApi.prototype, original=p.renderScore;
    const callbacks=new WeakMap();
    for(const proto of new Set([Object.getPrototypeOf(initialApi.postRenderFinished),Object.getPrototypeOf(initialApi.error)])){
      const on=proto.on;
      proto.on=function(fn){const list=callbacks.get(this)??[];list.push(fn);callbacks.set(this,list);return on.call(this,fn);};
    }
    let delayed=false;
    p.renderScore=function(...args){
      if(this.settings.display.startBar===49&&!delayed){
        delayed=true;
        globalThis.lateCallbacks=()=>{for(const fn of callbacks.get(this.error)??[])fn(Error('late error'));for(const fn of callbacks.get(this.postRenderFinished)??[])fn();};
        return;
      }
      return original.apply(this,args);
    };
  });
  await page.locator('#measure').fill('49');await page.locator('#jump').click();
  await page.waitForFunction(()=>typeof lateCallbacks==='function');
  assert.equal(await page.locator('#score').getAttribute('data-start'),'1');
  const visible=page.locator('#score > div:not(.render-candidate) svg').first();
  assert.equal(await visible.isVisible(),true);
  await page.setViewportSize({width:390,height:844});
  await page.locator('#measure').fill('24');await page.locator('#jump').click();
  await page.locator('#score[data-start="24"] svg').first().waitFor({state:'visible'});
  await page.evaluate(()=>lateCallbacks());
  assert.equal(await page.locator('#score').getAttribute('data-start'),'24');
  assert.equal(await page.locator('#error').isVisible(),false);
  assert.equal(await page.locator('#score > div').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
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

test('dependency closure follows chained earlier ties and rejects invalid bounds', async t=>{
  const {page}=await open(t);
  const result=await page.evaluate(async()=>{
    const {renderWindow}=await import('/app.js');
    const note=origin=>({tieOrigin:{beat:{voice:{bar:{index:origin}}}}});
    const bars=Array.from({length:40},()=>({voices:[{beats:[{notes:[]}]}]}));
    bars[23].voices[0].beats[0].notes=[note(22)];
    bars[22].voices[0].beats[0].notes=[note(20)];
    bars[20].voices[0].beats[0].notes=[note(19)];
    const s={score:{masterBars:Array(40)},track:{staves:[{bars}]}};
    const chained=renderWindow(s,24), last=renderWindow(s,40);
    const invalid=[];
    for(const [target,total,origin] of [[0,40,19],[24,601,19],[24,40,-1],[24,40,21]]){
      s.score.masterBars=Array(total);bars[20].voices[0].beats[0].notes=[note(origin)];
      try {renderWindow(s,target);invalid.push(false);}catch{invalid.push(true);}
    }
    return {chained,last,invalid};
  });
  assert.deepEqual(result,{chained:{first:20,last:35},last:{first:40,last:40},invalid:[true,true,true,true]});
});

test('a candidate completed after resize is replaced at current measurable width before commit', async t=>{
  const {page}=await open(t);
  const bytes=Buffer.from(longFixture(await readFile(sample,'utf8')));
  await page.locator('#file').setInputFiles({name:'ties.musicxml',mimeType:'application/xml',buffer:bytes});
  await page.locator('#score[data-total="208"] svg').first().waitFor({state:'visible'});
  await page.evaluate(()=>{
    const p=alphaTab.AlphaTabApi.prototype, original=p.renderScore;
    globalThis.widths=[];
    p.renderScore=function(...args){
      if(this.settings.display.startBar===23){
        widths.push(document.querySelector('.render-candidate').getBoundingClientRect().width);
        if(widths.length===1){globalThis.completeOld=()=>original.apply(this,args);return;}
      }
      return original.apply(this,args);
    };
  });
  await page.locator('#measure').fill('24');await page.locator('#jump').click();
  await page.waitForFunction(()=>typeof completeOld==='function');
  assert.equal(await page.locator('#score').getAttribute('data-start'),'1');
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>completeOld());
  await page.locator('#score[data-start="24"] svg').first().waitFor({state:'visible'});
  const widths=await page.evaluate(()=>globalThis.widths);
  assert.equal(widths.length,2);
  assert.notEqual(widths[0],widths[1]);
  const liveWidth=await page.locator('#score > div').evaluate(el=>el.getBoundingClientRect().width);
  assert.ok(Math.abs(widths[1]-liveWidth)<1);
  assert.equal(await page.locator('#error').isVisible(),false);
  assert.deepEqual(await download(page),bytes);
});
