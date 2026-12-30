import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,cp,readFile,writeFile, rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const digest=b=>createHash('sha256').update(b).digest('hex');
const pack=(dist,out)=>spawnSync('python3',['tools/package-release.py',dist,out],{encoding:'utf8'});
test('fixed release ZIP and per-file manifest agree, and identical builds pack identically',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'bassnote-pack-')); t.after(()=>rm(dir,{recursive:true,force:true}));
  const d=join(dir,'dist'); await cp('dist',d,{recursive:true});
  const a=join(dir,'a'),b=join(dir,'b');
  const r=pack(d,a); assert.equal(r.status,0,r.stderr);
  assert.equal(pack(d,b).status,0);
  const m=JSON.parse(await readFile(join(a,'manifest.json'),'utf8'));
  assert.equal(m.files.length,25);
  const p2=['auth/callback.html','cloud-api.js','cloud-auth.js','cloud-config.js','cloud-library.js','cloud-store.js','library.css','library.html'];
  for(const path of p2)assert.ok(m.files.some(x=>x.path===path));
  const shell=(await readFile(join(d,'shell.js'),'utf8'));
  assert.ok(!shell.includes('auth/callback.html'),'auth callback must not be precached');
  assert.equal(await readFile(join(d,'cloud-config.js'),'utf8'),'export const cloudConfig=null;\n');
  assert.deepEqual(m.files.map(x=>x.path),m.files.map(x=>x.path).sort());
  for(const x of m.files){const bytes=await readFile(join(d,x.path));assert.equal(x.sha256,digest(bytes));assert.equal(x.bytes,bytes.length);assert.ok(x.mime);}
  const zip=await readFile(join(a,'bassnote-dist.zip'));
  assert.equal(m.zipSha256,digest(zip));
  assert.deepEqual(zip,await readFile(join(b,'bassnote-dist.zip')));
  assert.deepEqual(await readFile(join(a,'manifest.json')),await readFile(join(b,'manifest.json')));
  assert.notEqual(pack(d,a).status,0,'immutable output cannot be replaced');
});
test('release pack rejects missing, extra, symlink and changed shell asset paths',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'bassnote-reject-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const d=join(dir,'dist');
  for(const [i,mutate] of [
    d=>rm(join(d,'style.css')),
    d=>writeFile(join(d,'private.txt'),'not allowed'),
    async d=>{await rm(join(d,'style.css'));await symlink(join(d,'app.js'),join(d,'style.css'));},
    d=>writeFile(join(d,'style.css'),'tampered'),
    d=>writeFile(join(d,'cloud-config.js'),'export const cloudConfig={secret:"invalid"};')
  ].entries()){
    await rm(d,{recursive:true,force:true});await cp('dist',d,{recursive:true});await mutate(d);
    const out=join(dir,'invalid-'+i);const r=pack(d,out);assert.notEqual(r.status,0);await assert.rejects(readFile(join(out,'bassnote-dist.zip')));
  }
});
