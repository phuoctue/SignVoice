import { Schema, model } from 'mongoose';

export const permissions = [
  'admin:access', 'staff:access', 'users:read', 'users:write',
  'roles:read', 'roles:write', 'dictionary:read', 'dictionary:write',
  'content:publish', 'categories:read', 'categories:write', 'sessions:read', 'sessions:write',
  'collections:read', 'collections:moderate',
  'rewards:read', 'rewards:write',
  'demo:record',
  'learning:read', 'learning:write',
  'teachers:review',
  'themes:read', 'themes:write',
] as const;
export type Permission = typeof permissions[number] | 'teacher:use';

const RoleSchema = new Schema({
  name: {type:String,required:true,trim:true,maxlength:50},
  key: {type:String,required:true,unique:true,trim:true,uppercase:true,match:/^[A-Z][A-Z0-9_]{1,39}$/},
  description: {type:String,trim:true,maxlength:500,default:''},
  // Existing documents may retain retired permissions; never grant or expose them.
  permissions: {type:[String],enum:permissions,default:[],
    get: (values: string[]) => values.filter(value => permissions.includes(value as typeof permissions[number]))},
}, {timestamps:true,collection:'roles',toObject:{getters:true,virtuals:false},toJSON:{getters:true,virtuals:false}});
export const Role = model('Role',RoleSchema);
