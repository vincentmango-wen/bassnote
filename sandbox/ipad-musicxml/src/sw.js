import {ASSETS,VERSION} from './shell.js';
const scope=new URL(self.registration.scope);
const PREFIX='bassnote-ipad-shell-'+encodeURIComponent(scope.pathname)+':';
const CACHE=PREFIX+VERSION;
const urls=new Map(Object.entries(ASSETS).map(([file,hash])=>[new URL(file,scope).href,hash]));
const shell=new URL('shell.js',scope).href;
const index=new URL('index.html',scope).href;
const hex = bytes => Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try {
    for(const [url,digest] of urls) {
      const response=await fetch(url,{cache:'no-store',redirect:'error'});
      if(!response.ok || hex(await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer()))!==digest) {
        throw new Error('Missing or changed shell asset');
      }
      await cache.put(url,response);
    }
    await cache.add(new Request(shell,{cache:'reload',redirect:'error'}));
  } catch(error) { await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(PREFIX)&&key!==CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return;
  const url=event.request.url===scope.href ? index : event.request.url;
  if(!urls.has(url) && url!==shell) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    return await cache.match(url) ?? fetch(event.request);
  })());
});

// No activation command or personal data: answer only the current shell ID.
self.addEventListener('message',event=>{
  if(event.data?.type==='bassnote-shell-version'&&event.ports[0]) {
    event.ports[0].postMessage({version:VERSION});
  }
});
