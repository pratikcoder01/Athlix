const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
const { newBracket, chooseWinner, frames, jointAngle } = require('../src/lib/judge-demo.ts');
test('invalid roster sizes and duplicate production-policy registrations are rejected', () => {
  for(const count of [0,1,9,2.5,NaN]) assert.throws(()=>newBracket(count));
  const {generateSingleElimination}=require('../../server/src/utils/tournamentPolicy.ts');
  assert.throws(()=>generateSingleElimination(['000000000000000000000001','000000000000000000000001']));
});
test('five entrants resolve byes and advance to a deterministic champion without mutating previous states', () => {
  let tree = newBracket(), version=0; const original=JSON.stringify(tree);
  for(let round=0;round<tree.rounds.length;round++) for(let match=0;match<tree.rounds[round].matches.length;match++) {
    const item=tree.rounds[round].matches[match];
    if(!item.winner) tree=chooseWinner(tree,round,match,item.p1,version,version++);
  }
  assert.equal(tree.rounds.at(-1).matches[0].winner,'000000000000000000000001');
  assert.equal(JSON.stringify(newBracket()),original);
});
test('unready, invalid, replayed and stale results are rejected', () => {
  const b=newBracket(8);
  assert.throws(()=>chooseWinner(b,1,0,b.seeds[0].fighterId,0,0));
  assert.throws(()=>chooseWinner(b,0,0,'unknown',0,0));
  assert.throws(()=>chooseWinner(b,0,0,b.rounds[0].matches[0].p1,0,1));
  const next=chooseWinner(b,0,0,b.rounds[0].matches[0].p1,0,0);
  assert.throws(()=>chooseWinner(next,0,0,next.rounds[0].matches[0].p2,1,1));
});
test('synthetic timeline is finite, synchronized and reproducible geometry', () => {
  assert.equal(frames.length,21);
  for(const [i,f] of frames.entries()) { assert.equal(f.timestamp,i/10); assert.equal(f.angle,jointAngle(f.shoulder,f.elbow,f.wrist)); assert.ok(f.angle>=0&&f.angle<=180); }
  assert.equal(jointAngle([1,0],[0,0],[0,1]),90);
  assert.throws(()=>jointAngle([0,0],[0,0],[0,1]));
  assert.throws(()=>jointAngle([NaN,0],[0,0],[0,1]));
});
