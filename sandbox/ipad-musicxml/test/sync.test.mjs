import assert from 'node:assert/strict';
import {test} from 'node:test';
import {MemorySync} from '../src/sync.js';

test('a lost receipt can be retried exactly once without a second write',()=>{
  const remote=new MemorySync('synthetic baseline');
  const input={id:'one',expected:0,payload:'synthetic revision'};
  assert.deepEqual(remote.apply(input),{status:'accepted',revision:1});
  assert.deepEqual(remote.apply(input),{status:'replayed',revision:1});
  assert.deepEqual(remote.read(),{revision:1,payload:'synthetic revision'});
});
test('stale revisions and mismatched retry IDs do not overwrite either payload',()=>{
  const remote=new MemorySync('synthetic baseline');
  const input=Object.freeze({id:'mine',expected:0,payload:'my synthetic score'});
  remote.apply({id:'peer',expected:0,payload:'peer synthetic score'});
  assert.deepEqual(remote.apply(input),{status:'conflict',revision:1});
  assert.deepEqual(remote.apply({id:'peer',expected:0,payload:'different'}),{status:'id-mismatch',revision:1});
  assert.deepEqual(remote.read(),{revision:1,payload:'peer synthetic score'});
  assert.equal(input.payload,'my synthetic score');
});
