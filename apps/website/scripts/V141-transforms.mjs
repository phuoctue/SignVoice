import {writeFileSync} from 'node:fs';
import {corpus} from './V139-evaluate.mjs';
import {decodeTemplate,matchSign} from '../lib/sign-practice/matcher.ts';
import {normalizeClip} from '../lib/sign-practice/normalize.ts';
import {extractClip} from '../lib/sign-practice/capture/extractor.ts';
export const transforms=[['identity',1,0,0,0,false,false],['scale 0.6',.6,0,0,0,false,false],['scale 1.6',1.6,0,0,0,false,false],['offset +30%',1,.3,.3,0,false,false],['offset -30%',1,-.3,-.3,0,false,false],['seated vertical',1,0,.25,0,false,false],['tilt +12deg',1,0,0,12,false,false],['tilt -12deg',1,0,0,-12,false,false],['hands only',1,0,0,0,true,false],['seated close hands',1.6,-.3,.25,12,true,false],['permitted mirror',1,0,0,0,false,true]];
export function landmarks(template){
 const r=decodeTemplate(template);
 return Array.from({length:r.frames},(_,t)=>{
  const i=t*134,pose=Array.from({length:33},()=>[0,0,0,0]);
  pose[11]=[.3,.4,0,1];pose[12]=[.7,.4,0,1];
  pose[0]=[.5+(r.features[i+130]||0)/.2*.4,.4+(r.features[i+131]||0)/.2*.4,0,1];
  return {timestampMs:r.timestampsMs[t],pose,hands:[0,1].map(h=>{
   if(!r.mask[i+h*63+27]||!r.mask[i+126+h*2])return null;
   const wrist=[.5+r.features[i+126+h*2]/.65*.4,.4+r.features[i+127+h*2]/.65*.4,0];
   return Array.from({length:21},(_,j)=>[0,1,2].map(d=>wrist[d]+r.features[i+h*63+j*3+d]/.15*.07));
  })};
 });
}
export function transform(source,spec){
 const [,scale,dx,dy,degrees,poseLess,mirror]=spec,angle=degrees*Math.PI/180;
 const frames=structuredClone(source);
 for(const f of frames){for(const p of [...f.pose,...f.hands.flatMap(h=>h??[])]){
  const x=p[0]-.5,y=p[1]-.4;p[0]=.5+scale*(x*Math.cos(angle)-y*Math.sin(angle))+dx;p[1]=.4+scale*(x*Math.sin(angle)+y*Math.cos(angle))+dy;p[2]*=scale;
  if(mirror)p[0]=1-p[0];
 }
 if(poseLess)f.pose=Array.from({length:33},()=>[NaN,NaN,NaN,NaN]);
 if(mirror)f.hands.reverse();
 }
 return frames;
}
export function evaluateTransforms(){
 const items=corpus.map(x=>({...x,source:landmarks(x.template)}));
 const rows=transforms.map(spec=>{
  let passed=0,wrongAccepted=0,wrongTotal=0;const scores=[];
  for(const x of items){let q;try{const frames=transform(x.source,spec);const e=spec[6]?normalizeClip({frames,aspect:1,fps:24,mirrored:false,dominantHand:'left'},{frames:x.template.frames,targetDominantHand:'right',adaptDominantHand:true,allowMirror:true}):extractClip(frames,1,'right',x.template.frames);q={...e,mask:e.observedMask??e.mask};const r=matchSign(q,spec[6]?{...x.template,allowMirror:true}:x.template);scores.push(r.score*100);passed+=+(r.score>=.7&&r.passed(.7));}catch{scores.push(0);continue;}
   if(spec[0]==='identity'||spec[0]==='hands only')for(const y of items)if(x!==y){wrongTotal++;wrongAccepted+=+matchSign(q,y.template).passed(.7);}
  }
  return {transform:spec[0],passed,total:items.length,minScore:Math.min(...scores),meanScore:scores.reduce((a,b)=>a+b,0)/scores.length,wrongAccepted,wrongTotal};
 });return rows;
}
if(process.argv[1]?.endsWith('V141-transforms.mjs')){const rows=evaluateTransforms();console.table(rows);if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(rows,null,2));}
