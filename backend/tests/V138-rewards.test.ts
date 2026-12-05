import {afterAll, beforeAll, beforeEach, expect, it} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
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
  for (const model of [RewardDefinition, RewardGrant, RewardEvaluation, LearningEvent]) await model.deleteMany({});
});
afterAll(disconnectDatabase);
it('seeds a stable year-long catalog without overwriting admin edits', async () => {
  await seedRewards();
  const count = await RewardDefinition.countDocuments(); expect(count).toBeGreaterThanOrEqual(25);
  expect(await RewardDefinition.distinct('criteria.threshold')).toEqual(expect.arrayContaining([3,7,14,21,30,45,60,100,150,200,250,300,365]));
  expect(await RewardDefinition.distinct('kind')).toEqual(expect.arrayContaining(['BADGE','TITLE','AVATAR_FRAME','AVATAR_PICTURE','GOAL']));
  await RewardDefinition.updateOne({seedKey:'BADGE:7'}, {$set:{name:'Tên quản trị',active:false}});
  await Promise.all([seedRewards(), seedRewards()]);
  expect(await RewardDefinition.countDocuments()).toBe(count);
  expect(await RewardDefinition.findOne({seedKey:'BADGE:7'}).lean()).toMatchObject({name:'Tên quản trị',active:false});
});
it('grants every eligible milestone in a jumped streak exactly once', async () => {
  await seedRewards();
  await LearningEvent.create(Array.from({length:45}, (_,i) => ({userId,entryId:new Types.ObjectId(),topicId:new Types.ObjectId(),topicName:'V138',kind:'SELF_RATED',createdAt:new Date(+now-i*86400000)})));
  await evaluateRewards(userId,now); await evaluateRewards(userId,now);
  expect(await RewardGrant.countDocuments({userId})).toBe(await RewardDefinition.countDocuments({'criteria.type':'STREAK_DAYS','criteria.threshold':{$lte:45}}));
});
it('validates ownership, kind and revoked status and keeps one item per equipment slot', async () => {
  const frame = await RewardDefinition.create({name:'Đồng',kind:'AVATAR_FRAME',frameStyle:'bronze',criteria:{type:'STREAK_DAYS',threshold:3}});
  const second = await RewardDefinition.create({name:'Vàng',kind:'AVATAR_FRAME',frameStyle:'gold',criteria:{type:'STREAK_DAYS',threshold:7}});
  const badge = await RewardDefinition.create({name:'Huy hiệu',kind:'BADGE',criteria:{type:'STREAK_DAYS',threshold:3}});
  const streak={days:7,startDate:'2026-11-29'};
  const firstGrant = (await grantReward(userId,frame._id,streak,now))!;
  const secondGrant = (await grantReward(userId,second._id,streak,now))!;
  const badgeGrant = (await grantReward(userId,badge._id,streak,now))!;
  await request(app).post(`/api/v1/rewards/${firstGrant._id}/equip`).set('Authorization',other).send({equipped:true}).expect(404);
  await request(app).post(`/api/v1/rewards/${badgeGrant._id}/equip`).set('Authorization',token).send({equipped:true}).expect(400);
  for (const grant of [firstGrant,secondGrant]) await request(app).post(`/api/v1/rewards/${grant._id}/equip`).set('Authorization',token).send({equipped:true}).expect(200);
  await request(app).post(`/api/v1/rewards/${secondGrant._id}/equip`).set('Authorization',token).send({equipped:true}).expect(200);
  await request(app).post(`/api/v1/rewards/${secondGrant._id}/equip`).set('Authorization',token).send({equipped:'yes'}).expect(400);
  let items=(await request(app).get('/api/v1/rewards/equipment').set('Authorization',token).expect(200)).body.data.items;
  expect(items).toHaveLength(1); expect(items[0]).toMatchObject({name:'Vàng',frameStyle:'gold'});
  await request(app).post(`/api/v1/rewards/${secondGrant._id}/equip`).set('Authorization',token).send({equipped:false}).expect(200);
  expect((await request(app).get('/api/v1/rewards/equipment').set('Authorization',token).expect(200)).body.data.items).toHaveLength(0);
  await RewardGrant.updateOne({_id:secondGrant._id},{$set:{status:'REVOKED'}});
  await request(app).post(`/api/v1/rewards/${secondGrant._id}/equip`).set('Authorization',token).send({equipped:true}).expect(404);
  items=(await request(app).get('/api/v1/rewards/equipment').set('Authorization',token).expect(200)).body.data.items;
  expect(items).toHaveLength(0);
});
