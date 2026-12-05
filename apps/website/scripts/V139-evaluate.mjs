import {readFileSync,writeFileSync} from 'node:fs';
import {adaptD1Template} from '../lib/sign-practice/matcher.ts';
import {attempt,evaluate} from './V115-speed-benchmark.mjs';
const fixtures=JSON.parse(readFileSync(new URL('../lib/sign-practice/__fixtures__/V104-occlusion-templates.json',import.meta.url)));
const ban=JSON.parse(readFileSync(new URL('../lib/sign-practice/__fixtures__/ban-khoe-khong.json',import.meta.url)));

const packed=ban.packed??ban.template??ban;
const extras=JSON.parse(readFileSync(new URL('../lib/sign-practice/__fixtures__/V139-additional-templates.json',import.meta.url)));
const items=[...extras,{words:['bạn khỏe không'],packed},...fixtures.filter(x=>!x.words.includes('bạn khỏe không') && !x.words.includes('bồn rửa mặt')).slice(0,10)];
export const corpus=await Promise.all(items.map(async x=>({word:x.words.join(', '),template:await adaptD1Template(x.packed,{dominantHand:'right',motion:'dynamic',reviewed:false,policyAllowed:true})})));
export const cases=['normal','dropped','gap10','gap25','one-hand-gap','slow','fast','clipped','gpu8','second-missing'];
export function replay(template,variant){
 const r=attempt(template,variant==='slow'?.65:variant==='fast'?1.8:1,variant==='dropped'?'jitter-drop':'uniform');
 const q=r.query;
 if(variant==='gpu8'){q.capture.fps=q.fps=8;q.capture.sourceFrames=Math.max(6,Math.floor(q.capture.durationMs*.008));}
 if(variant==='clipped'){
  const f=q.features.slice(),m=q.mask.slice();
  for(let t=0;t<q.frames;t++){const src=Math.round(3+t*(q.frames-7)/(q.frames-1));q.features.set(f.subarray(src*134,(src+1)*134),t*134);q.mask.set(m.subarray(src*134,(src+1)*134),t*134);}
 }
 if(['gap10','gap25','one-hand-gap','second-missing'].includes(variant)){
  const n=variant==='gap10'?3:variant==='second-missing'?32:8,start=variant==='second-missing'?0:12;
  for(const h of variant==='one-hand-gap'||variant==='second-missing'?[1]:[0,1]){
   for(let t=start;t<Math.min(start+n,q.frames);t++){q.mask.fill(0,t*134+h*63,t*134+(h+1)*63);q.mask.fill(0,t*134+126+h*2,t*134+128+h*2);}
   q.capture.maxHandGapMs[h]=Math.max(q.capture.maxHandGapMs[h],q.capture.durationMs*n/32);
  }
 }
 return r;
}
if (process.argv[1]?.endsWith("V139-evaluate.mjs")) {
const rows=[];let wrongPass=0,wrongTotal=0;
for(const {word,template} of corpus){for(const variant of cases){const r=evaluate(replay(template,variant),template);rows.push({word,variant,...r});}for(const other of corpus){if(other.template===template)continue;const r=evaluate(replay(other.template,'normal'),template);wrongPass+=+r.passed;wrongTotal++;if(r.passed) console.log("WRONG",other.word,"=>",word,r.score);}}
const genuine=rows.filter(x=>x.variant!=='second-missing');
const summary={unscorable:genuine.filter(x=>!x.scorable).length,total:genuine.length,wrongPass,wrongTotal};
console.log(summary);for(const x of corpus){const rr=rows.filter(r=>r.word===x.word);console.log(x.word,rr.filter(r=>!r.scorable).map(r=>`${r.variant}:${r.reasons.join(',')}`).join('; '));}
if(process.argv[2]) writeFileSync(process.argv[2],JSON.stringify({summary,rows},null,2));

}
