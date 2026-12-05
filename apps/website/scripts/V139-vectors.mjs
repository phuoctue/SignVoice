import {corpus,cases,replay} from './V139-evaluate.mjs';
import {matchSign} from '../lib/sign-practice/matcher.ts';
const vectors=[];
for(const {word,template} of corpus)for(const variant of cases){const query=replay(template,variant).query,r=matchSign(query,template);vectors.push({name:`${word}/${variant}`,query,template,result:{score:r.score,reasons:r.reasons,passed:r.passed(.5)}});}
process.stdout.write(JSON.stringify(vectors,(_k,v)=>ArrayBuffer.isView(v)?Array.from(v):v));
