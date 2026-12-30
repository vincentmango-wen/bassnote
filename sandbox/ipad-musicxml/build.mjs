import {cp, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root = new URL('./', import.meta.url);
const dist = new URL('dist/', root);
await rm(dist,{force:true,recursive:true});
await cp(new URL('src/',root),dist,{recursive:true});
const publicText=process.env.BASSNOTE_PUBLIC_CONFIG_JSON;
let config=null,connect=[];
if(publicText){
  config=JSON.parse(publicText);
  const allowed=['issuer','domain','clientId','origin','callback','logout','storageOrigin','scopes'];
  if(Object.keys(config).sort().join(',')!==allowed.sort().join(','))throw Error('invalid public configuration');
  const {configured}=await import('./src/cloud-auth.js');
  if(!configured(config))throw Error('invalid public configuration');
  connect=[new URL(config.issuer).origin,new URL(config.domain).origin,new URL(config.storageOrigin).origin];
}
await writeFile(new URL('cloud-config.js',dist),'export const cloudConfig='+JSON.stringify(config)+';\n');
let library=await readFile(new URL('library.html',dist),'utf8');
if(connect.length)library=library.replace("connect-src 'self';","connect-src 'self' "+[...new Set(connect)].join(' ')+";");
await writeFile(new URL('library.html',dist),library);
await mkdir(new URL('auth/',dist),{recursive:true});
await writeFile(new URL('auth/callback.html',dist),library);

await mkdir(new URL('assets/font/',dist),{recursive:true});
const vendor = new URL('node_modules/@coderline/alphatab/',root);
for (const name of ['alphaTab.min.js','font/Bravura.woff2','font/Bravura.woff','font/Bravura.otf','font/Bravura-OFL.txt']) {
  await cp(new URL('dist/'+name,vendor),new URL('assets/'+name,dist));
}
await cp(new URL('LICENSE',vendor),new URL('assets/alphaTab-LICENSE.txt',dist));
await cp(new URL('../../fixtures/night-road-01/answer.musicxml',root),new URL('assets/night-road-01.musicxml',dist));
const p = spawnSync('python3',['-c',`
from pathlib import Path
from bassnote.score_core import ScoreProject, NoteEdit
original = Path("fixtures/night-road-01/answer.musicxml").read_bytes()
score = ScoreProject(original, "Synthetic Night Road Study 01")
score.confirm(score.preview("four-string",0,(NoteEdit("m01-n01",40,3,7,"Synthetic octave exercise"),)))
import sys
sys.stdout.buffer.write(score.export("four-string"))
`],{cwd:fileURLToPath(new URL('../../',root))});
if (p.status !== 0) throw new Error(p.error?.message ?? p.stderr.toString());
await writeFile(new URL('assets/night-road-01-four.musicxml',dist),p.stdout);
const files = (await readdir(dist,{recursive:true,withFileTypes:true}))
  .filter(entry=>entry.isFile()).map(entry=>relative(fileURLToPath(dist),join(entry.parentPath,entry.name)).split(sep).join('/')).sort();
const hashes = {};
for(const name of files) hashes[name]=createHash('sha256').update(await readFile(new URL(name,dist))).digest('hex');
const version=createHash('sha256').update(JSON.stringify(hashes)).digest('hex').slice(0,24);
const assets=Object.fromEntries(Object.entries(hashes).filter(([name])=>name!=='sw.js' && name!=='auth/callback.html' && !name.endsWith('.txt')));
await writeFile(new URL('shell.js',dist),'export const VERSION='+JSON.stringify(version)+';\nexport const ASSETS='+JSON.stringify(assets)+';\n');
console.log('Built static MusicXML reader and private-library shell (no resource provisioning).');
