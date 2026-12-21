import {readScore, MAX_INPUT_BYTES} from './musicxml.js';
import {copy, locale} from './i18n.js';
import {supported,installShell,listSaved,loadSaved,saveScore,readiness} from "./storage.js";
import {exercise} from './sync.js';
const $ = (id) => document.getElementById(id);
const alphaTab = globalThis.alphaTab;
const PAGE = 12;
let lang = locale(navigator.language);
let offlineCheck=0, writing=false, records=[];
let selection, branch = 'original', view, start = 1, request = 0, pending = false, status = '';
const t = (key) => copy(lang,key);
const selected = () => selection?.[branch];
function translate() {
  document.documentElement.lang=lang;
  $('language').value=lang;
  for(const el of document.querySelectorAll('[data-copy]')) el.textContent=t(el.dataset.copy);
  showLibrary();
  $('status').textContent=status ? t(status) : '';
  $('error').textContent=t('bad');
  $('score').setAttribute('aria-label',t('scoreRegion'));
  if($('sync-status').dataset.state) syncState($('sync-status').dataset.state);
}
function state(isPending, error=false) {
  pending=isPending;
  $('cancel').hidden=!isPending;
  $('error').hidden=!error;
  status=isPending ? 'importing' : '';
  $('status').textContent=status ? t(status) : '';
}
function updateControls(s) {
  $('title').textContent=s.score.title || s.name;
  $('reader').hidden=false;
  $('sync').hidden=false;
  $('four').hidden=!selection.four;
  $('original').setAttribute('aria-pressed',branch==='original');
  $('four').setAttribute('aria-pressed',branch==='four');
  $('measure').value=start;
  $('measure').max=s.score.masterBars.length;
  $('prev').disabled=start<=1;
  $('next').disabled=start+PAGE>s.score.masterBars.length;
}
function render(s, bar, since=performance.now()) {
  const container=$('score');
  view?.destroy();
  container.replaceChildren();
  for(const key of ['start','strings','firstNote','total','renderMs','effects']) delete container.dataset[key];
  $('timing').textContent='';
  const renderer=new alphaTab.AlphaTabApi(container,{
    core:{scriptFile:new URL('./assets/alphaTab.min.js',location.href).href,
      fontDirectory:new URL('./assets/font/',location.href).href,useWorkers:false,enableLazyLoading:false},
    player:{enablePlayer:false},
    display:{startBar:bar,barCount:PAGE,barsPerRow:3,staveProfile:alphaTab.StaveProfile.Tab}
  });
  view=renderer;
  renderer.error.on(() => { if(view===renderer) state(false,true); });
  renderer.postRenderFinished.on(() => {
    if(view!==renderer || container.dataset.renderMs || !container.querySelector('svg')) return;
    container.dataset.start=bar;
    container.dataset.strings=s.strings;
    container.dataset.firstNote=s.firstNote;
    container.dataset.total=s.score.masterBars.length;
    container.dataset.effects=s.effects;
    const ms=Math.round(performance.now()-since);
    container.dataset.renderMs=ms;
    $('timing').textContent=bar+' / '+s.score.masterBars.length+' · '+ms+' ms';
  });
  renderer.renderScore(s.score,[s.track.index]);
}
function show(next, since, wanted='original') {
  const previous=selection, previousBranch=branch, previousStart=start;
  selection=next; branch=wanted; start=1;
  try { updateControls(selected()); render(selected(),start,since); offlineState('notReady'); void checkOffline(); }
  catch (error) {
    selection=previous; branch=previousBranch; start=previousStart;
    if(selected()) {updateControls(selected());render(selected(),start);}
    else { $('reader').hidden=true; $('sync').hidden=true; }
    throw error;
  }
}
async function initiate(loader) {
  const mine=++request;
  const since=performance.now();
  state(true);
  try {
    await new Promise(resolve=>setTimeout(resolve, 0));
    if(mine!==request) return;
    const next=await loader();
    if(mine!==request) return;
    show(next,since);
    state(false);
  } catch { if(mine===request) state(false,true); }
}
function cancel() { if(pending) {++request;state(false);} }
$('pick').addEventListener('click', ()=>$('file').click());
$('cancel').addEventListener('click',cancel);
$('file').addEventListener('cancel',cancel);
$('file').addEventListener('change', () => {
  const f=$('file').files[0];
  $('file').value='';
  if(f) void initiate(async () => {
    if(!f.size || f.size>MAX_INPUT_BYTES) throw new Error('file size');
    return {original:readScore(await f.arrayBuffer(),f.name,alphaTab)};
  });
});
async function asset(filename) {
  const r=await fetch(new URL('./assets/'+filename,location.href));
  if(!r.ok) throw new Error('fixture unavailable');
  return readScore(await r.arrayBuffer(),filename,alphaTab);
}
$('sample').addEventListener('click',()=>void initiate(async () => {
  const [original,four]=await Promise.all([asset('night-road-01.musicxml'),asset('night-road-01-four.musicxml')]);
  return {original,four};
}));
function chooseBranch(name) {
  if(!selection?.[name] || name===branch) return;
  branch=name;
  navigate(1);
}
$('original').addEventListener('click',()=>chooseBranch('original'));
$('four').addEventListener('click',()=>chooseBranch('four'));
function navigate(bar) {
  if(!selected() || !Number.isSafeInteger(bar) || bar<1 || bar>selected().score.masterBars.length) return;
  start=bar;
  updateControls(selected());
  render(selected(),start);
}
$('jump').addEventListener('click',()=>navigate(Number($('measure').value)));
$('measure').addEventListener('keydown',event=>{if(event.key==='Enter') $('jump').click();});
$('prev').addEventListener('click',()=>navigate(Math.max(1,start-PAGE)));
$('next').addEventListener('click',()=>navigate(start+PAGE));
function backup() {
  const s=selected();
  if(!s) return;
  const u=URL.createObjectURL(new Blob([s.source],{type:'application/vnd.recordare.musicxml+xml'}));
  const link=document.createElement('a');
  link.href=u;link.download=s.name;
  document.body.append(link);
  link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(u),2000);
}
$('backup').addEventListener('click',backup);
$('language').addEventListener('change',()=>{lang=locale($('language').value);translate();});
function offlineState(name) {
  $('offline').dataset.state=name;
  $('offline').dataset.copy=name;
  $('offline').textContent=t(name);
}
async function checkOffline() {
  const mine=++offlineCheck;
  if(!selection || writing) return;
  const snap=selection;
  try {
    const result=await readiness(snap);
    if(mine===offlineCheck && snap===selection) offlineState(result);
  } catch {
    if(mine===offlineCheck && snap===selection) offlineState('record-missing');
  }
}
function showLibrary() {
  const parent=$('saved');
  parent.replaceChildren();
  if(!records.length){parent.textContent=t(supported()?'empty':'insecure');return;}
  for(const row of records) {
    const b=document.createElement('button');b.type='button';b.textContent=row.name;
    b.addEventListener('click',()=>void initiate(async()=>{
      const saved=await loadSaved(row.id);
      if(!saved?.original) {void refreshLibrary();throw new Error('missing record');}
      const open=(v)=>readScore(v.bytes,v.name,alphaTab);
      return {id:saved.id,original:open(saved.original),...(saved.four?{four:open(saved.four)}:{})};
    }));
    parent.append(b);
  }
}
async function refreshLibrary() {
  if(!supported())return;
  try {
    records=(await listSaved()).sort((a,b)=>b.updated-a.updated).map(({id,name})=>({id,name}));
    showLibrary();
  } catch {records=[];showLibrary();}
}
$('save').disabled=!supported();
$('save').addEventListener('click',async()=>{
  if(writing||!selection||!supported())return;
  const snap=selection;
  writing=true;
  ++offlineCheck;
  $('save').disabled=true;
  let saved=false;
  try {
    snap.id=await saveScore(snap);
    saved=true;
    void refreshLibrary();
  } catch { if(selection===snap) offlineState('save-failed'); }
  finally {
    writing=false;
    $('save').disabled=false;
    if(saved||selection!==snap) void checkOffline();
  }
});
$('recheck').addEventListener('click',()=>void checkOffline());
if(supported()) {
  navigator.serviceWorker.addEventListener('controllerchange',()=>void checkOffline());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkOffline();});
  addEventListener('offline',()=>void checkOffline());
  installShell();
  void refreshLibrary();
}

function syncState(state) {
  const status=$('sync-status');
  status.dataset.state=state;
  status.hidden=false;
  status.textContent=t(state);
  $('conflict-actions').hidden=state!=='conflict' && state!=='kept';
  $('keep-local').disabled=state==='kept';
}
$('sync-conflict').addEventListener('click',()=>syncState(exercise('conflict').status));
$('sync-retry').addEventListener('click',()=>syncState(exercise('retry').status));
$('keep-local').addEventListener('click',()=>syncState('kept'));
$('sync-backup').addEventListener('click',backup);
translate();
