import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createAuth,sha256,base64Url} from '../src/cloud-auth.js';
import {CloudApi} from '../src/cloud-api.js';
const cfg={issuer:'https://issuer.example/pool',domain:'https://login.example',clientId:'spa',origin:'https://app.example',callback:'https://app.example/auth/callback.html',logout:'https://app.example/library.html',storageOrigin:'https://library.example',scopes:['openid','email','profile','library/read','library/write']};
const memory=()=>{const m=new Map();return {setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k)??null,removeItem:k=>m.delete(k),size:()=>m.size}};
test('PKCE state and nonce are one-use; invalid state is rejected without token exchange',async()=>{
 let count=0;const st=memory();const a=createAuth(cfg,{storage:st,fetcher:async()=>{count++;throw Error('network')}});
 const url=new URL(await a.begin());
 assert.equal(url.searchParams.get('identity_provider'),'Google');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 assert.ok(url.searchParams.get('state').length>=32);assert.ok(url.searchParams.get('nonce').length>=32);
 assert.equal(st.size(),1);
 await assert.rejects(a.complete('https://app.example/auth/callback.html?code=one&state=wrong'));
 assert.equal(st.size(),0);assert.equal(count,0);assert.equal(a.token(),null);
});
test('verify signed ID nonce and access token; session stays memory-only and expiration logged out',async()=>{
 let now=1000;const st=memory();const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);jwk.kid='test';jwk.alg='RS256';
 const enc=x=>base64Url(new TextEncoder().encode(JSON.stringify(x)));
 async function jwt(claims) {const part=enc({alg:'RS256',kid:'test'})+'.'+enc(claims);return part+'.'+base64Url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(part))))}
 let nonce;
 const a=createAuth(cfg,{storage:st,now:()=>now,fetcher:async(url,options)=>{
  if(url.endsWith('/oauth2/token')){assert.equal(options.cache,'no-store');return Response.json({access_token:await jwt({iss:cfg.issuer,client_id:cfg.clientId,exp:1050,token_use:'access',scope:'library/read library/write',sub:'owner'}),id_token:await jwt({iss:cfg.issuer,aud:cfg.clientId,exp:1050,token_use:'id',nonce,sub:'owner'}),refresh_token:'never-store'})}
  assert.equal(url,cfg.issuer+'/.well-known/jwks.json');return Response.json({keys:[jwk]});
 }});
 const url=new URL(await a.begin());nonce=url.searchParams.get('nonce');
 await a.complete(cfg.callback+'?code=x&state='+url.searchParams.get('state'));
 assert.ok(a.token());assert.equal(st.size(),0);now=1051;assert.equal(a.token(),null);
});
test('private API requires an access token, no-store, exact signed origin, checks downloaded bytes',async()=>{
 let token=null, calls=[]; const source=new Uint8Array([1,2,3]);const checksum=await sha256(source);
 const api=new CloudApi(cfg,()=>token,async(url,options)=>{calls.push([url,options]);if(url==='https://library.example/download')return new Response(source);return Response.json({authorized:true})});
 await assert.rejects(api.request('/api/session'));assert.equal(calls.length,0);
 token='access';await api.request('/api/session');assert.equal(calls[0][1].cache,'no-store');assert.equal(calls[0][1].headers.Authorization,'Bearer access');
 await assert.rejects(api.download({url:'https://other.example/obj',size:3,sha256:checksum}));
 assert.deepEqual(await api.download({url:'https://library.example/download',size:3,sha256:checksum}),source);
 await assert.rejects(api.download({url:'https://library.example/download',size:3,sha256:'00'.repeat(32)}));
});
test('wrong signed ID nonce and tampered RSA signature never create an access session',async()=>{
 const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);jwk.kid='test';jwk.alg='RS256';
 const enc=x=>base64Url(new TextEncoder().encode(JSON.stringify(x)));
 async function jwt(c){const p=enc({alg:'RS256',kid:'test'})+'.'+enc(c);return p+'.'+base64Url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(p))))}
 for(const mode of ['nonce','signature']){
  let nonce;const st=memory(),a=createAuth(cfg,{storage:st,now:()=>1000,fetcher:async url=>{
   if(url.endsWith('/oauth2/token')){
    const id=await jwt({iss:cfg.issuer,aud:cfg.clientId,sub:'owner',exp:2000,token_use:'id',nonce:mode==='nonce'?'wrong':nonce});
    let ac=await jwt({iss:cfg.issuer,client_id:cfg.clientId,sub:'owner',exp:2000,token_use:'access',scope:'library/read library/write'});
    if(mode==='signature'){const p=ac.split('.');p[2]=(p[2][0]==='A'?'B':'A')+p[2].slice(1);ac=p.join('.')}
    return Response.json({id_token:id,access_token:ac});
   }
   return Response.json({keys:[jwk]});
  }});
  const url=new URL(await a.begin());nonce=url.searchParams.get('nonce');
  await assert.rejects(a.complete(cfg.callback+'?state='+url.searchParams.get('state')+'&code=x'));
  assert.equal(a.token(),null);assert.equal(st.size(),0);
 }
});
test('a malformed signed POST policy cannot send bytes',async()=>{
 let calls=0;const api=new CloudApi(cfg,()=>null,async()=>{calls++;throw Error()});
 const bytes=Uint8Array.from([1,2,3]),checksum=await sha256(bytes);
 await assert.rejects(api.upload({url:'https://library.example/staging',key:'library/owner/score/non-staging',fields:{key:'library/owner/score/non-staging',success_action_status:'201'},maxBytes:3},bytes,'safe.musicxml',checksum));
 assert.equal(calls,0);
});

test('only an explicit S3 rejection is retryable; transport and unknown outcomes are not',async()=>{
 const bytes=Uint8Array.from([1,2,3]),checksum=await sha256(bytes),key='library/owner/staging/up';
 const policy={url:'https://library.example/staging',key,maxBytes:3,fields:{key,success_action_status:'201','Content-Type':'application/xml','x-amz-checksum-algorithm':'SHA256','x-amz-checksum-sha256':Buffer.from(checksum,'hex').toString('base64')}};
 for(const status of [403,408,429,500,201,'lost']){
  const api=new CloudApi(cfg,()=>null,async()=>{if(status==='lost')throw Error('lost');return new Response(null,{status})});
  await assert.rejects(api.upload(policy,bytes,'a.musicxml',checksum),e=>status===403?e.code==='upload-definitively-rejected'&&e.status===403:e.code!=='upload-definitively-rejected');
 }
});
