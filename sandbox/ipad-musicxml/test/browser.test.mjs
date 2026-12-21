import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { test, before, after } from 'node:test';
import { longFixture } from '../tools/long-fixture.mjs';
import { chromium } from 'playwright-core';

const sample = new URL('../../../fixtures/night-road-01/answer.musicxml', import.meta.url);
let browser, server, origin, networkReads=0;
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
      res.end(await readFile(new URL('../dist' + name, import.meta.url)));
    } catch { res.statusCode=404; res.end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  browser = await chromium.launch({executablePath, args:['--disable-dev-shm-usage']});
});
after(async () => { await browser?.close(); await new Promise(resolve => server ? server.close(resolve) : resolve()); });
async function open(t) {
  const ctx = await browser.newContext({viewport:{width:810,height:1080}, acceptDownloads:true});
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
  await page.locator('#language').selectOption('en');
  await page.locator('#sample').click();
  await ready(page);
  const original = await download(page);
  const chosen = page.waitForEvent('filechooser');
  await page.locator('#pick').click();
  // Even valid MusicXML bytes under an unsupported filename must be rejected.
  await (await chosen).setFiles({name:'unrelated.txt', mimeType:'text/plain', buffer:original});
  const alert = page.locator('#error[role=alert]');
  await alert.waitFor({state:'visible'});
  assert.match(await alert.textContent(), /Choose a MusicXML file \(\.musicxml or \.xml\)/);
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

test('the three approved locales fit portrait and landscape and keep sync marked simulated', async t => {
  const {page} = await open(t);
  await page.locator('#sample').click();
  await ready(page);
  for(const viewport of [{width:390,height:844},{width:1180,height:820}]) {
    await page.setViewportSize(viewport);
    for(const [lang,label] of [['zh-Hant','模擬：未上傳'],['ja','模擬：送信なし'],['en','Simulated: not uploaded']]) {
      await page.locator('#language').selectOption(lang);
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await page.locator('[data-copy=simulated]').textContent(),label);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    }
  }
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
