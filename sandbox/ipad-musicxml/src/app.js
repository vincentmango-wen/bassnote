import {readScore, MAX_INPUT_BYTES} from './musicxml.js';
import {copy} from './i18n.js';
import {supported,installShell,listSaved,loadSaved,saveScore,readiness} from "./storage.js";
import {exercise} from './sync.js';
import {VERSION} from './shell.js';
const $ = (id) => document.getElementById(id);
const alphaTab = globalThis.alphaTab;
let offlineCheck=0, writing=false, records=[];
let selection, branch = 'original', view, candidate, start = 1, request = 0, pending = false, status = '';
let jumping, resizeTimer, visiblePosition=1, completedOperation=0;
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
  document.body.classList.add('reading');
  $('sync').hidden=false;
  $('four').disabled=!selection.four;
  $('original').setAttribute('aria-pressed',branch==='original');
  $('four').setAttribute('aria-pressed',branch==='four');
  $('measure').value=start;
  $('measure').max=s.score.masterBars.length;
}
function cancelJump(restore=false) {
  const old=jumping;
  jumping=undefined;
  if(!old)return;
  cancelAnimationFrame(old.frame);
  clearTimeout(old.timer);
  if(restore && view===old.entry) {
    old.entry.pane.scrollTop=old.priorTop;
    mark(old.entry,old.priorTarget);
  }
}
function dispose(entry) {
  if(!entry)return;
  clearTimeout(entry.timer);
  cancelAnimationFrame(entry.frame);
  entry.stopManual?.();
  try {entry.renderer?.destroy();} finally {entry.pane.remove();}
}
function discardCandidate() {
  const old=candidate;
  candidate=undefined;
  dispose(old);
}
function paneWidth(pane) { return pane.clientWidth; }
function bounds(entry,target) {
  const bar=entry.renderer?.boundsLookup?.findMasterBarByIndex(target-1);
  return bar?.realBounds;
}
function canvas(entry) {return entry.surface.querySelector('.at-surface');}
function screenBounds(entry,target,canvasRect) {
  const b=bounds(entry,target), r=canvasRect??canvas(entry)?.getBoundingClientRect();
  if(!b||!r)return;
  return {left:r.left+b.x,top:r.top+b.y,right:r.left+b.x+b.w,bottom:r.top+b.y+b.h};
}
function intersects(a,b) {
  return a && b && a.right>b.left && a.left<b.right && a.bottom>b.top && a.top<b.bottom;
}
function painted(entry,target) {
  const b=screenBounds(entry,target), viewport=entry.pane.getBoundingClientRect();
  if(!intersects(b,viewport))return false;
  // For the pinned alphaTab renderer each beat is grouped by its unique ID.
  // Verify the requested bar's real glyphs, not an unrelated rendered SVG.
  const s=entry.next[entry.wanted];
  const beats=s.track.staves.flatMap(staff=>(staff.bars[target-1]?.voices??[]).flatMap(voice=>voice.beats));
  for(const beat of beats) {
    for(const g of entry.surface.querySelectorAll('svg g.b'+beat.id)) {
      const rect=g.getBoundingClientRect();
      if(g.childElementCount && rect.width>0 && rect.height>0 && intersects(rect,viewport)&&intersects(rect,b))return true;
    }
  }
  // A score can include an intentionally empty measure, with staff lines but
  // no note glyph group. In that case require an actual SVG for its own bounds.
  if(beats.some(beat=>beat.notes?.length))return false;
  return [...entry.surface.querySelectorAll('.at-surface > div > svg')].some(svg=>{
    const rect=svg.getBoundingClientRect();
    return svg.childElementCount && intersects(rect,b)&&intersects(rect,viewport)&&
      rect.top<=b.top+1 && rect.bottom>=b.bottom-1;
  });
}
function mark(entry,target) {
  const b=bounds(entry,target), c=canvas(entry);
  if(!b||!c)return;
  if(!entry.marker) {
    entry.marker=document.createElement('div');
    entry.marker.className='measure-marker';
    entry.marker.setAttribute('aria-hidden','true');
    entry.surface.append(entry.marker);
  }
  const cr=c.getBoundingClientRect(),sr=entry.surface.getBoundingClientRect();
  Object.assign(entry.marker.style,{left:(cr.left-sr.left+b.x)+'px',top:(cr.top-sr.top+b.y)+'px',width:b.w+'px',height:b.h+'px'});
}
function moveTo(entry,target) {
  const b=screenBounds(entry,target);
  if(!b)return false;
  const viewport=entry.pane.getBoundingClientRect();
  entry.pane.scrollTop=Math.max(0,entry.pane.scrollTop+b.top-viewport.top-10);
  mark(entry,target);
  return true;
}
function recordTiming(entry,outcome) {
  if(!debugTiming || entry.target!==208)return;
  const log=globalThis.__bassnoteTiming;
  log.push({operation:entry.kind,target:entry.target,first:1,last:entry.last,
    width:entry.width,outcome,preRenderMs:Math.round(entry.renderSince-entry.since),
    createMs:entry.createMs??null,layoutMs:entry.layoutMs??null,disposeMs:entry.disposeMs??null,
    totalMs:entry.completedMs??Math.round(performance.now()-entry.since)});
  if(log.length>32)log.shift();
}
function reportPosition(entry,target,since,kind) {
  start=visiblePosition=target;
  entry.lastGoodTop=entry.pane.scrollTop;entry.lastGoodTarget=target;
  const container=$('score'), total=entry.next[entry.wanted].score.masterBars.length;
  container.dataset.start=target;
  container.dataset.rangeStart=1;
  container.dataset.rangeEnd=total;
  const ms=Math.round(performance.now()-since);
  container.dataset.renderMs=ms;
  container.dataset.completed=++completedOperation;
  $('timing').textContent='定位 '+target+' / '+total+' · '+ms+' ms';
  $('measure').value=target;
  state(false);
  recordTiming({...entry,target,kind,since,renderSince:since,completedMs:ms,
    ...(kind==='jump'?{createMs:0,layoutMs:0,disposeMs:0}:{})},'rendered');
}
function restoreReadable(entry) {
  if(view!==entry)return;
  cancelJump(true);entry.stopManual?.();
  entry.pane.scrollTop=entry.lastGoodTop??entry.pane.scrollTop;
  const target=entry.lastGoodTarget??start;
  visiblePosition=target;mark(entry,target);
  $('measure').value=target;
  state(false,'jumpBad');
}
function followManualScroll(entry) {
  // Only user scrolling updates the logical reading anchor. Programmatic jumps
  // keep their exact target even when the final bar is clamped at the bottom.
  let manual=false,frame=0,timer;
  const clear=()=>{cancelAnimationFrame(frame);clearTimeout(timer);};
  const allow=()=>{if(view===entry){cancelJump();manual=true;}};
  for(const event of ['wheel','touchstart','pointerdown','keydown'])entry.pane.addEventListener(event,allow,{passive:true});
  entry.manual=()=>{manual=true;};
  entry.pane.addEventListener('scroll',()=>{
    if(view!==entry||!manual||jumping)return;
    clear();
    function observePaint(){
      if(view!==entry||jumping||!manual)return;
      const viewport=entry.pane.getBoundingClientRect(),rect=canvas(entry)?.getBoundingClientRect();
      if(!rect)return;
      for(let n=1;n<=entry.last;n++){
        const b=screenBounds(entry,n,rect);
        if(b&&b.top>=viewport.bottom)break;
        if(b&&b.bottom>viewport.top+5&&painted(entry,n)){
          visiblePosition=n;entry.lastGoodTop=entry.pane.scrollTop;entry.lastGoodTarget=n;
          $('timing').textContent='目前 '+n+' / '+entry.last;
          if(document.activeElement!==$('measure'))$('measure').value=n;
          clear();return;
        }
      }
      frame=requestAnimationFrame(observePaint);
    }
    timer=setTimeout(()=>restoreReadable(entry),10000);
    frame=requestAnimationFrame(observePaint);
  });
  entry.stopManual=()=>{manual=false;clear();};
}
function beginRender(next,wanted,target,since,kind) {
  cancelJump(true);
  discardCandidate();
  const s=next[wanted], container=$('score'), total=s.score.masterBars.length;
  if(!Number.isSafeInteger(target)||target<1||target>total||total>600) {
    state(false,kind==='import'?'bad':'jumpBad');return;
  }
  // A separate, overlapping scroll viewport keeps all candidate chunks in
  // measurable observer geometry, without touching the committed score.
  $('reader').hidden=false;
  document.body.classList.add('reading');
  const pane=document.createElement('div'),surface=document.createElement('div');
  pane.className='score-pane render-candidate';
  pane.setAttribute('aria-hidden','true');
  surface.className='score-surface';
  pane.append(surface);container.append(pane);
  const entry={next,wanted,target,since,kind,first:1,last:total,pane,surface,width:paneWidth(pane),renderSince:performance.now()};
  surface.style.width=entry.width+'px';
  candidate=entry;
  function fail() {
    if(candidate!==entry)return;
    recordTiming(entry,'failed');
    discardCandidate();
    if(selection)updateControls(selected());
    else {$('reader').hidden=true;document.body.classList.remove('reading');}
    state(false,kind==='import'?'bad':'jumpBad');
  }
  function finish() {
    if(candidate!==entry||entry.failed)return;
    if(paneWidth(pane)!==entry.width) {beginRender(next,wanted,target,since,kind);return;}
    // A user may scroll the still-readable old pane while a rotation candidate
    // is mounting. Its current logical anchor supersedes the old resize target.
    if(kind==='resize'&&selection===next&&target!==visiblePosition&&
      Number.isSafeInteger(visiblePosition)&&visiblePosition>=1&&visiblePosition<=total) {
      target=entry.target=visiblePosition;
      if(!moveTo(entry,target)){fail();return;}
      entry.frame=requestAnimationFrame(finish);return;
    }
    if(!painted(entry,target)){entry.frame=requestAnimationFrame(finish);return;}
    // The target has actually been mounted in the staging pane, not just laid out.
    const previous=view,changed=selection!==next;
    clearTimeout(entry.timer);
    candidate=undefined;view=entry;
    pane.classList.remove('render-candidate');pane.removeAttribute('aria-hidden');
    selection=next;branch=wanted;start=target;
    const disposeSince=performance.now();dispose(previous);entry.disposeMs=Math.round(performance.now()-disposeSince);
    updateControls(s);mark(entry,target);followManualScroll(entry);
    container.dataset.strings=s.strings;
    container.dataset.firstNote=s.firstNote;
    container.dataset.total=total;
    container.dataset.effects=s.effects;
    reportPosition(entry,target,since,kind);
    if(changed){offlineState('notReady');void checkOffline();}
  }
  entry.timer=setTimeout(fail,10000);
  try {
    if(entry.width<=0)throw Error('unmeasurable renderer');
    const renderer=new alphaTab.AlphaTabApi(surface,{
      core:{scriptFile:new URL('./assets/alphaTab.min.js',location.href).href,
        fontDirectory:new URL('./assets/font/',location.href).href,useWorkers:false,enableLazyLoading:true},
      player:{enablePlayer:false},
      display:{layoutMode:alphaTab.LayoutMode.Page,barsPerRow:entry.width<470?2:3,staveProfile:alphaTab.StaveProfile.Tab}
    });
    entry.renderer=renderer;
    entry.createMs=Math.round(performance.now()-entry.renderSince);
    renderer.error.on(()=>{
      if(candidate===entry){entry.failed=true;queueMicrotask(fail);}
      else if(view===entry)restoreReadable(entry);
    });
    renderer.postRenderFinished.on(()=>{
      if(candidate!==entry||entry.failed)return;
      entry.layoutMs=Math.round(performance.now()-entry.layoutSince);
      if(!moveTo(entry,target)){fail();return;}
      cancelAnimationFrame(entry.frame);
      entry.frame=requestAnimationFrame(finish);
    });
    entry.layoutSince=performance.now();
    renderer.renderScore(s.score,[s.track.index]);
  } catch {entry.failed=true;fail();}
}
async function initiate(loader) {
  const mine=++request;
  const since=performance.now();
  cancelJump(true);discardCandidate();
  state(true);
  try {
    await new Promise(resolve=>setTimeout(resolve, 0));
    if(mine!==request) return;
    const next=await loader();
    if(mine!==request) return;
    beginRender(next,'original',1,since,'import');
  } catch { if(mine===request) {if(!selection){$('reader').hidden=true;document.body.classList.remove('reading');}state(false,'bad');} }
}
function cancel() {
  if(pending) {
    ++request;discardCandidate();state(false);
    if(!selection){$('reader').hidden=true;document.body.classList.remove('reading');}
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
  if(!selection?.[name] || (name===branch&&!candidate))return;
  const target=Math.min(visiblePosition,selection[name].score.masterBars.length);
  ++request;state(false);
  beginRender(selection,name,target,performance.now(),'branch');
}
$('original').addEventListener('click',()=>chooseBranch('original'));
$('four').addEventListener('click',()=>chooseBranch('four'));
function navigate(bar) {
  if(!view)return;
  if(!Number.isSafeInteger(bar)||bar<1||bar>view.last) {
    cancelJump(true);state(false,'invalidMeasure');return;
  }
  ++request;discardCandidate();
  if(view.width!==paneWidth(view.pane)){
    beginRender(selection,branch,bar,performance.now(),'jumpResize');return;
  }
  const entry=view, priorTop=jumping?.priorTop??entry.lastGoodTop??entry.pane.scrollTop,priorTarget=jumping?.priorTarget??entry.lastGoodTarget??start;
  cancelJump();
  entry.stopManual?.();
  const job={entry,target:bar,priorTop,priorTarget,since:performance.now()};
  jumping=job;
  if(!moveTo(entry,bar)){cancelJump(true);state(false,'jumpBad');return;}
  function fail() {
    if(jumping!==job)return;
    cancelJump(true);state(false,'jumpBad');
  }
  job.timer=setTimeout(fail,10000);
  function complete() {
    if(jumping!==job||view!==entry)return;
    if(!painted(entry,bar)){job.frame=requestAnimationFrame(complete);return;}
    cancelJump();reportPosition(entry,bar,job.since,'jump');
  }
  job.frame=requestAnimationFrame(complete);
}
// Treat only a short primary pointer gesture on the committed painted pane
// as selection. Capture observation never prevents native scroll or zoom.
let measureTap;
const tapLimit=8, tapDuration=450;
function cancelMeasureTap(){measureTap=undefined;}
function measureAt(entry,x,y) {
  const viewport=entry.pane.getBoundingClientRect(), c=canvas(entry)?.getBoundingClientRect();
  if(!c||x<viewport.left||x>=viewport.right||y<viewport.top||y>=viewport.bottom)return;
  for(let n=1;n<=entry.last;n++){
    const b=screenBounds(entry,n,c);
    if(b&&b.top>=viewport.bottom)break;
    if(b&&x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom&&painted(entry,n))return n;
  }
}
function tapMoved(e,tap) {
  return Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>tapLimit;
}
document.addEventListener('pointerdown',e=>{
  if(measureTap){cancelMeasureTap();return;}
  if(!view||candidate||!e.isPrimary||e.button!==0||!view.pane.contains(e.target))return;
  const target=measureAt(view,e.clientX,e.clientY);
  if(!target)return;
  measureTap={entry:view,id:e.pointerId,target,x:e.clientX,y:e.clientY,top:view.pane.scrollTop,width:paneWidth(view.pane),since:performance.now()};
},{capture:true,passive:true});
document.addEventListener('pointermove',e=>{
  if(measureTap&&e.pointerId===measureTap.id&&tapMoved(e,measureTap))cancelMeasureTap();
},{capture:true,passive:true});
document.addEventListener('pointerup',e=>{
  const tap=measureTap;cancelMeasureTap();
  if(!tap||tap.id!==e.pointerId||!e.isPrimary||tapMoved(e,tap)||performance.now()-tap.since>tapDuration||
    view!==tap.entry||candidate||!view.pane.contains(e.target)||view.pane.scrollTop!==tap.top||
    paneWidth(view.pane)!==tap.width||measureAt(view,e.clientX,e.clientY)!==tap.target)return;
  navigate(tap.target);
},{capture:true,passive:true});
for(const name of ['pointercancel','contextmenu','wheel','scroll','visibilitychange'])
  document.addEventListener(name,cancelMeasureTap,{capture:true,passive:true});
window.addEventListener('blur',cancelMeasureTap);
window.addEventListener('resize',cancelMeasureTap);
$('jump').addEventListener('click',()=>navigate(Number($('measure').value)));
$('measure').addEventListener('keydown',event=>{if(event.key==='Enter')$('jump').click();});
$('top').addEventListener('click',()=>navigate(1));
$('score').addEventListener('keydown',event=>{
  if(!view||event.target!==$('score'))return;
  const pane=view.pane;
  const delta={ArrowDown:40,ArrowUp:-40,PageDown:pane.clientHeight*.9,PageUp:-pane.clientHeight*.9,Home:-pane.scrollHeight,End:pane.scrollHeight}[event.key];
  if(delta===undefined)return;
  event.preventDefault();cancelJump();view.manual();pane.scrollTop+=delta;
});
const resizeObserver=new ResizeObserver(()=>{
  clearTimeout(resizeTimer);
  resizeTimer=setTimeout(()=>{
    const entry=candidate??view;
    if(!entry||entry.width===paneWidth(entry.pane))return;
    const target=candidate?entry.target:Math.min(visiblePosition,entry.last);
    beginRender(entry.next,entry.wanted,target,performance.now(),candidate?entry.kind:'resize');
  },60);
});
resizeObserver.observe($('score'));
const spacious=matchMedia('(min-width:600px) and (min-height:600px)');
function placeActions(){
  const parent=spacious.matches?$('footer-actions'):$('menu-actions');
  const controls=$('primary-actions');
  if(controls.parentElement!==parent)parent.append(controls);
}
spacious.addEventListener('change',placeActions);placeActions();
function resizeViewport(){
  const v=window.visualViewport;
  if(v&&v.scale===1)document.documentElement.style.setProperty('--visible-height',Math.floor(v.height)+'px');
  else document.documentElement.style.removeProperty('--visible-height');
}
window.visualViewport?.addEventListener('resize',resizeViewport);addEventListener('resize',resizeViewport);resizeViewport();
$('library-toggle').addEventListener('click',()=>{
  const open=$('library-toggle').getAttribute('aria-expanded')!=='true';
  $('library-toggle').setAttribute('aria-expanded',String(open));
  $('library').classList.toggle('is-open',open);
});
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
    b.addEventListener('click',()=>{
      $('library').classList.remove('is-open');$('library-toggle').setAttribute('aria-expanded','false');
      void initiate(async()=>{
      const saved=await loadSaved(row.id);
      if(!saved?.original) {void refreshLibrary();throw new Error('missing record');}
      const open=(v)=>readScore(v.bytes,v.name,alphaTab);
      return {id:saved.id,original:open(saved.original),...(saved.four?{four:open(saved.four)}:{})};
      });
    });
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
  try {
    const target=sessionStorage.getItem('bassnote-reader-local-id');
    sessionStorage.removeItem('bassnote-reader-local-id');
    if(target)void initiate(async()=>{
      const saved=await loadSaved(target);
      if(!saved?.original)throw new Error('missing record');
      const open=v=>readScore(v.bytes,v.name,alphaTab);
      return {id:saved.id,original:open(saved.original),...(saved.four?{four:open(saved.four)}:{})};
    });
  }catch{}
}
$('cloud-library').addEventListener('click',()=>{location.href='./library.html'});

// Read only the controlling worker's immutable shell version; a waiting
// candidate is never activated or used to clear the existing storage here.
const versionButton=$('version');
versionButton.dataset.pageVersion=VERSION;
let versionCheck=0, versionRegistration;
function workerVersion(worker) {
  return new Promise(resolve=>{
    if(!worker){resolve('');return;}
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();resolve('');},600);
    channel.port1.onmessage=event=>{
      clearTimeout(timer);channel.port1.close();
      const v=event.data?.version;
      resolve(typeof v==='string'&&/^[a-f0-9]{24}$/.test(v)?v:'');
    };
    try {worker.postMessage({type:'bassnote-shell-version'},[channel.port2]);}
    catch {clearTimeout(timer);channel.port1.close();resolve('');}
  });
}
async function versionStatus(reg=versionRegistration) {
  const mine=++versionCheck,worker=navigator.serviceWorker?.controller;
  const active=await workerVersion(worker);
  if(mine!==versionCheck||worker!==navigator.serviceWorker?.controller)return;
  const waiting=Boolean(reg?.waiting);
  versionButton.dataset.activeVersion=active;
  versionButton.dataset.update=waiting?'waiting':'none';
  const label=waiting?'更新待重開':'版本 '+VERSION.slice(0,7);
  versionButton.textContent=label;
  versionButton.title='頁面版本 '+VERSION+'；控制版本 '+(active||'未確認')+
    (waiting?'。新版本已下載，請儲存樂譜，關閉此網站所有分頁再重開。':'。點擊檢查是否有新版本。');
  versionButton.setAttribute('aria-label',versionButton.title);
  $('update-guidance').hidden=!waiting;
  versionButton.classList.toggle('version-waiting',waiting);
}
function observeRegistration(reg) {
  versionRegistration=reg;
  function observeWorker() {
    const installing=reg.installing;
    installing?.addEventListener('statechange',()=>void versionStatus(reg));
    void versionStatus(reg);
  }
  reg.addEventListener('updatefound',observeWorker);
  observeWorker();
}
versionButton.textContent='版本 '+VERSION.slice(0,7);
versionButton.title='頁面版本 '+VERSION+'；控制版本未確認';
if(supported()) {
  navigator.serviceWorker.ready.then(observeRegistration).catch(()=>{});
  navigator.serviceWorker.addEventListener('controllerchange',()=>void versionStatus());
  versionButton.addEventListener('click',async()=>{
    try{
      const reg=versionRegistration??await navigator.serviceWorker.getRegistration();
      if(reg&&!reg.waiting&&navigator.onLine)await reg.update();
      await versionStatus(reg);
      if(reg?.waiting) $('update-guidance').hidden=false;
    }catch {void versionStatus();}
  });
}else versionButton.disabled=true;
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
