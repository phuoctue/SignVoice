import {corpus,replay} from './V139-evaluate.mjs';
import {decodeTemplate,matchSign} from '../lib/sign-practice/matcher.ts';
import {motionEnergy} from '../lib/sign-practice/quality.ts';

// Deterministic perturbations of the owner's observed templates; masks are never filled in.
// A replay that barely moves is indistinguishable from a resting hand, so one-handed matching asks near-perfect fingers of it (CAMHANDB): its imperfection is small.
export function scoringCases() {
 const cases=[];
 for(const item of corpus){
  const query=decodeTemplate(item.template);
  const amplitude=motionEnergy(query)<.08?.03:.12;
  for(let t=0;t<query.frames;t++)for(let h=0;h<2;h++)for(let j=1;j<21;j++)
   query.features[t*134+h*63+j*3]+=(j%2?1:-1)*amplitude;
  cases.push({name:`${item.word}/imperfect`,kind:'similar',query,template:item.template,pass:true});
 }
 const item=corpus.find(x=>x.word==='1');
 for(const kind of ['no-hands','missing-fingers','random','frozen','low-fps']){
  const query=decodeTemplate(item.template);
  if(kind==='no-hands')query.mask.fill(0);
  if(kind==='missing-fingers')for(let t=0;t<query.frames;t++)query.mask.fill(0,t*134+66,t*134+126);
  if(kind==='random')for(let i=0;i<query.features.length;i++)if(i%134<130)query.features[i]=Math.sin(i*17.13)*2;
  if(kind==='frozen')for(let t=1;t<query.frames;t++){query.features.set(query.features.subarray(0,134),t*134);query.mask.set(query.mask.subarray(0,134),t*134);}
  if(kind==='low-fps')query.capture.fps=query.fps=1;
  cases.push({name:kind,kind:'negative',query,template:item.template,pass:false});
 }
 for(const target of corpus)for(const other of corpus)if(target!==other)
  cases.push({name:`${other.word} -> ${target.word}`,kind:'wrong-sign',query:replay(other.template,'normal').query,template:target.template,pass:false});
 return cases;
}
export function scoringVectors(){return scoringCases().map(row=>{
 const r=matchSign(row.query,row.template);
 return {...row,result:{score:r.score,distance:r.distance,reasons:r.reasons,usable:r.quality.usable,passed:r.passed(.5)}};
});}
if(process.argv[1]?.endsWith('X1-vectors.mjs'))process.stdout.write(JSON.stringify(scoringVectors(),(_k,v)=>ArrayBuffer.isView(v)?Array.from(v):v));
