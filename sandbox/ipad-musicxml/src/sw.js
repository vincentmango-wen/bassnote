import {ASSETS,VERSION} from './shell.js';
const scope=new URL(self.registration.scope);
const PREFIX='bassnote-ipad-shell-'+encodeURIComponent(scope.pathname)+':';
const CACHE=PREFIX+VERSION;
const urls=new Map(Object.entries(ASSETS).map(([file,hash])=>[new URL(file,scope).href,hash]));
const shell=new URL('shell.js',scope).href;
const index=new URL('index.html',scope).href;
const privatePath=url=>{const u=new URL(url);const relative=u.pathname.slice(scope.pathname.length);return u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname)||relative.startsWith('api/')||relative.startsWith('auth/');};
const hex = bytes => Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try {
    const entries=[...urls];
    if(entries.some(([url])=>privatePath(url)))throw new Error('Private routes cannot enter the offline shell');
    // Bounded parallel verification of the larger P2 shell. Wait for every
    // operation in the batch before deleting a failed candidate cache.
    for(let i=0;i<entries.length;i+=4){
      const results=await Promise.allSettled(entries.slice(i,i+4).map(async([url,digest])=>{
        const response=await fetch(url,{cache:'no-store',redirect:'error',credentials:'omit'});
        if(!response.ok || hex(await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer()))!==digest)throw new Error('Missing or changed shell asset');
        await cache.put(url,response);
      }));
      if(results.some(x=>x.status==='rejected'))throw new Error('Incomplete shell batch');
    }
    await cache.add(new Request(shell,{cache:'reload',redirect:'error',credentials:'omit'}));
  } catch(error) { await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(PREFIX)&&key!==CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||event.request.headers.has('Authorization')||privatePath(event.request.url)) return;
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
