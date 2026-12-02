import {Schema,model} from 'mongoose';

// One immutable counter shard per saver; the source collection never receives counter writes.
export const CollectionImport=model('CollectionImport',new Schema({
  collectionId:{type:Schema.Types.ObjectId,required:true},
  userId:{type:Schema.Types.ObjectId,required:true},
  saveCount:{type:Number,required:true,default:1},
  importCount:{type:Number,required:true,default:1},
  createdAt:{type:Date,required:true,default:Date.now},
},{collection:'collection_imports',autoCreate:false,autoIndex:false})
  .index({userId:1,collectionId:1},{unique:true,name:'collection_import_saver'})
  .index({collectionId:1,createdAt:1},{name:'collection_import_window'}));
