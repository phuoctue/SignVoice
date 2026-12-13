import {createHmac,timingSafeEqual} from 'node:crypto';
import {Types,PipelineStage} from 'mongoose';
import {z} from 'zod';
import {env} from '../config/env';
import {AppError} from '../common/errors/AppError';
import {SignCollection} from '../models/SignCollection.model';
import {CollectionImport} from '../models/CollectionImport.model';
import {User} from '../models/User.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {collectionDto,CollectionRow} from './sign-collection.service';
import {regexLiteral} from './learning.service';
import {addInlineThumbnails} from './sign-media-preview.service';

export const discoveryQuery=z.object({
  page:z.coerce.number().int().min(1).max(10000).default(1),
  search:z.string().trim().max(80).default(''),
  sort:z.enum(['newest','popular']).default('newest'),
  topic:z.string().regex(/^[a-f\d]{24}$/i).optional(),
  limit:z.coerce.number().int().min(1).max(50).default(10),
  cursor:z.string().min(1).max(2048).optional(),
}).strict();
type Query=z.infer<typeof discoveryQuery>;
const cursorSchema=z.object({v:z.literal(1),at:z.number().int().positive(),sort:z.enum(['newest','popular']),search:z.string().max(80),topic:z.string(),id:z.string().regex(/^[a-f\d]{24}$/),published:z.number().int(),score:z.number().int().nonnegative()}).strict();
type Cursor=z.infer<typeof cursorSchema>;
const badCursor=()=>new AppError('Danh sách đã hết hạn hoặc không hợp lệ. Hãy làm mới.',400,'INVALID_DISCOVERY_CURSOR');
function signature(payload:string) {return createHmac('sha256',env.JWT_ACCESS_SECRET).update('collection-discovery:v1:'+payload).digest();}
function encode(value:Cursor) {
  const payload=Buffer.from(JSON.stringify(value)).toString('base64url');
  return payload+'.'+signature(payload).toString('base64url');
}
function decode(value:string,input:Query):Cursor {
  try {
    if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(value))throw badCursor();
    const [payload,mac,...rest]=value.split('.'),received=Buffer.from(mac || '','base64url'),expected=signature(payload);
    if(rest.length || received.toString('base64url')!==mac || Buffer.from(payload,'base64url').toString('base64url')!==payload || received.length!==expected.length || !timingSafeEqual(received,expected))throw badCursor();
    const parsed=cursorSchema.parse(JSON.parse(Buffer.from(payload,'base64url').toString()));
    if(parsed.at>Date.now() || Date.now()-parsed.at>3600000 || parsed.sort!==input.sort || parsed.search!==input.search || parsed.topic!==(input.topic || ''))throw badCursor();
    return parsed;
  } catch {throw badCursor();}
}
/** Upper bound on collections examined per request (newest first): joins (author, entries, counters) run only on this window; total/pages are computed within it. */
export const DISCOVERY_CANDIDATE_CAP=1000;
type Row=CollectionRow & {saveCount:number;importCount:number;score:number;available:{_id:Types.ObjectId;thumbnailUrl?:string}[]};
export async function publicCollectionDiscovery(input:Query) {
  const cursor=input.cursor?decode(input.cursor,input):undefined;
  const at=cursor?.at ?? Date.now()-1,until=new Date(at),since=new Date(at-30*86400000);
  const topics=await Category.find({status:CategoryStatus.ACTIVE}).select('name').sort({name:1,_id:1}).lean();
  const active=topics.map(row=>row._id);
  const topic=input.topic?new Types.ObjectId(input.topic):undefined;
  const after=cursor?{$or:[
    ...(input.sort==='popular'?[{score:{$lt:cursor.score}}]:[]),
    {...(input.sort==='popular'?{score:cursor.score}:{}),publishedAt:{$lt:new Date(cursor.published)}},
    {...(input.sort==='popular'?{score:cursor.score}:{}),publishedAt:new Date(cursor.published),_id:{$gt:new Types.ObjectId(cursor.id)}},
  ]}:{};
  const stages:PipelineStage[]=[
    {$match:{importedFrom:{$exists:false},discoverable:true,moderationState:{$nin:['HIDDEN','BLOCKED']},shareToken:{$type:'string'},'entryIds.0':{$exists:true},publishedAt:{$lte:until},createdAt:{$lte:until},...(input.search?{name:{$regex:regexLiteral(input.search),$options:'i'}}:{})}},
    {$sort:{publishedAt:-1,_id:1}},{$limit:DISCOVERY_CANDIDATE_CAP},
    {$lookup:{from:User.collection.name,localField:'userId',foreignField:'_id',pipeline:[{$match:{status:'ACTIVE',isGuest:false}},{$project:{_id:1}}],as:'author'}},
    {$match:{'author.0':{$exists:true}}},
    {$lookup:{from:DictionaryEntry.collection.name,localField:'entryIds',foreignField:'_id',pipeline:[{$match:{status:'PUBLISHED',categoryId:{$in:active},...(topic?{categoryId:active.some(id=>id.equals(topic))?topic:{$in:[]}}:{})}},{$project:{thumbnailUrl:1}}],as:'available'}},
    ...(topic?[{$match:{'available.0':{$exists:true}}}]:[]),
    {$lookup:{from:CollectionImport.collection.name,localField:'_id',foreignField:'collectionId',pipeline:[{$match:{createdAt:{$lte:until}}},{$group:{_id:null,saveCount:{$sum:'$saveCount'},importCount:{$sum:'$importCount'},score:{$sum:{$cond:[{$gte:['$createdAt',since]},'$importCount',0]}}}}],as:'counts'}},
    {$set:{saveCount:{$ifNull:[{$first:'$counts.saveCount'},0]},importCount:{$ifNull:[{$first:'$counts.importCount'},0]},score:{$ifNull:[{$first:'$counts.score'},0]}}},
  ];
  const order:Record<string,1|-1>=input.sort==='popular'?{score:-1,publishedAt:-1,_id:1}:{publishedAt:-1,_id:1};
  const [result]=await SignCollection.aggregate<{items:Row[];count:{total:number}[]}>([...stages,{$facet:{
    items:[{$match:after},{$sort:order},...(!cursor?[{$skip:(input.page-1)*input.limit}]:[]),{$limit:input.limit+1},{$unset:['author','counts']}],
    count:[{$count:'total'}],
  }}]);
  const hasMore=result.items.length>input.limit,rows=result.items.slice(0,input.limit),last=rows.at(-1);
  // Topic filtering must not change a collection's displayed total or preview.
  const allEntries=topic?await DictionaryEntry.find({_id:{$in:rows.flatMap(row=>row.entryIds)},status:EntryStatus.PUBLISHED,categoryId:{$in:active}}).select('thumbnailUrl').lean():[];
  const items=rows.map(row=>{
    const available=topic?allEntries.filter(entry=>row.entryIds.some(id=>id.equals(entry._id))):row.available;
    return {...collectionDto(row,false),shareCode:row.shareToken,wordCount:available.length,thumbnailUrl:String(available[0]?.thumbnailUrl || ''),saveCount:row.saveCount,importCount:row.importCount};
  });
  const total=result.count[0]?.total || 0;
  return {items:await addInlineThumbnails(items),topics:topics.map(row=>({_id:String(row._id),name:row.name})),windowDays:30,candidateCap:DISCOVERY_CANDIDATE_CAP,
    nextCursor:hasMore && last?encode({v:1,at,sort:input.sort,search:input.search,topic:input.topic || '',id:String(last._id),published:new Date(last.publishedAt!).getTime(),score:last.score}):null,
    pagination:{page:input.page,pages:Math.max(1,Math.ceil(total/input.limit)),total,limit:input.limit}};
}
