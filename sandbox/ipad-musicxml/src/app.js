import {readScore, MAX_INPUT_BYTES} from './musicxml.js';
import {copy} from './i18n.js';
import {supported,installShell,listSaved,loadSaved,saveScore,readiness} from "./storage.js";
import {exercise} from './sync.js';
const $ = (id) => document.getElementById(id);
const alphaTab = globalThis.alphaTab;
const PAGE = 12;
let offlineCheck=0, writing=false, records=[];
let selection, branch = 'original', view, candidate, start = 1, request = 0, pending = false, status = '';
const debugTiming = ['localhost','127.0.0.1','[::1]'].includes(location.hostname) && new URLSearchParams(location.search).get('debugTiming')==='1';
if(debugTiming) globalThis.__bassnoteTiming=[];
const t = copy;
const selected = () => selection?.[branch];
function translate() {
  for(const el of document.querySelectorAll('[data-copy]')) el.textContent=t(el.dataset.copy);
  showLibrary();
  $('status').textContent=status ? t(status) : '';
  $('score').setAttribute('aria-label',t('scoreRegion'));
  if($('sync-status').dataset.state) syncState($('sync-status').dataset.state);
}
function state(isPending, error='') {
  pending=isPending;
  $('cancel').hidden=!isPending;
  $('error').hidden=!error;
  $('error').textContent=error ? t(error) : '';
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
// AlphaTab lays out ties against the renderer belonging to the origin bar.
// Include the dependency closure of all notes within the requested window.
// The approved 600-bar input bound also bounds this loop; each earlier origin
// strictly decreases the first index, so even chained ties terminate.
export function renderWindow(s, target) {
  const total=s.score.masterBars.length;
  if(!Number.isSafeInteger(target)||target<1||target>total||total>600)throw Error('render range');
  const last=Math.min(target+PAGE-1,total);
  let first=target;
  for(let index=last-1;index>=first-1;index--) {
    for(const staff of s.track.staves) {
      for(const voice of staff.bars[index]?.voices ?? []) {
        for(const beat of voice.beats) for(const note of beat.notes) {
          if(!note.tieOrigin)continue;
          const origin=note.tieOrigin.beat?.voice?.bar?.index;
          if(!Number.isSafeInteger(origin)||origin<0||origin>index)throw Error('tie origin outside score');
          first=Math.min(first,origin+1);
        }
      }
    }
  }
  return {first,last};
}
function dispose(entry) {
  if(!entry)return;
  clearTimeout(entry.timer);
  try {entry.renderer?.destroy();} finally {entry.surface.remove();}
}
function discardCandidate() {
  const old=candidate;
  candidate=undefined; // callbacks during destroy are already stale
  dispose(old);
}
function scoreWidth(container) {
  const css=getComputedStyle(container);
  return container.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
}
function recordTiming(entry, outcome) {
  if(!debugTiming || entry.target!==208)return;
  const log=globalThis.__bassnoteTiming;
  log.push({operation:entry.kind,target:entry.target,first:entry.first,last:entry.last,
    width:entry.width,outcome,preRenderMs:Math.round(entry.renderSince-entry.since),
    createMs:entry.createMs??null,layoutMs:entry.layoutMs??null,disposeMs:entry.disposeMs??null,
    totalMs:entry.completedMs??Math.round(performance.now()-entry.since)});
  if(log.length>32)log.shift();
}
function beginRender(next,wanted,target,since,kind) {
  discardCandidate();
  const s=next[wanted], container=$('score');
  let bounds;
  try {bounds=renderWindow(s,target);}
  catch {
    if(selection)updateControls(selected());else $('reader').hidden=true;
    state(false,kind==='import'?'bad':'jumpBad');return;
  }
  const {first,last}=bounds;
  // The first import needs a measurable reader. Subsequent candidates use an
  // absolutely positioned, invisible surface with the visible score's width.
  $('reader').hidden=false;
  const surface=document.createElement('div');
  surface.className='render-candidate';
  surface.setAttribute('aria-hidden','true');
  container.append(surface);
  const entry={next,wanted,target,since,kind,first,last,surface,width:scoreWidth(container),renderSince:performance.now()};
  surface.style.width=entry.width+'px';
  candidate=entry;
  function fail() {
    if(candidate!==entry)return;
    recordTiming(entry,'failed');
    discardCandidate();
    if(selection) updateControls(selected());
    else $('reader').hidden=true;
    state(false,kind==='import'?'bad':'jumpBad');
  }
  // A lost renderer callback must not leave an invisible candidate forever.
  entry.timer=setTimeout(fail,10000);
  try {
    if(entry.width<=0)throw Error('unmeasurable renderer');
    const renderer=new alphaTab.AlphaTabApi(surface,{
      core:{scriptFile:new URL('./assets/alphaTab.min.js',location.href).href,
        fontDirectory:new URL('./assets/font/',location.href).href,useWorkers:false,enableLazyLoading:false},
      player:{enablePlayer:false},
      display:{startBar:first,barCount:last-first+1,barsPerRow:3,staveProfile:alphaTab.StaveProfile.Tab}
    });
    entry.renderer=renderer;
    entry.createMs=Math.round(performance.now()-entry.renderSince);
    renderer.error.on(()=>{entry.failed=true;queueMicrotask(fail);});
    renderer.postRenderFinished.on(()=>{
      entry.layoutMs=Math.round(performance.now()-entry.layoutSince);
      // A callback can precede a synchronous exception or be delivered after
      // another request. Never publish a failed, superseded or empty surface.
      queueMicrotask(()=>{
        if(candidate!==entry || entry.failed)return;
        if(!surface.querySelector('svg')){fail();return;}
        if(scoreWidth(container)!==entry.width) {
          beginRender(next,wanted,target,since,kind);
          return;
        }
        const previous=view, changed=selection!==next;
        clearTimeout(entry.timer);
        candidate=undefined;view=entry;
        surface.className='';surface.style.removeProperty('width');surface.removeAttribute('aria-hidden');
        selection=next;branch=wanted;start=target;
        const disposeSince=performance.now();
        dispose(previous);
        entry.disposeMs=Math.round(performance.now()-disposeSince);
        updateControls(s);
        container.dataset.start=target;
        container.dataset.rangeStart=first;
        container.dataset.rangeEnd=last;
        container.dataset.strings=s.strings;
        container.dataset.firstNote=s.firstNote;
        container.dataset.total=s.score.masterBars.length;
        container.dataset.effects=s.effects;
        const ms=Math.round(performance.now()-since);
        container.dataset.renderMs=ms;
        entry.completedMs=ms;
        $('timing').textContent='定位 '+target+' / '+s.score.masterBars.length+' · 顯示 '+first+'–'+last+' · '+ms+' ms';
        recordTiming(entry,'rendered');
        state(false);
        if(changed){offlineState('notReady');void checkOffline();}
      });
    });
    entry.layoutSince=performance.now();
    renderer.renderScore(s.score,[s.track.index]);
  } catch {entry.failed=true;fail();}
}
async function initiate(loader) {
  const mine=++request;
  const since=performance.now();
  discardCandidate();
  state(true);
  try {
    await new Promise(resolve=>setTimeout(resolve, 0));
    if(mine!==request) return;
    const next=await loader();
    if(mine!==request) return;
    beginRender(next,'original',1,since,'import');
  } catch { if(mine===request) {if(!selection)$('reader').hidden=true;state(false,'bad');} }
}
function cancel() {
  if(pending) {
    ++request;discardCandidate();state(false);
    if(!selection)$('reader').hidden=true;
  }
}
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
  if(!selection?.[name] || (name===branch&&!candidate)) return;
  navigate(1,name);
}
$('original').addEventListener('click',()=>chooseBranch('original'));
$('four').addEventListener('click',()=>chooseBranch('four'));
function navigate(bar, wanted=branch) {
  if(!selection?.[wanted] || !Number.isSafeInteger(bar) || bar<1 || bar>selection[wanted].score.masterBars.length) return;
  ++request;state(false);
  beginRender(selection,wanted,bar,performance.now(),'jump');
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
