import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cases, makeRequest, runSuite, extractOutput } from '../scripts/openai-smoke.mjs';

const truth = JSON.parse(readFileSync('fixtures/night-road-01/answer.events.json','utf8'));
const good = [
 {decision:'edit',edits:[{id:'m12-n01',operation:'fret',fret:4,to:null}]},
 {decision:'edit',edits:[{id:'m12-n04',operation:'slide',fret:5,to:'m12-n05'}]},
 {decision:'edit',edits:[{id:'m12-n01',operation:'palm',fret:null,to:null},{id:'m12-n02',operation:'palm',fret:null,to:null}]},
 {decision:'edit',edits:[{id:'m12-n02',operation:'dead',fret:null,to:null}]},
 {decision:'clarify',edits:[]},
];
const response = patch => ({status:'completed',usage:{input_tokens:500,output_tokens:120},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(patch)}]}]});

test('dry-run is deterministic and cannot call the supplied transport', async () => {
 const result=await runSuite(truth,null);
 assert.equal(result.mode,'dry-run');
 assert.equal(result.passed,5);
 assert.equal(result.calls,0);
});

test('all prompts are fixed text with no files/tools and explicit output and storage limits', () => {
 for(const fixture of cases){const request=makeRequest(truth,fixture);
  assert.equal(request.model,'gpt-6-luna');assert.equal(request.max_output_tokens,600);
  assert.equal(request.store,false);assert.equal(request.tools,undefined);
  assert.equal(request.text.format.strict,true);
  assert.match(JSON.stringify(request.input), /m12-n03/);
 }
});

test('safe proposals pass preview, cancellation, application and undo in exactly five requests',async()=>{
 let i=0;
 const result=await runSuite(truth,async () => response(good[i++]));
 assert.equal(i,5);assert.equal(result.calls,5);assert.equal(result.passed,5);
 assert.equal(result.usage.inputTokens,2500);
});

test('out-of-scope response, extra edit, refusal, transport error and exceeded cap all stop without retry', async()=>{
 const bad=[
  ()=>response({decision:'edit',edits:[{id:'m13-n01',operation:'fret',fret:4,to:null}]}),
  ()=>response({decision:'edit',edits:[...good[0].edits,{id:'m12-n02',operation:'dead',fret:null,to:null}]}),
  ()=>({status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]}),
  ()=>{throw new Error('Do not quote this raw provider failure')},
  ()=>({...response(good[0]),usage:{input_tokens:2501,output_tokens:120}}),
 ];
 for(const result of bad){let count=0;await assert.rejects(runSuite(truth,async()=>{count++;return result() }));assert.equal(count,1);}
});

test('structured output is extracted from provider messages, not arbitrary payload fields',()=>{
 assert.deepEqual(extractOutput(response(good[0])),good[0]);
 assert.throws(()=>extractOutput({status:'incomplete',output_text:JSON.stringify(good[0])}));
 assert.throws(()=>extractOutput({...response(good[0]),output:[...response(good[0]).output,...response(good[0]).output]}));
});
