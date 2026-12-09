import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {blockedTutorQuestion, currentTutorQuestion, tutorSearchPhrase, TutorFact} from './learning-support.service';

const accents:Record<string,string>={a:'[aàáảãạăằắẳẵặâầấẩẫậ]',e:'[eèéẻẽẹêềếểễệ]',i:'[iìíỉĩị]',o:'[oòóỏõọôồốổỗộơờớởỡợ]',u:'[uùúủũụưừứửữự]',y:'[yỳýỷỹỵ]',d:'[dđ]'};
const pattern=(value:string)=>[...value].map(c=>accents[c]||c).join('');

/** Read the same published dictionary as the lesson, including active topics only. */
export async function lookupTutorDictionary(question:string):Promise<TutorFact[]> {
 if(blockedTutorQuestion(question)||currentTutorQuestion(question))return [];
 const phrase=tutorSearchPhrase(question);
 if(!phrase)return [];
 const words=phrase.split(' ');
 const terms=[phrase];
 for(let size=Math.min(4,words.length);size>=1;size--)for(let i=0;i<=words.length-size&&terms.length<24;i++){
  const term=words.slice(i,i+size).join(' ');
  if(term.length>=3&&!['xin','minh','toi','ban','voi','cho','nghia','nao','hoc'].includes(term)&&!terms.includes(term))terms.push(term);
 }
 const regex=`${pattern(phrase)}|(?:^|\\s)(?:${terms.slice(1).map(pattern).join('|')||pattern(phrase)})(?:\\s|$)`;
 const categories=await Category.find({status:CategoryStatus.ACTIVE}).select('_id name').maxTimeMS(1500).lean();
 if(!categories.length)return [];
 const entries=await DictionaryEntry.aggregate([
  {$match:{status:'PUBLISHED',categoryId:{$in:categories.map(c=>c._id)},$or:[{word:{$regex:regex,$options:'i'}},{aliases:{$regex:regex,$options:'i'}}]}},
  {$addFields:{tutorRank:{$switch:{branches:[
   {case:{$regexMatch:{input:'$word',regex:`^${pattern(phrase)}$`,options:'i'}},then:0},
   {case:{$regexMatch:{input:'$word',regex:`^${pattern(phrase)}`,options:'i'}},then:1},
   {case:{$regexMatch:{input:'$word',regex:pattern(phrase),options:'i'}},then:2},
  ],default:3}}}},
  {$sort:{tutorRank:1,word:1,_id:1}},{$limit:3},
  {$project:{word:1,definition:1,usageExample:1,categoryId:1,notes:1,socialUse:1}},
 ]).option({maxTimeMS:1500});
 return entries.map(e=>({id:String(e._id),word:e.word.slice(0,100),definition:(e.definition||'').slice(0,1200),example:(e.usageExample||'').slice(0,500),
  topic:categories.find(c=>String(c._id)===String(e.categoryId))!.name.slice(0,100),category:String(e.categoryId),notes:(e.notes||'').slice(0,500),usage:(e.socialUse||'').slice(0,500)}));
}
