import assert from 'node:assert/strict';
import {test} from 'node:test';
import {evaluateTransforms,landmarks,transform,transforms} from '../scripts/V141-transforms.mjs';
import {corpus} from '../scripts/V139-evaluate.mjs';
import {matchSign} from '../lib/sign-practice/matcher.ts';
import {normalizeClip} from '../lib/sign-practice/normalize.ts';
import {componentAdvice} from '../lib/sign-practice/coach.ts';
import {computeQualityScalar} from '../lib/camera-practice-api.ts';
test('V141 all 11 real template sequences survive framing transforms; wrong signs rejected',()=>{
 const rows=evaluateTransforms();for(const r of rows){assert.equal(r.passed,r.total,JSON.stringify(r));assert.ok(r.minScore>=70,JSON.stringify(r));assert.equal(r.wrongAccepted,0,JSON.stringify(r));}
});
test('V141 pose-less standalone normalizer and explicit mirrored handedness adaptation',()=>{
 for(const {template} of corpus){
  for(const spec of transforms.filter(s=>s[0]==='hands only'||s[0]==='seated close hands')){
   const q=normalizeClip({frames:transform(landmarks(template),spec),aspect:1,fps:24,mirrored:false,dominantHand:'right'},{frames:template.frames});
   const r=matchSign(q,template);assert.ok(r.passed(.7),`${spec[0]} ${r.score}: ${r.reasons}`);assert.ok(computeQualityScalar(r.quality)>=.7);
  }
  const frames=landmarks(template);for(const f of frames){f.hands.reverse();for(const p of [...f.pose,...f.hands.flatMap(h=>h??[])])p[0]=1-p[0];}
  const clip={frames,aspect:1,fps:24,mirrored:false,dominantHand:'left' as const};
  assert.throws(()=>normalizeClip(clip,{frames:template.frames,targetDominantHand:'right',adaptDominantHand:true}));
  const q=normalizeClip(clip,{frames:template.frames,targetDominantHand:'right',adaptDominantHand:true,allowMirror:true});
  assert.ok(matchSign(q,{...template,allowMirror:true}).passed(.7));
  assert.equal(matchSign(q,{...template,allowMirror:false}).passed(.7),false);
 }
});
export const adviceInputs=[{handShape:.2},{handShape:.7},{pathShape:.2},{pathShape:.7},{tempo:.2,speedRatio:1/1.4},{tempo:.2,speedRatio:2},{start:.2},{end:.2},{missingHand:'left' as const},{heightOffset:.5},{sizeOffset:.5},{visibility:.4},{lighting:.2}];
test('V141 component and severity specific advice, deterministic rotation and measured numbers only',()=>{
 const lines=adviceInputs.map(components=>componentAdvice({components})[0]);assert.equal(new Set(lines).size,adviceInputs.length);
 for(const components of adviceInputs){const a=componentAdvice({components,adviceVariant:0}),b=componentAdvice({components,adviceVariant:1});assert.notEqual(a[0],b[0]);assert.deepEqual(a,componentAdvice({components,adviceVariant:0}));}
 assert.match(lines[4],/40 phần trăm/);assert.match(lines[5],/50 phần trăm/);
 assert.doesNotMatch(componentAdvice({components:{handShape:.2}}).join(' '),/\d/);
 assert.match(componentAdvice({components:{handShape:.6},previousComponents:{handShape:.4}}).join(' '),/Tốt hơn lần trước.*20 điểm/);
 assert.doesNotMatch(componentAdvice({components:{handShape:.2},previousComponents:{pathShape:.1}}).join(' '),/Tốt hơn/);
});
