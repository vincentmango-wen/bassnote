import {sha256} from './cloud-auth.js';
const MAX=4*1024*1024;
export class ApiError extends Error{constructor(status,code,detail={}){super(code);this.status=status;this.code=code;this.detail=detail}}
const invalid=(code='invalid-response')=>new ApiError(0,code);
export class CloudApi{
 constructor(config,token,fetcher=(...args)=>globalThis.fetch(...args)){this.config=config;this.token=token;this.fetch=fetcher}
 async request(path,method='GET',body){
  const token=this.token();if(!token)throw new ApiError(401,'authentication-required');
  if(!/^\/api\/[a-zA-Z0-9_/?=&.%-]+$/.test(path)||path.includes('..')||!['GET','POST','DELETE'].includes(method))throw invalid();
  const opts={method,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+token},...(body!==undefined?{body:JSON.stringify(body)}:{})};
  if(body!==undefined)opts.headers['Content-Type']='application/json';
  const r=await this.fetch(new URL(path,this.config.origin).href,opts);let data;
  try{data=await r.json()}catch{throw invalid()}
  if(!r.ok)throw new ApiError(r.status,typeof data.error==='string'?data.error:'unavailable',data);
  return data;
 }
 signed(url){let u;try{u=new URL(url)}catch{throw invalid('invalid-signed-url')}if(u.origin!==this.config.storageOrigin||u.protocol!=='https:'||u.username||u.password||u.hash)throw invalid('invalid-signed-url');return u.href}
 async upload(policy,bytes,filename,expectedHash){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX||await sha256(bytes)!==expectedHash||!policy?.fields||typeof policy.fields!=='object')throw invalid('invalid-upload');
  const u=this.signed(policy.url),form=new FormData();
  const hex=expectedHash.match(/../g).map(h=>parseInt(h,16));const checksum=btoa(String.fromCharCode(...hex));
  if(policy.fields.key!==policy.key||!policy.key?.includes('/staging/')||policy.fields.success_action_status!=='201'||policy.maxBytes!==bytes.length||policy.fields['x-amz-checksum-sha256']!==checksum||policy.fields['x-amz-checksum-algorithm']!=='SHA256'||policy.fields['Content-Type']!=='application/xml')throw invalid('invalid-policy');
  const allowed=new Set(['key','policy','x-amz-algorithm','x-amz-credential','x-amz-date','x-amz-signature','x-amz-security-token','Content-Type','x-amz-checksum-algorithm','x-amz-checksum-sha256','success_action_status']);
  for(const [k,v] of Object.entries(policy.fields)){if(!allowed.has(k)||typeof v!=='string')throw invalid('invalid-policy');form.append(k,v)}
  form.append('file',new Blob([bytes],{type:'application/xml'}),filename);
  const r=await this.fetch(u,{method:'POST',body:form,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  // Only an explicit, unambiguous rejection from the exact signed origin
  // permits another manual POST. Timeouts, 429, 5xx or a lost version header
  // never prove that bytes were not accepted.
  if(!r.ok){
   if([400,401,403,404,405,411,413,415,422].includes(r.status))throw new ApiError(r.status,'upload-definitively-rejected');
   throw invalid('upload-rejected');
  }
  const v=r.headers.get('x-amz-version-id');
  if(!v||v==='null')throw invalid('unconfirmed-stage-version');return v;
 }
 async download(manifest){
  if(!Number.isInteger(manifest.size)||manifest.size<1||manifest.size>MAX||!/^[a-f0-9]{64}$/.test(manifest.sha256))throw invalid();
  const r=await this.fetch(this.signed(manifest.url),{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!r.ok)throw invalid('download-failed');
  const reader=r.body?.getReader();let bytes;
  if(reader){bytes=new Uint8Array(manifest.size);let off=0;try{for(;;){const {done,value}=await reader.read();if(done)break;if(off+value.byteLength>bytes.length)throw invalid('invalid-size');bytes.set(value,off);off+=value.length}if(off!==bytes.length)throw invalid('invalid-size')}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}}
  else bytes=new Uint8Array(await r.arrayBuffer());
  if(bytes.length!==manifest.size||await sha256(bytes)!==manifest.sha256)throw invalid('checksum-mismatch');
  return bytes;
 }
}
