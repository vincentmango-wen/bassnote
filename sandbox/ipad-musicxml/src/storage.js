import {VERSION,ASSETS} from './shell.js';
const scope = new URL('./',import.meta.url).pathname;
export const CACHE = 'bassnote-ipad-shell-' + encodeURIComponent(scope) + ':' + VERSION;
const DB = 'bassnote-ipad-local';
const STORE = 'scores';
const fields = ['original','four'];
export const supported = () => globalThis.isSecureContext && 'serviceWorker' in navigator &&
  'indexedDB' in globalThis && 'caches' in globalThis;
const url = name => new URL(name,import.meta.url).href;
export function installShell() {
  if (!supported()) return;
  void navigator.serviceWorker.register(url('./sw.js'),{type:'module'}).catch(()=>{});
}
export async function shellComplete() {
  if (!supported() || navigator.serviceWorker.controller?.scriptURL!==url('./sw.js') || !(await caches.has(CACHE))) return false;
  const c=await caches.open(CACHE);
  const checks=await Promise.all([...Object.keys(ASSETS),'shell.js'].map(name=>c.match(url(name))));
  return checks.every(r=>r?.ok);
}
function database() {
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open(DB,1);
    r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'id'});
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
    r.onblocked=()=>reject(new Error('storage blocked'));
  });
}
async function operation(mode, fn) {
  const db=await database();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,mode);
      let req;
      tx.oncomplete=()=>resolve(req.result);
      tx.onerror=()=>reject(tx.error);
      tx.onabort=()=>reject(tx.error ?? new Error('storage transaction aborted'));
      try {req=fn(tx.objectStore(STORE));} catch(error){reject(error);}
    });
  } finally { db.close(); }
}
export const loadSaved = id => operation('readonly', s=>s.get(id));
export const listSaved = () => operation('readonly',s=>s.getAll());
export function saveScore(selection) {
  const row={id:selection.id ?? crypto.randomUUID(),name:selection.original.name,updated:Date.now()};
  for (const key of fields) if(selection[key]) row[key]={name:selection[key].name,bytes:selection[key].source.slice()};
  return operation('readwrite',s=>s.put(row)).then(()=>row.id);
}
function matches(copy, snapshot) {
  return copy?.name===snapshot.name && copy.bytes instanceof Uint8Array &&
    copy.bytes.length===snapshot.source.length && copy.bytes.every((b,i)=>b===snapshot.source[i]);
}
export async function readiness(selection) {
  if(!supported()) return 'insecure';
  if(!selection?.id) return 'notReady';
  const row=await loadSaved(selection.id);
  if(!row || fields.some(key=>selection[key] ? !matches(row[key],selection[key]) : !!row[key])) return 'record-missing';
  return await shellComplete() ? 'ready' : 'shell-missing';
}
