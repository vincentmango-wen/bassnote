import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import * as i18n from '../src/i18n.js';
const src = name => readFile(new URL('../src/'+name, import.meta.url),'utf8');
test('UI has only Traditional Chinese and no language-dependent resolution', async () => {
  const html=await src('index.html'), app=await src('app.js');
  assert.match(html,/<html lang="zh-Hant">/);
  assert.doesNotMatch(html, /id="language"|for="language"|data-copy="language"|<select\b/);
  assert.doesNotMatch(app,/navigator\.language|\blocale\b|\$\('language'\)/);
  assert.deepEqual(Object.keys(i18n),['copy']);
  assert.equal(i18n.copy('simulated'),'模擬：未上傳');
  assert.equal(i18n.copy('ready'),'離線可開啟');
  assert.match(i18n.copy('bad'),/\.musicxml 或 \.xml/);
  for(const key of [...html.matchAll(/data-copy="([^"]+)"/g)].map(m=>m[1])) assert.notEqual(i18n.copy(key),key);
  for(const key of ['scoreRegion','record-missing','shell-missing','save-failed','insecure','empty','conflict','replayed','kept']) assert.notEqual(i18n.copy(key),key);
});
