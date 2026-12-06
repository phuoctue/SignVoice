import {scoringCases} from './X1-vectors.mjs';
import {corpus} from './V139-evaluate.mjs';
import {decodeTemplate,matchSign,componentScore} from '../lib/sign-practice/matcher.ts';

// Reported summaries are not raw camera recordings. Distances here are inferred,
// illustrating the old exponential mapping, not recovered production telemetry.
export const ownerProfiles = [
 {name:'owner-1',handShape:.27,pathShape:.41,tempo:.72,visibility:.53,reported:10},
 {name:'owner-2',handShape:.29,pathShape:.43,tempo:.70,visibility:.53,reported:11},
 {name:'owner-3',handShape:.32,pathShape:.44,tempo:.83,visibility:.55,reported:13},
 {name:'owner-4',handShape:.29,pathShape:.42,tempo:.83,visibility:.53,reported:15},
].map(p=>{
 const coverage=.94; // only reported for attempt 4; illustrative for the others
 const distance=(.18-.24*Math.log(p.reported/100/(.95+.05*coverage)))/4;
 const calibrated=distance+3*Math.max(0,distance-.06);
 return {...p,inferredDistance:distance,legacyScore:Math.exp(-calibrated/.24)*(.95+.05*coverage),score:Math.min(.69,componentScore(p))};
});

export function partialImitation(offset=.35,bothHands=false) {
 const {template}=corpus.find(x=>x.word==='bạn khỏe không');
 const query=decodeTemplate(template),seen=[0,0];
 for(let t=0;t<query.frames;t++)for(let h=0;h<2;h++){
  const occurrence=query.mask[t*134+h*63+27] ? seen[h]++ : -1;
  if(occurrence>=0 && (bothHands || h===0 ? occurrence%4>=2 : occurrence===1)){
   query.mask.fill(0,t*134+h*63,t*134+(h+1)*63);
   query.mask.fill(0,t*134+126+h*2,t*134+128+h*2);
  }
  for(let j=1;j<21;j++)query.features[t*134+h*63+j*3]+=(j%2?1:-1)*offset;
 }
 return {query,template};
}
export function x2Cases() {
 return [...scoringCases(),...[false,true].flatMap(both=>[.25,.3,.35,.4].map(offset=>({name:`partial-imitation/${both?'both':'one'}/${offset}`,kind:'similar',...partialImitation(offset,both),pass:true})))];
}
export function x2Vectors(){return x2Cases().map(row=>{
 const r=matchSign(row.query,row.template);
 return {...row,result:{score:r.score,distance:r.distance,reasons:r.reasons,usable:r.quality.usable,passed:r.passed(.5)}};
});}
if(process.argv[1]?.endsWith('X2-vectors.mjs'))process.stdout.write(JSON.stringify({profiles:ownerProfiles,vectors:x2Vectors()},(_k,v)=>ArrayBuffer.isView(v)?Array.from(v):v));
