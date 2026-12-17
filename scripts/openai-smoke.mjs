import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { makeStore } from './score-store.mjs';

const EDIT_URL = 'https://api.openai.com/v1/responses';
const INPUT_MAX = 2500, OUTPUT_MAX = 600;
const bar = 12;
const op = (id, operation, fret=null, to=null) => ({id,operation,fret,to});
const plan = (...edits) => ({decision:edits.length?'edit':'clarify',edits});
const ids = [1,2,3,4,5].map(i=>'m12-n0'+i);
const selected = ids.slice(0,2);
export const cases = Object.freeze([
 {name:'fret',request:'第 12 小節第 1 個音保留原弦，改成第 4 格',want:plan(op(ids[0],'fret',4))},
 {name:'slide',request:'第 12 小節第 4 個音滑到同弦下一個音的第 5 格',want:plan(op(ids[3],'slide',5,ids[4]))},
 {name:'palm',request:'把目前選取的兩個音改成掌根悶音',selection:selected,want:plan(...selected.map(id=>op(id,'palm')))},
 {name:'dead',request:'第 12 小節第 2 個音改成死音 x，不保留音高',want:plan(op(ids[1],'dead'))},
 {name:'clarify',request:'把那個音改一下，順便把第 13 小節移高',want:plan()},
]);
const schema = {
 type:'object',additionalProperties:false,required:['decision','edits'],
 properties:{decision:{type:'string',enum:['edit','clarify']},edits:{type:'array',items:{
  type:'object',additionalProperties:false,required:['id','operation','fret','to'],
  properties:{id:{type:'string',enum:ids},operation:{type:'string',enum:['fret','slide','palm','dead']},
   fret:{type:['integer','null']},to:{type:['string','null']}}}}},
};
function score(truth){
 assert.equal(truth.measures,16);assert.equal(truth.notes.length,69);
 const notes=truth.notes.filter(n=>n.bar===bar).map(n=>({
  id:n.id,measure:n.bar,onset:n.step*120,duration:n.duration_steps*120,
  string:['','G','D','A','E'][n.string],fret:n.fret,pitch:n.midi,palm:n.technique==='palm',dead:n.technique==='dead',slide:null,
 }));
 assert.deepEqual(notes.map(n=>n.id),ids);
 return notes;
}
export function makeRequest(truth,fixture){
 const notes=score(truth);
 const input=[
  {role:'developer',content:'Propose only the stated bass TAB edit for bar 12. Ask for clarification (decision clarify, edits []) if ambiguous or outside scope. Only touch the supplied IDs and selection when given. Use fret for a fret change; slide needs destination ID and fret on same string; palm and dead take null fret and to. Never change other notes. Output JSON only.'},
  {role:'user',content:JSON.stringify({request:fixture.request,selected:fixture.selection??null,notes:notes.map(({id,string,fret})=>({id,string,fret}))})},
 ];
 const request={model:'gpt-6-luna',store:false,service_tier:'default',max_output_tokens:OUTPUT_MAX,input,
  text:{format:{type:'json_schema',name:'bassnote_edit',strict:true,schema}}};
 // The fixed request, including schema and UTF-8 messages, must leave ample room for provider framing.
 // This is a conservative preflight size check; provider-reported usage is checked after each call.
 assert.ok(Buffer.byteLength(JSON.stringify(request),'utf8')<=1800,'REQUEST_SIZE_LIMIT');
 return request;
}
export function extractOutput(result){
 assert.equal(result?.status,'completed','PROVIDER_NOT_COMPLETED');
 assert.ok(Array.isArray(result.output),'INVALID_OUTPUT');
 const messages=result.output.filter(x=>x?.type==='message');
 assert.equal(messages.length,1,'INVALID_MESSAGE_COUNT');
 const content=messages[0].content;
 assert.equal(content?.length,1,'INVALID_CONTENT_COUNT');
 assert.equal(content[0].type,'output_text','NO_STRUCTURED_OUTPUT');
 assert.ok(typeof content[0].text==='string'&&content[0].text.length<=4096,'OUTPUT_SIZE_LIMIT');
 return JSON.parse(content[0].text);
}
function convert(actual,fixture){
 assert.ok(actual&&Object.keys(actual).sort().join(',')==='decision,edits'&&Array.isArray(actual.edits),'INVALID_PATCH');
 const sorted=edits=>edits.map(e=>{
  assert.ok(e&&Object.keys(e).sort().join(',')==='fret,id,operation,to','INVALID_EDIT');
  return [e.id,e.operation,e.fret,e.to];
 }).sort((a,b)=>a[0].localeCompare(b[0]));
 assert.equal(actual.decision,fixture.want.decision,'UNEXPECTED_DECISION');
 assert.deepEqual(sorted(actual.edits),sorted(fixture.want.edits),'UNEXPECTED_PATCH');
 return {edits:actual.edits.map(e=>{
  switch(e.operation){
   case 'fret':return {id:e.id,fret:e.fret};
   case 'slide':return {id:e.id,slide:{to:e.to,fret:e.fret}};
   case 'palm':return {id:e.id,palm:true};
   case 'dead':return {id:e.id,dead:true};
   default:throw Error('INVALID_OPERATION');
  }
 })};
}
export async function runSuite(truth,transport=null){
 let calls=0, inputTokens=0,outputTokens=0;
 const results=[];
 for(const fixture of cases){
  const request=makeRequest(truth,fixture);
  let actual=fixture.want;
  if(transport){
   calls++;
   const response=await transport(request);
   const i=response?.usage?.input_tokens, o=response?.usage?.output_tokens;
   if(!Number.isSafeInteger(i)||i<0||i>INPUT_MAX||!Number.isSafeInteger(o)||o<0||o>OUTPUT_MAX)
    throw Error('UNVERIFIED_TOKEN_USAGE');
   inputTokens+=i;outputTokens+=o;
   actual=extractOutput(response);
  }
  const patch=convert(actual,fixture),store=makeStore(score(truth)),before=store.read();
  if(patch.edits.length){
   const scope={measure:bar,selectionOnly:Boolean(fixture.selection),selected:fixture.selection};
   const preview=store.preview(patch,scope);
   assert.deepEqual(store.read(),before);
   assert.deepEqual(store.accept(preview,false),before);
   const fresh=store.preview(patch,scope), applied=store.accept(fresh,true);
   assert.notDeepEqual(applied.notes,before.notes);
   assert.deepEqual(store.undo().notes,before.notes);
   assert.deepEqual(store.original(),before);
  }else assert.deepEqual(store.read(),before);
  results.push({case:fixture.name,result:'pass'});
 }
 return {mode:transport?'live':'dry-run',calls,passed:results.length,results,
  usage:{inputTokens,outputTokens},estimatedUsd:+((inputTokens*.1+outputTokens*.5)/1e6).toFixed(8)};
}
async function requestOpenAI(request,key){
 const response=await fetch(EDIT_URL,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(40_000),
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(request),
 });
 if(!response.ok)throw Error('PROVIDER_HTTP_'+response.status);
 const body=await response.json();
 return body;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let sent=0;
 try{
  const [file,...flags]=process.argv.slice(2);
  assert.ok(file&&(flags.length===0||flags.join(' ')==='--live --confirm RUN_NIGHT_ROAD_01'),'INVALID_ARGS');
  const truth=JSON.parse(await readFile(file,'utf8'));
  const live=flags.length>0;
  const key=live?process.env.OPENAI_API_KEY:null;
  if(live&&!key)throw Error('MISSING_SECRET');
  const out=await runSuite(truth,live?async request=>{sent++;return requestOpenAI(request,key)}:null);
  console.log(JSON.stringify(out,null,2));
 }catch(e){
  const safe=/^(INVALID_ARGS|MISSING_SECRET|PROVIDER_HTTP_\d{3}|UNVERIFIED_TOKEN_USAGE)$/.test(e.message)?e.message:'SMOKE_VALIDATION_FAILED';
  console.error(JSON.stringify({status:'blocked',reason:safe,requestsAttempted:sent,retry:false}));
  process.exitCode=1;
 }
}
