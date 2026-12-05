import {Schema, model} from 'mongoose';

export const REPORT_STATUSES = ['OPEN','IN_REVIEW','RESOLVED','REJECTED'] as const;
export const REPORT_REASONS = ['INCORRECT_CONTENT','INCORRECT_VIDEO','INAPPROPRIATE','OTHER'] as const;
const schema = new Schema({
  entryId: {type:Schema.Types.ObjectId,required:true},
  reporterId: {type:Schema.Types.ObjectId,required:true},
  reason: {type:String,enum:REPORT_REASONS,required:true},
  description: {type:String,maxlength:1000,default:''},
  status: {type:String,enum:REPORT_STATUSES,default:'OPEN',required:true},
  active: {type:Boolean,default:true,required:true},
  handledBy: {type:Schema.Types.ObjectId,default:null},
  handledAt: {type:Date,default:null},
  resolutionNote: {type:String,maxlength:1000,default:''},
}, {timestamps:true,strict:'throw',autoIndex:false,autoCreate:false});
// Provision explicitly in maintenance; never issue index DDL during application startup.
schema.index({reporterId:1,entryId:1}, {unique:true,partialFilterExpression:{active:true}});
schema.index({status:1,createdAt:-1,_id:-1});
schema.index({entryId:1,createdAt:-1});
export const ContentReport = model('ContentReport',schema);
