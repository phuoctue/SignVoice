import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User, Category, DictionaryEntry, UserSettings, Favorite, Conversation, SearchHistory} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {Role} from '../src/models/Role.model';
import {RewardGrant} from '../src/models/Reward.model';
import {NotificationDevice} from '../src/models/Notification.model';

let app: Awaited<ReturnType<typeof createApp>>, token: string, userId: string, entryId: string, topicId: string;
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const response = await request(app).post('/api/v1/auth/register').send({email:'f3@example.com',password:'F3Regression123!',displayName:'F3 QA'}).expect(201);
  token = response.body.data.tokens.accessToken; userId = response.body.data.user.id;
  await User.updateOne({_id:userId}, {$set:{role:'ADMIN'}});
  const topic = await Category.create({name:'F3 topic',slug:'f3-topic'}); topicId = topic.id;
  const entry = await DictionaryEntry.create({word:'F3 word',definition:'F3 definition',videoUrl:'https://example.org/a.mp4',categoryId:topicId,createdBy:userId,status:'DRAFT',notes:'Instruction preserved'}); entryId = entry.id;
  await DictionaryEntry.collection.updateOne({_id:entry._id},{$set:{instructionText:'Instruction preserved'}});
});
afterAll(async () => {vi.restoreAllMocks(); await disconnectDatabase();});
const get = (url: string) => request(app).get('/api/v1'+url).set('Authorization',`Bearer ${token}`);

it('exports complete own learning groups and rewards without credential/session secrets', async () => {
  await TopicEnrollment.collection.insertOne({userId:new Types.ObjectId(userId),topicId:new Types.ObjectId(topicId)});
  await RewardGrant.collection.insertOne({userId:new Types.ObjectId(userId),name:'Own reward',kind:'BADGE',voucherCode:'private-code'});
  await RewardGrant.collection.insertOne({userId:new Types.ObjectId(),name:'Foreign reward',kind:'BADGE'});
  const result = (await get('/users/data/export').expect(200)).body.data;
  expect(result.enrollments).toHaveLength(1);
  expect(result.rewards.map((row:any)=>row.name)).toEqual(['Own reward']);
  for (const key of ['passwordHash','refreshToken','tokenHash','voucherCode','sessionFamily']) expect(JSON.stringify(result)).not.toContain(key);
});

it('returns exact moderation and learning aggregates, keeping staff data scoped', async () => {
  await DictionaryEntry.create({word:'F3 rejected',definition:'F3 rejected definition',videoUrl:'https://example.org/a.mp4',categoryId:topicId,createdBy:userId,status:'DRAFT',moderationDecision:'REJECTED'});
  const now = new Date();
  await LearningEvent.collection.insertMany([
    ...['PASS', 'FAIL', 'BYPASS', 'BYPASS', 'BYPASS'].map((outcome, index) => ({
      userId:new Types.ObjectId(userId),topicId:new Types.ObjectId(topicId),kind:'CAMERA',createdAt:now,
      camera:{outcome, attemptId:`stats_${index}`, ...(outcome === 'BYPASS' ? {bypassReason:['NO_TEMPLATE', 'NO_CAMERA', 'PERMISSION_DENIED'][index - 2]} : {})},
    })),
    {userId:new Types.ObjectId(userId),topicId:new Types.ObjectId(topicId),kind:'CAMERA',createdAt:now},
    {userId:new Types.ObjectId(userId),topicId:new Types.ObjectId(topicId),kind:'SELF_RATED',createdAt:now},
    {userId:new Types.ObjectId(),topicId:new Types.ObjectId(topicId),kind:'CAMERA',createdAt:new Date(now.getTime()-8*86400000)},
  ]);
  await WordProgress.collection.insertOne({userId:new Types.ObjectId(userId),topicId:new Types.ObjectId(topicId),entryId:new Types.ObjectId(entryId),stage:'REMEMBERED'});
  const stats = (await get('/admin/stats').expect(200)).body.data;
  expect(stats.content.pendingReview).toBe(1);
  expect(stats.learning).toEqual({activeLearners7Days:1,rememberedWords:1,cameraAttempts7Days:2});
  await User.updateOne({_id:userId},{$set:{role:'STAFF'}});
  const staff = (await get('/staff/stats').expect(200)).body.data;
  expect(staff.content.pendingReview).toBe(1);
  expect(staff.learning).toBeUndefined(); expect(staff.users).toBeUndefined();
  await User.updateOne({_id:userId},{$set:{role:'ADMIN'}});
});

it('filters custom roles and treats search metacharacters literally with pagination', async () => {
  const role = await Role.create({name:'F3 custom',key:'F3_CUSTOM',permissions:['dictionary:read']});
  await User.collection.insertOne({email:'literal+f3@example.com',displayName:'F3 [literal]',role:'STAFF',customRoleId:role._id,isGuest:false,status:'ACTIVE',accountType:'LOCAL'});
  await User.collection.insertOne({email:'other-f3@example.com',displayName:'F3 other',role:'STAFF',isGuest:false,status:'ACTIVE',accountType:'LOCAL'});
  const data = (await get(`/admin/users?search=${encodeURIComponent('[literal]')}&customRoleId=${role.id}&page=1&limit=1`).expect(200)).body.data;
  expect(data.users).toHaveLength(1); expect(data.pagination.total).toBe(1);
  expect(data.users[0].email).toBe('literal+f3@example.com');
  expect((await get(`/admin/users?customRoleId=${new Types.ObjectId()}`).expect(200)).body.data.users).toHaveLength(0);
});

it('rejects with a 500 character limit, preserves instruction and exposes handler/reason', async () => {
  const reject = (reason:string) => request(app).post(`/api/v1/staff/content/${entryId}/reject`).set('Authorization',`Bearer ${token}`).send({reason});
  await reject('x'.repeat(501)).expect(400);
  await reject('   ').expect(400);
  await reject('Needs clearer video').expect(200);
  const detail = (await get('/staff/content/'+entryId).expect(200)).body.data;
  expect(detail.instructionText).toBe('Instruction preserved');
  expect(detail.notes).toBe('Needs clearer video');
  expect(detail.rejectionReason).toBe('Needs clearer video');
  expect(detail.lastModifiedBy.displayName).toBe('F3 QA');
  expect(detail.contentReview.reviewedBy.displayName).toBe('F3 QA');
  expect(detail.contentReview.reviewedAt).toBeTruthy();
  await reject('Stale decision').expect(409);
  await request(app).patch(`/api/v1/staff/content/${entryId}`).set('Authorization',`Bearer ${token}`).send({definition:'An edited definition'}).expect(200);
  await request(app).post(`/api/v1/staff/content/${entryId}/approve`).set('Authorization',`Bearer ${token}`).expect(200);
  await request(app).patch(`/api/v1/staff/content/${entryId}`).set('Authorization',`Bearer ${token}`).send({status:'ARCHIVED',rejectionReason:'Outdated video'}).expect(200);
  expect((await get('/staff/content/'+entryId).expect(200)).body.data.instructionText).toBe('Instruction preserved');
  const writer = await Role.create({name:'F3 writer',key:'F3_WRITER',permissions:['staff:access','dictionary:read','dictionary:write']});
  await User.updateOne({_id:userId},{$set:{role:'STAFF',customRoleId:writer._id}});
  await reject('Not authorized').expect(403);
  await User.updateOne({_id:userId},{$set:{role:'ADMIN'},$unset:{customRoleId:1}});
});

it('rolls back a failed reset, then returns all deletion counts and keeps login and other users intact', async () => {
  const owner = new Types.ObjectId(userId), foreign = new Types.ObjectId();
  await Favorite.create({userId:owner,entryId});
  await Conversation.create([{userId:owner,content:'own'},{userId:foreign,content:'foreign'}]);
  await SearchHistory.create({userId:owner,entryId});
  await NotificationDevice.collection.insertOne({userId:owner,token:'private-device-token'});
  const reset = () => request(app).delete('/api/v1/users/data').set('Authorization',`Bearer ${token}`).send({confirm:true});
  const fault = vi.spyOn(WordProgress.collection,'deleteMany').mockRejectedValueOnce(new Error('F3 controlled failure'));
  await reset().expect(500); fault.mockRestore();
  expect(await Favorite.countDocuments({userId:owner})).toBe(1);
  expect(await Conversation.countDocuments({userId:owner})).toBe(1);
  expect(await UserSettings.countDocuments({userId:owner})).toBe(1);
  const deleted = (await reset().expect(200)).body.data.deleted;
  expect(deleted).toMatchObject({favorites:1,conversations:1,searchHistory:1,settings:1,topicEnrollments:1,wordProgress:1,notificationDevices:1});
  expect(await Conversation.countDocuments({userId:foreign})).toBe(1);
  expect(await WordProgress.countDocuments({userId:owner})).toBe(0);
  await get('/auth/me').expect(200);
});
