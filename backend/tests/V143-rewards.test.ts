import {afterAll, beforeAll, beforeEach, expect, it} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {UserNotification} from '../src/models/Notification.model';
import {User} from '../src/models/User.model';
import {WordProgress} from '../src/models/Learning.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {RewardDefinition, RewardEvaluation, RewardGrant} from '../src/models/Reward.model';
import {evaluateRewards, seedRewards, grantReward} from '../src/services/rewards.service';
let app: Awaited<ReturnType<typeof createApp>>, userId: Types.ObjectId, token: string, other: string;
const now = new Date('2026-12-05T12:00:00Z');
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  for (const name of ['v138', 'v138-other']) {
    const data = (await request(app).post('/api/v1/auth/register').send({email: `${name}@example.test`, password: 'Learning2026!', displayName: name}).expect(201)).body.data;
    if (name === 'v138') {userId = new Types.ObjectId(data.user.id); token = `Bearer ${data.tokens.accessToken}`;} else other = `Bearer ${data.tokens.accessToken}`;
  }
  await Promise.all([RewardDefinition.init(), RewardGrant.init(), RewardEvaluation.init()]);
}, 120000);
beforeEach(async () => {
  for (const model of [RewardDefinition, RewardGrant, RewardEvaluation, LearningEvent, WordProgress,UserNotification]) await model.deleteMany({});
});
afterAll(disconnectDatabase);
it('seeds avatar pictures and messages without overwriting edits or seeding emoji', async () => {
  await seedRewards();
  expect(await RewardDefinition.countDocuments({kind:'EMOJI'})).toBe(0);
  expect(await RewardDefinition.countDocuments({kind:'AVATAR_PICTURE'})).toBeGreaterThanOrEqual(24);
  expect(await RewardDefinition.countDocuments({message:{$type:'string',$ne:''}})).toBe(await RewardDefinition.countDocuments());
  await RewardDefinition.updateOne({seedKey:'BADGE:7'},{$set:{message:'Lời riêng',editedByAdmin:true}});
  await seedRewards(); expect((await RewardDefinition.findOne({seedKey:'BADGE:7'}))?.get('message')).toBe('Lời riêng');
});
it('snapshots tokens and creates exactly one notification for an idempotent grant', async () => {
  const d=await RewardDefinition.create({name:'Mầm',kind:'BADGE',message:'Chào {ten}, {ngay} ngày: {phan_thuong}!',criteria:{type:'STREAK_DAYS',threshold:3}});
  const g=(await grantReward(userId,d._id,{days:3,startDate:'2026-12-03'},now))!;
  await grantReward(userId,d._id,{days:3,startDate:'2026-12-03'},now);
  expect(g.get('message')).toContain('v138'); expect(g.get('message')).not.toContain('{');
  expect(await UserNotification.countDocuments({key:`REWARD:${g._id}`})).toBe(1);
  expect((await UserNotification.findOne({key:`REWARD:${g._id}`}))?.title).toBe('Bạn nhận được phần thưởng mới');
});
it('rejects unowned avatar selection',async()=>{
  await request(app).patch('/api/v1/users/settings').set('Authorization',token).send({avatarPicture:'avatar-01'}).expect(403);
});

it('auto grants each new condition exactly once from server progress', async()=>{
 const topicId=new Types.ObjectId();
 const entries=Array.from({length:10},()=>new Types.ObjectId());
 await WordProgress.create(entries.map(entryId=>({userId,entryId,topicId,stage:'REMEMBERED'})));
 await DictionaryEntry.collection.insertMany(entries.map(_id=>({_id,categoryId:topicId,status:'PUBLISHED'})));
 await UserSettings.updateOne({userId},{$set:{weeklyGoal:{unit:'words',target:1},learningGoals:{newWords:1,reviewWords:0}}},{upsert:true});
 await LearningEvent.create({userId,entryId:entries[0],topicId,topicName:'Mục tiêu',kind:'SELF_RATED',firstLearning:true,createdAt:now});
 const keys=['DAILY_GOAL','WEEKLY_GOAL','FIRST_LESSON','TOPIC_COMPLETED','WORDS_REMEMBERED'];
 for(const type of keys)await RewardDefinition.create({name:type,kind:'BADGE',message:'Chúc mừng {ten}!',criteria:{type,threshold:type==='WORDS_REMEMBERED'?10:1}});
 await evaluateRewards(userId,now);await evaluateRewards(userId,now);
 expect(await RewardGrant.countDocuments({userId})).toBe(5);
 expect(await UserNotification.countDocuments({userId,kind:'REWARD'})).toBe(5);
});
it('search requires management permission, escapes patterns and caps results',async()=>{
 await request(app).get('/api/v1/admin/rewards/students?q=v138').expect(401);
 await request(app).get('/api/v1/admin/rewards/students?q=v138').set('Authorization',token).expect(403);
 await User.updateOne({_id:userId},{$set:{role:'ADMIN'}});
 try{
  for(let i=0;i<10;i++)await User.collection.insertOne({displayName:`Searchable ${i}`,email:`search${i}@example.test`,status:'ACTIVE',role:'USER',isGuest:false});
  const r=await request(app).get('/api/v1/admin/rewards/students?q=SEARCHABLE').set('Authorization',token).expect(200);
  expect(r.body.data.items).toHaveLength(8);expect(r.body.data.items[0].email).toContain('example.test');expect(r.body.data.items[0]).not.toHaveProperty('passwordHash');
  const literal=await request(app).get('/api/v1/admin/rewards/students?q=.*').set('Authorization',token).expect(200);expect(literal.body.data.items).toHaveLength(0);
  await request(app).get('/api/v1/admin/rewards/students?q=a').set('Authorization',token).expect(400);
 }finally{await User.updateOne({_id:userId},{$set:{role:'USER'}});}
});
it('owned avatar selection is persisted, and revoked ownership cannot be selected',async()=>{
 const d=await RewardDefinition.create({name:'Ảnh',kind:'AVATAR_PICTURE',avatarKey:'avatar-01',criteria:{type:'STREAK_DAYS',threshold:1}});
 const g=(await grantReward(userId,d._id,{days:1,startDate:'2026-12-05'},now))!;
 await request(app).patch('/api/v1/users/settings').set('Authorization',token).send({avatarPicture:'avatar-01'}).expect(200);
 expect((await UserSettings.findOne({userId}))?.avatarPicture).toBe('avatar-01');
 expect((await RewardGrant.findById(g._id))?.equipped).toBe(true);
 await request(app).patch('/api/v1/users/profile').set('Authorization',token).send({avatarUrl:''}).expect(200);
 expect((await UserSettings.findOne({userId}))?.avatarPicture).toBe('');
 expect((await RewardGrant.findById(g._id))?.equipped).toBe(false);
 await request(app).patch('/api/v1/users/settings').set('Authorization',token).send({avatarPicture:'avatar-01'}).expect(200);
 await request(app).post(`/api/v1/rewards/${g._id}/equip`).set('Authorization',other).send({equipped:true}).expect(404);
 await RewardGrant.updateOne({_id:g._id},{$set:{status:'REVOKED',equipped:false}});
 await request(app).patch('/api/v1/users/settings').set('Authorization',token).send({avatarPicture:'avatar-01'}).expect(403);
});

it('backfills missing messages but hides legacy emoji definitions without deleting grants',async()=>{
 const d=await RewardDefinition.collection.insertOne({seedKey:'EMOJI:7',name:'Emoji cũ',kind:'EMOJI',active:true,criteria:{type:'STREAK_DAYS',threshold:7},oncePerUser:true,grantedCount:1});
 await RewardGrant.create({userId,definitionId:d.insertedId,period:'once',name:'Emoji cũ',kind:'EMOJI',streakDays:7,status:'GRANTED'});
 await seedRewards();expect((await RewardDefinition.findById(d.insertedId))?.message).toContain('{ten}');
 const r=await request(app).get('/api/v1/rewards').set('Authorization',token).expect(200);
 expect(r.body.data.catalog.some((item:{kind:string})=>item.kind==='EMOJI')).toBe(false);
 expect(r.body.data.grants.some((item:{kind:string})=>item.kind==='EMOJI')).toBe(true);
 expect(await RewardDefinition.exists({_id:d.insertedId})).toBeTruthy();
});

it('does not treat an unfinished LEARNING word as a completed lesson or topic',async()=>{
 const topicId=new Types.ObjectId(),entryId=new Types.ObjectId();
 await WordProgress.create({userId,entryId,topicId,stage:'LEARNING'});
 await DictionaryEntry.collection.insertOne({_id:entryId,categoryId:topicId,status:'PUBLISHED'});
 for(const type of ['FIRST_LESSON','TOPIC_COMPLETED'])await RewardDefinition.create({name:type,kind:'GOAL',criteria:{type,threshold:1}});
 await evaluateRewards(userId,now);expect(await RewardGrant.countDocuments({userId})).toBe(0);
 await WordProgress.updateOne({userId,entryId},{$set:{stage:'REMEMBERED'}});
 await evaluateRewards(userId,now);await evaluateRewards(userId,now);expect(await RewardGrant.countDocuments({userId})).toBe(2);
});
