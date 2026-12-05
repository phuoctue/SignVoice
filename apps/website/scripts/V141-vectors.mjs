import {corpus} from './V139-evaluate.mjs';
import {landmarks,transform,transforms} from './V141-transforms.mjs';
import {normalizeClip} from '../lib/sign-practice/normalize.ts';
import {matchSign} from '../lib/sign-practice/matcher.ts';
const rows=[];
for(const item of corpus)for(const spec of transforms.filter(s=>!s[6])){
 const source=transform(landmarks(item.template),spec);
 const q=normalizeClip({frames:source,aspect:1,fps:24,mirrored:false,dominantHand:'right'},{frames:item.template.frames});
 const r=matchSign(q,item.template);
 rows.push({word:item.word,variant:spec[0],source,template:{...item.template,features:Array.from(item.template.features),mask:Array.from(item.template.mask),timestampsMs:Array.from(item.template.timestampsMs)},score:r.score,passed:r.passed(.7),components:r.components});
}
for(const [from,to] of [[corpus[1].word,corpus[10].word],[corpus[2].word,corpus[10].word],[corpus[4].word,corpus[8].word]]){
 const item=corpus.find(x=>x.word===from),target=corpus.find(x=>x.word===to);if(!item||!target)throw Error('Missing wrong-sign fixture');
 const source=landmarks(item.template),t=target.template,q=normalizeClip({frames:source,aspect:1,fps:24,mirrored:false,dominantHand:'right'},{frames:t.frames}),r=matchSign(q,t);
 rows.push({word:from+' => '+to,variant:'wrong sign',source,template:{...t,features:Array.from(t.features),mask:Array.from(t.mask),timestampsMs:Array.from(t.timestampsMs)},score:r.score,passed:r.passed(.7),components:r.components});
}
console.log(JSON.stringify(rows));
