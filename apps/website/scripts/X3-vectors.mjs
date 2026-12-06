import {corpus} from './V139-evaluate.mjs';
import {decodeTemplate,matchSign} from '../lib/sign-practice/matcher.ts';
import {componentAdvice} from '../lib/sign-practice/coach.ts';

// Controlled feature replay, not the owner's unavailable camera landmarks.
export function framingAttempt(fraction=0, offset=.3, tempo=.7) {
 const {template}=corpus.find(x=>x.word==='bạn khỏe không');
 const query=decodeTemplate(template), seen=[0,0];
 const ratio=Math.exp(Math.log(tempo)/.35);
 query.capture.durationMs*=ratio;
 query.timestampsMs=query.timestampsMs.map(t=>t*ratio);
 query.capture.fps=query.fps=12;
 query.capture.sourceFrames=Math.ceil(query.capture.durationMs*.012);
 query.capture.maxHandGapMs=[query.capture.durationMs*(1-fraction),query.capture.durationMs/31];
 // Interleaved retained observations bound each actual left-hand gap.
 if(fraction>0)query.capture.maxHandGapMs[0]=Math.ceil(4*(1-fraction))*query.capture.durationMs/31;
 for(let t=0;t<query.frames;t++)for(let h=0;h<2;h++){
  const occurrence=query.mask[t*134+h*63+27]?seen[h]++:-1;
  if(occurrence>=0 && (h===0?occurrence%4>=fraction*4:occurrence===1)){
   query.mask.fill(0,t*134+h*63,t*134+(h+1)*63);
   query.mask.fill(0,t*134+126+h*2,t*134+128+h*2);
  }
  for(let j=1;j<21;j++)query.features[t*134+h*63+j*3]+=(j%2?1:-1)*offset;
 }
 return {query,template};
}
export function x3Vectors(){return [0,.25,.5,.75,1].map(fraction=>{
 const row={name:`left-visible-${fraction}`,pass:fraction>=.5,...framingAttempt(fraction)};
 const r=matchSign(row.query,row.template);
 return {...row,result:{score:r.score,distance:r.distance,reasons:r.reasons,usable:r.quality.usable,passed:r.passed(.5),components:r.components,advice:componentAdvice({components:r.components})}};
});}
if(process.argv[1]?.endsWith('X3-vectors.mjs'))process.stdout.write(JSON.stringify({vectors:x3Vectors()},(_k,v)=>ArrayBuffer.isView(v)?Array.from(v):v));
