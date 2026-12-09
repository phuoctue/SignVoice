import mongoose, {Types} from 'mongoose';
import {z} from 'zod';
import {ContentReport, REPORT_REASONS, REPORT_STATUSES} from '../models/ContentReport.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {User} from '../models/User.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {literalSearch} from '../validation/user-data.validation';
import {userTransaction} from './user-data.service';

const id = z.string().regex(/^[a-f0-9]{24}$/i);
const note = z.string().trim().max(1000);
export function reportInput<S extends z.ZodTypeAny>(schema:S,value:unknown):z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError('Dữ liệu báo cáo chưa hợp lệ.',400,'INVALID_CONTENT_REPORT');
  return parsed.data;
}
export const createReportSchema = z.object({entryId:id,reason:z.enum(REPORT_REASONS),description:note.default('')}).strict()
  .refine(body=>body.reason!=='OTHER'||body.description.length>0);
export const listReportsSchema = z.object({page:z.coerce.number().int().min(1).max(100000).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(20),status:z.enum(REPORT_STATUSES).optional(),
  entryId:id.optional(),search:z.string().trim().max(100).optional()}).strict();
export const updateReportSchema = z.object({status:z.enum(REPORT_STATUSES),expectedStatus:z.enum(REPORT_STATUSES).optional(),
  resolutionNote:note.optional(),notes:note.optional(),note:note.optional()}).strict()
  .transform(body=>({...body,resolutionNote:body.resolutionNote??body.notes??body.note??''}))
  .refine(body=>!['RESOLVED','REJECTED'].includes(body.status)||body.resolutionNote.length>0);

export async function createReport(reporterId:Types.ObjectId,body:z.output<typeof createReportSchema>) {
  return userTransaction(reporterId,async session=> {
    if (!await DictionaryEntry.exists({_id:body.entryId,status:EntryStatus.PUBLISHED}).session(session)) {
      throw new AppError('Mục từ không còn khả dụng.',404,'WORD_NOT_FOUND');
    }
    // User lock serializes duplicate submissions even before maintenance provisions the unique index.
    const existing = await ContentReport.findOne({reporterId,entryId:body.entryId,active:true}).session(session);
    if (existing) return {report:existing,duplicate:true};
    const [report] = await ContentReport.create([{...body,reporterId}],{session});
    return {report,duplicate:false};
  });
}
export async function listReports(query:z.output<typeof listReportsSchema>) {
  const match:Record<string,unknown> = {};
  if (query.status) match.status=query.status;
  if (query.entryId) match.entryId=new Types.ObjectId(query.entryId);
  const pipeline:mongoose.PipelineStage[] = [{$match:match},
    {$lookup:{from:DictionaryEntry.collection.name,localField:'entryId',foreignField:'_id',as:'entries'}},
    {$set:{entryTitle:{$ifNull:[{$arrayElemAt:['$entries.word',0]},'Mục từ đã xóa']},entryDeleted:{$eq:[{$size:'$entries'},0]}}},
    ...(query.search?[{$match:{entryTitle:{$regex:literalSearch(query.search),$options:'i'}}}]:[]),
    {$sort:{createdAt:-1,_id:-1}},
    {$facet:{items:[{$skip:(query.page-1)*query.limit},{$limit:query.limit},
      {$lookup:{from:User.collection.name,localField:'reporterId',foreignField:'_id',as:'reporters'}},
      {$lookup:{from:User.collection.name,localField:'handledBy',foreignField:'_id',as:'handlers'}},
      {$set:{reporter:{displayName:{$ifNull:[{$arrayElemAt:['$reporters.displayName',0]},'Người dùng đã xóa']}},
        handlerName:{$ifNull:[{$arrayElemAt:['$handlers.displayName',0]},null]}}},
      {$project:{entries:0,reporters:0,handlers:0,active:0}}],total:[{$count:'count'}]}},
  ];
  const [result] = await ContentReport.aggregate(pipeline);
  const total=result.total[0]?.count??0;
  return {items:result.items,total,pagination:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}};
}
export async function updateReport(reportId:string,actor:{id:Types.ObjectId;role:string},body:z.output<typeof updateReportSchema>,
  context:{ipAddress?:string;userAgent?:string}={}) {
  reportInput(id,reportId);
  return mongoose.connection.transaction(async session=> {
    const current=await ContentReport.findById(reportId).session(session);
    if (!current) throw new AppError('Không tìm thấy báo cáo.',404,'REPORT_NOT_FOUND');
    if (!current.active || current.status===body.status || body.status==='OPEN' ||
        (body.expectedStatus && current.status!==body.expectedStatus)) {
      throw new AppError('Báo cáo đã đổi trạng thái. Hãy tải lại.',409,'REPORT_CONFLICT');
    }
    const report=await ContentReport.findOneAndUpdate({_id:reportId,status:current.status,active:true},{$set:{
      status:body.status,active:body.status==='IN_REVIEW',handledBy:actor.id,handledAt:new Date(),resolutionNote:body.resolutionNote,
    }},{returnDocument: 'after',runValidators:true,session});
    if (!report) throw new AppError('Báo cáo đã được xử lý. Hãy tải lại.',409,'REPORT_CONFLICT');
    await AuditLog.create([{userId:actor.id,actorRole:actor.role,action:AuditAction.CONTENT_REPORT_UPDATE,
      resourceType:'ContentReport',resourceId:report._id,details:{from:current.status,to:report.status,note:report.resolutionNote},
      ...context,success:true}],{session});
    return report;
  });
}
export async function reportStats() {
  const counts=await ContentReport.aggregate([{$group:{_id:'$status',count:{$sum:1}}}]);
  const count=(status:string)=>counts.find(row=>row._id===status)?.count??0;
  return {open:count('OPEN'),inReview:count('IN_REVIEW'),resolved:count('RESOLVED'),rejected:count('REJECTED')};
}
