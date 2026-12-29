const TRANSACTION='bassnote-p2-oauth';
const encoder=new TextEncoder();
export const base64Url=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const encode=s=>encoder.encode(s);
export const sha256=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
const random=()=>base64Url(crypto.getRandomValues(new Uint8Array(32)));
const jsonPart=s=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(s)));
const error=()=>new Error('authentication-failed');
function safeHttps(s){const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw error();return u}
export const configured=c=>{try{if(!c||!c.clientId||!Array.isArray(c.scopes))return false;const o=safeHttps(c.origin),d=safeHttps(c.domain),i=safeHttps(c.issuer),cb=safeHttps(c.callback),logout=safeHttps(c.logout),s=safeHttps(c.storageOrigin);return o.href===o.origin+'/'&&d.href===d.origin+'/'&&s.href===s.origin+'/'&&cb.origin===o.origin&&cb.pathname==='/auth/callback.html'&&logout.origin===o.origin&&logout.pathname==='/library.html'&&i.pathname!=='/'&&!i.pathname.endsWith('/')&&c.scopes.includes('openid')&&c.scopes.includes('library/read')&&c.scopes.includes('library/write')}catch{return false}};
export function createAuth(config,{storage=globalThis.sessionStorage,fetcher=globalThis.fetch,now=()=>Math.floor(Date.now()/1000)}={}){
 let access=null,expires=0,generation=0;
 const valid=()=>{if(!configured(config))throw error()};
 function logout(){access=null;expires=0;generation++;try{storage.removeItem(TRANSACTION)}catch{}}
 function token(){if(expires<=now()){access=null;expires=0}return access}
 async function begin(){
  valid();logout();
  const verifier=random(),state=random(),nonce=random();
  const challenge=base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256',encode(verifier))));
  storage.setItem(TRANSACTION,JSON.stringify({verifier,state,nonce,created:now()}));
  const u=new URL('/oauth2/authorize',config.domain);u.search=new URLSearchParams({client_id:config.clientId,response_type:'code',redirect_uri:config.callback,scope:config.scopes.join(' '),code_challenge:challenge,code_challenge_method:'S256',state,nonce,identity_provider:'Google',lang:'zh-TW'});return u.href;
 }
 async function verify(jwt,jwks,kind,txn){
  if(typeof jwt!=='string'||jwt.length>16384)throw error();
  const parts=jwt.split('.');if(parts.length!==3)throw error();
  const h=jsonPart(parts[0]),claims=jsonPart(parts[1]);if(h.alg!=='RS256'||typeof h.kid!=='string')throw error();
  const jwk=jwks.keys?.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));if(!jwk)throw error();
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]),encode(parts[0]+'.'+parts[1])))throw error();
  if(claims.iss!==config.issuer||claims.token_use!==kind||typeof claims.sub!=='string'||!Number.isFinite(claims.exp)||claims.exp<=now()||(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now())))throw error();
  if(kind==='id'&&(claims.aud!==config.clientId||claims.nonce!==txn.nonce))throw error();
  if(kind==='access'&&(claims.client_id!==config.clientId||!['library/read','library/write'].every(s=>String(claims.scope??'').split(' ').includes(s))))throw error();
  return claims;
 }
 async function complete(callback){
  valid();let txn;const mine=++generation;access=null;expires=0;
  try{txn=JSON.parse(storage.getItem(TRANSACTION)??'null')}finally{storage.removeItem(TRANSACTION)}
  const url=new URL(callback),expected=new URL(config.callback);
  if(!txn||now()-txn.created>600||now()<txn.created||url.origin!==expected.origin||url.pathname!==expected.pathname||url.hash||url.searchParams.has('error')||url.searchParams.getAll('code').length!==1||url.searchParams.getAll('state').length!==1||url.searchParams.get('state')!==txn.state||!url.searchParams.get('code'))throw error();
  const r=await fetcher(new URL('/oauth2/token',config.domain).href,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:config.clientId,code:url.searchParams.get('code'),redirect_uri:config.callback,code_verifier:txn.verifier}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!r.ok)throw error();let data=await r.json();
  const keys=await fetcher(config.issuer+'/.well-known/jwks.json',{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!keys.ok)throw error();const jwks=await keys.json();
  const id=await verify(data.id_token,jwks,'id',txn),ac=await verify(data.access_token,jwks,'access',txn);
  if(id.sub!==ac.sub||generation!==mine)throw error();access=data.access_token;expires=Math.min(id.exp,ac.exp);data=null;
  return true;
 }
 function logoutUrl(){logout();if(!configured(config))return null;const u=new URL('/logout',config.domain);u.search=new URLSearchParams({client_id:config.clientId,logout_uri:config.logout});return u.href}
 return {begin,complete,token,logout,logoutUrl};
}
