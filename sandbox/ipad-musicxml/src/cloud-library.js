import {cloudConfig} from './cloud-config.js';
import {createAuth,configured,sha256} from './cloud-auth.js';
import {CloudApi} from './cloud-api.js';
import {CloudStore,syncDraft,reconcileStage} from './cloud-store.js';
import {readScore} from './musicxml.js';
import {listSaved,loadSaved,installShell,shellComplete,supported} from './storage.js';
const $=id=>document.getElementById(id), store=new CloudStore();
const config=cloudConfig, enabled=configured(config)&&config.origin===location.origin;
const auth=createAuth(enabled?config:null);
const api=enabled?new CloudApi(config,()=>auth.token()):null;
let authorized=false,local=[],remote=[],usage=null,drafts=[],links=[],active=null,selected=null,conflicting=null,view='welcome',filter='all',busy=false,action=null,openedBy=null;
const canRead=()=>authorized&&!!auth.token(), canSend=()=>canRead()&&navigator.onLine&&!busy;
const branchName=b=>b==='four-string'?'四弦版':'原譜';
const uiError=error=>error?.code==='upload-definitively-rejected'?'暫存上傳已明確被拒絕。草稿保留，可再次手動同步。':({401:'登入已失效，請重新登入。草稿仍保留。',403:'此帳號未獲曲庫授權。',404:'找不到該曲譜或版本。',409:'版本衝突、重複項目或使用量需要確認；原資料保留。',422:'檔案格式、大小或指紋驗證失敗，原資料保留。',503:'暫時無法確認提交結果，請稍後手動核對，不重複上傳。'}[error?.status]??'操作未完成，原資料與草稿仍保留。');
function status(t,error=false){$('library-result').textContent=error?'':t;$('library-error').hidden=!error;$('library-error').textContent=error?t:''}
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el}
function button(text,fn,disabled=false){const b=node('button',text);b.type='button';b.disabled=disabled;b.onclick=fn;return b}
function show(name){view=name;for(const id of ['welcome','selection','conflict','trash-screen'])$(id).hidden=id!==name}
function summary(){const signed=canRead();if(!signed&&view==='conflict')$('current-details').textContent='登入後查看雲端版本';$('cloud-status').textContent=signed?(navigator.onLine?'已登入 · 連線中':'已登入 · 離線'):'本機模式 · 未登入';
 $('login').hidden=signed;$('login').disabled=!enabled||!navigator.onLine||busy;$('logout').hidden=!signed;
 $('cloud-filter').disabled=!signed;$('trash').disabled=!signed||!navigator.onLine;
 if(!signed&&filter==='cloud')filter='local';
 $('cloud-usage').hidden=!signed||!usage;if(signed&&usage)$('cloud-usage').textContent='曲庫用量：'+usage.activeSongs+'／'+usage.songLimit+' 首；'+((usage.retainedBytes+usage.reservedBytes)/1000000).toFixed(2)+'／'+(usage.byteLimit/1000000)+' MB（含保留版本與暫存預留）';
 if(!signed){remote=[];usage=null;if(view==='trash-screen'||(selected?.kind==='cloud')){selected=null;show('welcome')}}
}
function localLinks(id){return links.filter(x=>x.localId===id)}
function localTitle(row){const d=drafts.find(x=>x.localId===row.id&&x.request.scoreTitle);return d?.request.scoreTitle??row.name}
async function localStatus(row){
 const pending=drafts.some(d=>d.localId===row.id&&!['committed','restarted'].includes(d.state));
 if(pending)return drafts.some(d=>d.localId===row.id&&d.state==='conflict')?'版本衝突 · 本機草稿保留':'本機變更 · 待同步';
 const ours=localLinks(row.id);let same=false;
 if(ours.length){same=(!row.original||ours.some(x=>x.branch==='original'))&&(!row.four||ours.some(x=>x.branch==='four-string'));for(const m of ours){const src=m.branch==='original'?row.original:row.four;if(!src||await sha256(src.bytes)!==m.sha256){same=false;break}}}
 let offline=false;try{offline=await shellComplete()}catch{}
 if(same&&canRead()) {
  // Compare only currently verified server heads, not a stale receipt alone.
  for(const m of ours){const server=remote.find(s=>s.scoreId===m.scoreId);if(server?.heads?.[m.branch]?.revisionId!==m.revisionId){same=false;break}}
  if(same)return offline?'離線可開啟 · 已同步':'已同步 · 離線尚未驗證';
 }
 return ours.length?(offline?'離線可開啟 · 本機副本':'本機副本 · 離線尚未驗證'):'僅此裝置 · 未上傳';
}
async function refresh({readCloud=false}={}){
 summary();
 try{local=await listSaved();drafts=await store.drafts();links=await store.links()}catch{local=[];links=[];drafts=[];status('無法讀取本機儲存空間，請保留備份。',true)}
 if(readCloud&&canRead()&&navigator.onLine&&api){
  try{
   const results=[];let cursor=null;
   for(let i=0;i<30;i++){const page=await api.request('/api/scores'+(cursor?'?cursor='+encodeURIComponent(cursor):''));if(!Array.isArray(page.items))throw Error();results.push(...page.items);if(page.usage&&canRead())usage=page.usage;cursor=page.cursor;if(!cursor)break;if(i===29)throw Error()}
   if(canRead())remote=results;else remote=[];
  }catch(e){if(e.status===401||e.status===403){auth.logout();authorized=false;remote=[]}status(uiError(e),true)}
 }
 await renderList();if(view==='selection'&&selected)await renderSelection(selected);summary();
}
async function renderList(){
 const target=$('scores');target.replaceChildren();let count=0;
 for(const row of local){
  if(filter==='cloud')continue;
  const b=button(localTitle(row),()=>void renderSelection({kind:'local',id:row.id}));b.dataset.localId=row.id;b.setAttribute('aria-current',String(selected?.kind==='local'&&selected.id===row.id));
  b.append(node('span',await localStatus(row)));target.append(b);count++;
 }
 if(canRead()&&filter!=='local')for(const song of remote){
  if(filter==='all'&&links.some(x=>x.scoreId===song.scoreId&&local.some(l=>l.id===x.localId)))continue;
  const b=button(song.title,()=>void renderSelection({kind:'cloud',id:song.scoreId}));b.dataset.cloudId=song.scoreId;b.setAttribute('aria-current',String(selected?.kind==='cloud'&&selected.id===song.scoreId));b.append(node('span','雲端版本 · 下載後可練習'));target.append(b);count++;
 }
 if(!count)target.append(node('p','尚無曲譜。請從本機匯入，或登入後讀取私人曲庫。','muted'));
 $('count').textContent=count+' 首';
 for(const [name,id] of [['all','all-filter'],['local','local-filter'],['cloud','cloud-filter']])$(id).setAttribute('aria-pressed',String(name===filter));
}
function setButtons(localRow,cloudRow){
 $('open-local').hidden=!localRow;$('export-local').hidden=!localRow;$('save-cloud').hidden=!localRow;
 $('save-cloud').disabled=busy;$('save-cloud').textContent=canRead()?'儲存至雲端':'建立本機待同步草稿';
 $('download-cloud').hidden=!cloudRow;$('download-cloud').disabled=!canSend();
 $('delete-cloud').hidden=!cloudRow;$('delete-cloud').disabled=!canSend();$('history').hidden=!cloudRow;$('history').disabled=!canSend();
}
async function renderSelection(sel){
 selected=sel;let row=sel.kind==='local'?local.find(x=>x.id===sel.id):null;
 let cloud=sel.kind==='cloud'&&canRead()?remote.find(x=>x.scoreId===sel.id):null;
 if(row&&canRead()){const assoc=localLinks(row.id)[0];cloud=assoc?remote.find(x=>x.scoreId===assoc.scoreId):null}
 if(!row&&!cloud){selected=null;show('welcome');return}
 active={row,cloud};show('selection');$('score-name').textContent=cloud?.title??localTitle(row);$('score-status').textContent=row?await localStatus(row):'僅雲端 · 尚未下載';
 $('versions').replaceChildren();for(const [b,k] of [['original','original'],['four-string','four']]){
  const src=row?.[k],head=cloud?.heads?.[b];if(!src&&!head)continue;const x=node('div',undefined,'version');x.append(node('strong',branchName(b)),node('p',head?'修訂 '+head.sequence+(src?' · 本機副本':' · 雲端'):'本機檔案'),node('p',src?.name??head.filename));$('versions').append(x)
 }
 setButtons(row,cloud);$('revision-list').hidden=true;$('pending').replaceChildren();
 for(const d of drafts.filter(x=>row&&x.localId===row.id&&!['committed','restarted'].includes(x.state))){
  const e=node('div',undefined,'version');e.append(node('strong',branchName(d.request.branch)+' · '+({'pending':'待同步','conflict':'衝突','committing':'提交結果待確認','stage-unknown':'上傳結果待確認，請先核對','stage-retry':'暫存拒絕 · 可手動重試','abandoned':'已停止此同步 · 本機草稿保留'}[d.state]??'草稿')),node('p',d.request.filename+' · '+d.request.sha256.slice(0,12)+'…'));
  if(d.state==='conflict')e.append(button('查看衝突',()=>openConflict(d)));
  else if(['pending','stage-unknown','stage-retry','committing'].includes(d.state)){
   if(['pending','stage-retry','committing'].includes(d.state))e.append(button('手動同步',()=>confirmAction('確認同步',d.state==='committing'?'只核對或重試同一提交，不重送檔案。若已逾提交期限，可核對結果或停止此同步。':'使用同一操作及已保存草稿，不會建立另一筆雲端操作。',null,()=>sendDraft(d.opId)),!canSend()));
   e.append(button(d.state==='committing'?'核對提交結果':'核對上傳結果',()=>void reconcileUpload(d.opId,false),!canSend()),
    button('停止此同步',()=>confirmAction('停止此同步','封存這次雲端操作；如已提交則核對收據。本機草稿不刪除，暫存保留至核准清理期限。',null,()=>reconcileUpload(d.opId,true)),!canSend()),
    button('匯出保留草稿',()=>saveFile(d.bytes,d.request.filename)));
  }else if(d.state==='abandoned'){
   e.append(node('p','雲端操作已終止，暫存待安全清理；不會自動上傳。'),
    button('以原草稿重新建立待同步',()=>confirmAction('重新建立待同步草稿','使用已凍結的原檔和版本條件，共用原本曲譜；只建立本機草稿，不會立即上傳。',null,async()=>{await store.restartDraft(d.opId,crypto.randomUUID(),true);await refresh();status('新待同步草稿已保留，尚未上傳。')}),busy),
    button('匯出保留草稿',()=>saveFile(d.bytes,d.request.filename)));
  }else e.append(button('手動同步',()=>confirmAction('確認同步',d.request.filename+'，僅送出已保存草稿。',null,()=>sendDraft(d.opId)),!canSend()));
  $('pending').append(e);
 }
 await renderList();
}
function gotoReader(localId){try{if(localId)sessionStorage.setItem('bassnote-reader-local-id',localId);else sessionStorage.removeItem('bassnote-reader-local-id')}catch{}location.href='/index.html'}
function saveFile(bytes,name){const url=URL.createObjectURL(new Blob([bytes],{type:'application/xml'}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function field(title,value='',type='text'){
 const label=node('label',undefined,'field'),cap=node('span',title),input=node('input');input.type=type;input.value=value;input.maxLength=200;label.append(cap,input);return {label,input}
}
function selectField(title,opts){const label=node('label',undefined,'field'),cap=node('span',title),input=node('select');for(const [v,t] of opts){const op=node('option',t);op.value=v;input.append(op)}label.append(cap,input);return {label,input}}
function confirmAction(title,text,fields,fn){
 if(busy)return;openedBy=document.activeElement;action=fn;$('dialog-title').textContent=title;$('dialog-copy').textContent=text;$('dialog-fields').replaceChildren();if(fields)$('dialog-fields').append(...fields);
 $('confirm-dialog').showModal();($('dialog-fields').querySelector('input,select')??$('cancel-action')).focus();
}
$('cancel-action').onclick=()=>$('confirm-dialog').close();$('confirm-dialog').addEventListener('close',()=>{action=null;openedBy?.focus()});
$('confirm-action').onclick=async()=>{const doIt=action;if(!doIt)return;$('confirm-dialog').close();try{await doIt()}catch(e){status(uiError(e),true)}};
async function sendDraft(id){
 if(!canSend()){status('草稿已保留。請登入並恢復連線後再手動同步。');return}
 busy=true;summary();try{await syncDraft(store,api,id,true);status('已取得提交收據，正在核對雲端版本。')}catch(e){status(uiError(e),true);const d=await store.getDraft(id);if(d?.state==='conflict')openConflict(d)}
 finally{busy=false;await refresh({readCloud:true})}
}
async function reconcileUpload(id,stop){
 if(!canSend())return;
 busy=true;summary();let message,error=false;
 try{
  const result=await reconcileStage(store,api,id,true,stop);
  if(result.state==='committed')message='已取得提交收據，正在核對雲端版本。';
  else if(result.state==='abandoned')message='已確認同步終止；原草稿與暫存清理期限保留。';
  else if(result.state==='not-started')message='目前未查到雲端操作；保留同一草稿，可手動同步。';
  else message=(await store.getDraft(id))?.state==='committing'?'提交結果仍未確認；不會重送。':'上傳結果仍未確認；不會重送。';
 }catch(e){message=uiError(e);error=true;const d=await store.getDraft(id);if(d?.state==='conflict')openConflict(d)}
 finally{busy=false;await refresh({readCloud:true});status(message,error)}
}
function saveDialog(){
 const row=active?.row,cloud=active?.cloud;if(!row)return;
 const ms=localLinks(row.id),orig=ms.find(x=>x.branch==='original');
 const options=[['original','原譜']];if(row.four&&orig)options.push(['four-string','四弦版']);
 const branch=selectField('此次要儲存的版本',options),song=field('歌曲名稱',row.name.replace(/\.(musicxml|xml)$/i,'')),rec=field('錄音版本名稱','版本 01'),record=selectField('錄音來源',[['new','建立新歌曲與錄音'],...[...new Map(remote.map(s=>[s.songId,s])).values()].map(s=>['recording:'+s.songId,(s.songTitle??s.title)+' · 新錄音版本']),...remote.filter(s=>!s.deletedAt).map(s=>[s.scoreId,s.title+' · '+s.recordingLabel])]);
 const selectedCloud=cloud??remote.find(x=>x.scoreId===orig?.scoreId),inputs=orig?[branch.label]:[branch.label,record.label,song.label,rec.label];
 confirmAction('確認儲存至雲端','只處理所選 MusicXML 版本，其他本機譜不會自動上傳。四弦版須在原譜提交後另行儲存。',inputs,async()=>{
  const b=branch.input.value,source=b==='original'?row.original:row.four;if(!source)throw Error();
  if((await store.drafts()).some(d=>d.localId===row.id&&d.request.branch===b&&['pending','stage-unknown','stage-retry','committing','abandoned'].includes(d.state))){status('已有此版本的保留草稿，請先使用原草稿的同步或核對操作。',true);return}
  const link=ms.find(x=>x.branch===b),prior=selectedCloud??orig;
  const picked=remote.find(x=>x.scoreId===record.input.value);
  const newRecording=record.input.value.startsWith('recording:')?remote.find(x=>x.songId===record.input.value.slice(10)):null;
  const attrs=prior??picked;
  if(link&&selectedCloud?.heads?.[b]?.revisionId===link.revisionId&&await sha256(source.bytes)===link.sha256){status('這個版本已同步，沒有檔案變更。');return}
  const intent={opId:crypto.randomUUID(),mode:prior?'revise':'new',branch:b,expectedRevision:link?.revisionId??null,recordingId:attrs?.recordingId??crypto.randomUUID(),songId:attrs?.songId??newRecording?.songId??crypto.randomUUID(),songTitle:attrs?.songTitle??attrs?.title??newRecording?.songTitle??newRecording?.title??song.input.value,recordingLabel:attrs?.recordingLabel??rec.input.value};
  if(prior)intent.scoreId=prior.scoreId;
  if(prior&&!prior.recordingId){status('離線時無法確認錄音識別，請先保留原本本機譜，登入後再選擇同步。',true);return}
  const d=await store.park(row.id,b,intent);
  await refresh();if(canSend())await sendDraft(d.opId);else status('已保留本機待同步草稿，未上傳。');
 })
}
function openConflict(d){
 conflicting=d;show('conflict');$('draft-details').textContent=branchName(d.request.branch)+' · '+d.request.filename+' · '+d.request.sha256.slice(0,12)+'…';$('current-details').textContent=!canRead()?'登入後查看雲端版本':d.conflict?.code==='score-not-found'?'原雲端曲譜已不存在或已刪除；可另建獨立曲譜，不會復原原譜。':d.conflict?.code==='score-deleted'?'原雲端曲譜已刪除；可另建獨立曲譜，不會復原原譜。':d.conflict?.current?'雲端修訂 '+d.conflict.current:'雲端存在相同來源或版本已不同';
}
$('keep').onclick=()=>status('已保留本機草稿與雲端版本，不執行寫入。');
$('backup-draft').onclick=()=>{if(conflicting)saveFile(conflicting.bytes,conflicting.request.filename)};
$('compare').onclick=()=>status('唯讀比較版本識別、來源與檔案指紋，尚無音符級差異比較。');
$('copy-draft').onclick=()=>{
 if(!conflicting)return;const d=conflicting,f=field('副本名稱',(d.request.scoreTitle??d.request.songTitle)+'（副本）');
 confirmAction('另存獨立副本',['score-deleted','score-not-found'].includes(d.conflict?.code)?'原雲端曲譜已不存在或已刪除。建立獨立的新曲譜與錄音識別，保留原草稿及原譜／四弦檔，不復原或覆寫原雲端曲譜；離線則先留本機。':'保留原稿與雲端新版，建立新的曲譜；離線則先留本機。',[f.label],async()=>{
  const result=await store.copyDraft(d.opId,f.input.value,crypto.randomUUID());await refresh();await renderSelection({kind:'local',id:result.localId});
  status('已保留副本草稿，原草稿沒有變更。');if(canSend())await sendDraft(result.draft.opId);
 })
};
$('conflict-back').onclick=()=>{if(selected)void renderSelection(selected);else show('welcome')};
$('save-cloud').onclick=saveDialog;$('open-local').onclick=()=>{if(active?.row)gotoReader(active.row.id)};
$('export-local').onclick=()=>{if(active?.row){saveFile(active.row.original.bytes,active.row.original.name);if(active.row.four)saveFile(active.row.four.bytes,active.row.four.name)}};
$('download-cloud').onclick=()=>{const cloud=active?.cloud;if(!cloud)return;confirmAction('下載至此裝置','先核對原檔及已提供的四弦版指紋，再保存獨立本機副本，原本草稿不覆寫。',null,async()=>{
  if(!canSend())return;busy=true;try{
   const data=await api.request('/api/scores/'+encodeURIComponent(cloud.scoreId));const versions={};
   for(const b of ['original','four-string']){const head=data.heads?.[b];if(!head)continue;const m=await api.request('/api/scores/'+encodeURIComponent(cloud.scoreId)+'/download?revision='+encodeURIComponent(head.revisionId));const bytes=await api.download(m);readScore(bytes,m.filename,globalThis.alphaTab);versions[b]={...m,bytes,url:undefined,key:undefined,versionId:undefined}}
   const item=await store.prepareDownload({scoreId:cloud.scoreId,original:versions.original,four:versions['four-string'],metadata:{recordingId:data.recordingId,songId:data.songId,songTitle:data.songTitle??data.title,recordingLabel:data.recordingLabel,title:data.title}});const id=await store.finishDownload(item);
   await refresh();await renderSelection({kind:'local',id});status('檔案驗證及本機讀回完成。');
  }finally{busy=false;summary()}
 })};
$('history').onclick=async()=>{const cloud=active?.cloud;if(!cloud||!canSend())return;try{const items=await readPages('/api/scores/'+cloud.scoreId+'/revisions');const el=$('revision-list');el.replaceChildren();for(const r of items){const row=node('div',undefined,'version');row.append(node('strong',branchName(r.branch)+' · 修訂 '+r.sequence),node('p','SHA '+r.sha256.slice(0,12)+'…'));const current=cloud.heads[r.branch];if(current?.revisionId!==r.revisionId)row.append(button('以新修訂還原',()=>confirmAction('還原為新修訂','原始檔及歷史保留，不直接覆寫。',null,async()=>{await api.request('/api/scores/'+cloud.scoreId+'/revisions/'+r.revisionId+'/restore','POST',{opId:crypto.randomUUID(),branch:r.branch,expectedRevision:current.revisionId});await refresh({readCloud:true})})));el.append(row)}el.hidden=false}catch(e){status(uiError(e),true)}};
$('delete-cloud').onclick=()=>{const s=active?.cloud;if(!s||!canSend())return;confirmAction('移至最近刪除','只軟刪雲端曲譜，30 天內可復原。本機譜保留。',null,async()=>{
 await api.request('/api/scores/'+s.scoreId,'DELETE',{opId:crypto.randomUUID(),expectedMetadataVersion:s.metadataVersion});selected=null;show('welcome');await refresh({readCloud:true});status('已移至最近刪除。')
 })};
async function readPages(path){
 const list=[];let cursor=null;
 for(let i=0;i<30;i++){
  const p=await api.request(path+(cursor?(path.includes('?')?'&':'?')+'cursor='+encodeURIComponent(cursor):''));
  if(!Array.isArray(p.items))throw Error();
  list.push(...p.items);cursor=p.cursor;if(!cursor)return list;
 }
 throw Error('page-limit-review');
}
async function trash(){if(!canSend())return;show('trash-screen');const el=$('deleted-list');el.replaceChildren();try{
 const items=await readPages('/api/scores?deleted=true');for(const s of items){const row=node('div',undefined,'version'),expired=s.restoreUntil*1000<=Date.now();row.append(node('strong',s.title),node('p',expired?'已逾復原期限 · 待人工清理':'復原期限：'+new Intl.DateTimeFormat('zh-TW',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Taipei'}).format(s.restoreUntil*1000)));
 if(!expired)row.append(button('還原至曲庫',()=>confirmAction('確認還原','原始檔及修訂不改動。',null,async()=>{await api.request('/api/scores/'+s.scoreId+'/restore','POST',{opId:crypto.randomUUID(),expectedMetadataVersion:s.metadataVersion});await trash();await refresh({readCloud:true});status('已讀回復原結果。')})));el.append(row)}if(!items.length)el.append(node('p','最近刪除沒有曲譜。','muted'))
 }catch(e){status(uiError(e),true)}}
$('trash').onclick=()=>void trash();$('trash-back').onclick=()=>{selected=null;show('welcome');void refresh({readCloud:true})};
$('reader-link').onclick=$('import').onclick=()=>gotoReader();$('continue-local').onclick=()=>{filter='local';if(local.length)void renderSelection({kind:'local',id:local[0].id});else status('尚無本機譜。可匯入 MusicXML。');void renderList()};
for(const [name,id] of [['all','all-filter'],['local','local-filter'],['cloud','cloud-filter']])$(id).onclick=()=>{filter=name;void renderList()};
$('login').onclick=async()=>{try{if(enabled)location.assign(await auth.begin())}catch{status('無法開始 Google 登入，請稍後再試。',true)}};
$('logout').onclick=()=>{authorized=false;remote=[];const u=auth.logoutUrl();show('welcome');void refresh();if(u)location.assign(u)};
async function start(){
 if(location.pathname==='/auth/callback.html'){
  const callback=location.href;history.replaceState(null,'','/library.html');
  if(enabled)try{await auth.complete(callback);if((await api.request('/api/session')).authorized!==true)throw Error();authorized=true}catch{auth.logout();status('登入失敗或帳號未獲授權。已保留本機資料。',true)}
 }
 if(supported())installShell();
 for(const d of await store.recoverDownloads().catch(()=>[])){
  try{for(const v of [d.original,d.four].filter(Boolean)){if(await sha256(v.bytes)!==v.sha256)throw Error();readScore(v.bytes,v.filename,globalThis.alphaTab)}await store.finishDownload(d)}catch{status('上次下載未能完成驗證，本機原始資料保留。',true)}
 }
 await refresh({readCloud:true});
 if(!enabled)status('雲端尚未啟用。這個版本僅在裝置保存，沒有 AWS 連線。');
}
addEventListener('offline',()=>{summary();if(view==='selection'&&selected)void renderSelection(selected);else if(active)setButtons(active.row,active.cloud)});addEventListener('online',()=>{summary();if(view==='selection'&&selected)void renderSelection(selected);else if(active)setButtons(active.row,active.cloud);status('網路已恢復。請由你手動同步，不會自動上傳。')});
setInterval(()=>{if(authorized&&!auth.token()){authorized=false;remote=[];selected=null;active=null;show('welcome');void refresh();status('登入已過期，本機與草稿仍保留。')}},1000);
void start().catch(()=>status('無法開啟曲庫，原本的譜仍保留。',true));
