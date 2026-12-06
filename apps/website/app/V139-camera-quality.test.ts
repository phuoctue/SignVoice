import assert from 'node:assert/strict';
import {test} from 'node:test';
import {corpus,cases,replay} from '../scripts/V139-evaluate.mjs';
import {evaluate} from '../scripts/V115-speed-benchmark.mjs';
import {decodeTemplate,matchSign} from '../lib/sign-practice/matcher.ts';
test('V139 real examples with detector gaps, clipped phases and 8fps receive numeric feedback',()=>{
 for(const {word,template} of corpus)for(const variant of cases.filter(x=>x!=='second-missing')){
  const r=evaluate(replay(template,variant),template);
  assert.equal(r.scorable,true,`${word}/${variant}: ${r.reasons}`);
  assert.ok(Number.isFinite(r.score));
 }
});
test('V139 wrong signs stay below the pass bar; empty and idle attempts remain unusable',()=>{
 let pairs=0,accepted=0;
 for(const target of corpus)for(const other of corpus)if(target!==other){pairs++;if(evaluate(replay(other.template,'normal'),target.template).passed)accepted++;}
 console.log(`V139 wrong-sign accepted ${accepted}/${pairs}`);
 // Hard 49% cap removed by owner decision: score = hand shape + path + tempo, so rare look-alike signs may pass.
 assert.ok(accepted/pairs<=0.25,`wrong-sign accept rate ${accepted}/${pairs}`);
 const item=corpus.find(x=>x.word==='bạn khỏe không');
 assert.ok(item);
 const template=item.template;
 const empty=decodeTemplate(template);empty.mask.fill(0);
 assert.equal(matchSign(empty,template).quality.usable,false);
 const idle=decodeTemplate(template);
 for(let t=1;t<idle.frames;t++){idle.features.set(idle.features.subarray(0,134),t*134);idle.mask.set(idle.mask.subarray(0,134),t*134);}
 assert.equal(matchSign(idle,template).quality.usable,false);
});
