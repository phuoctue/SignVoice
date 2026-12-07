import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import request from 'supertest';
import express from 'express';
import {once} from 'node:events';
import type {Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {createNextPublicProxy} from '../src/next-public-proxy';
import {User} from '../src/models/User.model';
import {RewardDefinition, RewardGrant, avatarKeys, frameStyles, rewardKinds} from '../src/models/Reward.model';
import {grantReward, seedRewards} from '../src/services/rewards.service';
import {fillRewardMessage, rewardSeedCatalog, tierFor, validateRewardCatalog} from '../src/services/reward-catalog';

// Models auto-create collections at import time; connect before any test so that never waits on a late connection.
beforeAll(async () => {await connectDatabase();}, 120000);
afterAll(disconnectDatabase);

describe('catalogue v2 (pure)', () => {
  const catalog = rewardSeedCatalog();
  it('has unique evocative names, unique messages with placeholders, badge icons and no emoji', () => {
    expect(validateRewardCatalog(catalog)).toEqual([]);
    expect(catalog.filter(entry => /^Huy hiệu |^Danh hiệu |^Ảnh đại diện /.test(entry.name))).toEqual([]);
  });
  it('keeps every legacy seedKey so existing rows and grants stay linked', () => {
    const keys = new Set(catalog.map(entry => entry.seedKey));
    for (const threshold of [3, 7, 14, 21, 30, 45, 60, 100, 150, 200, 250, 300, 365])
      for (const kind of ['BADGE', 'TITLE', 'AVATAR_FRAME', 'AVATAR_PICTURE']) expect(keys.has(`${kind}:${threshold}`)).toBe(true);
    for (const key of ['PICTURE:DAILY_GOAL:1', 'PICTURE:WEEKLY_GOAL:1', 'PICTURE:FIRST_LESSON:1', 'PICTURE:TOPIC_COMPLETED:1', 'PICTURE:WORDS_REMEMBERED:1000', 'PICTURE:STREAK_DAYS:365:LEGEND'])
      expect(keys.has(key)).toBe(true);
    expect(catalog.some(entry => entry.seedKey.startsWith('GOAL:') || entry.name.startsWith('Nhớ '))).toBe(false);
  });
  it('uses all 16 frame styles, all 24 avatars once, and icon ranges that follow the tier', () => {
    expect(new Set(catalog.filter(entry => entry.kind === 'AVATAR_FRAME').map(entry => entry.frameStyle))).toEqual(new Set(frameStyles));
    expect(frameStyles).toHaveLength(16);
    expect(catalog.filter(entry => entry.kind === 'AVATAR_PICTURE').map(entry => avatarKeys[entry.avatarIndex!]).sort()).toEqual([...avatarKeys].sort());
    const base = {COMMON: 0, RARE: 6, EPIC: 12, LEGEND: 18};
    for (const entry of catalog.filter(item => item.kind === 'BADGE' || item.kind === 'TITLE')) {
      const number = Number(entry.icon.slice(6));
      expect(number).toBeGreaterThan(base[entry.tier]); expect(number).toBeLessThanOrEqual(base[entry.tier] + 6);
    }
  });
  it('names frames and pictures after the A1 art (manifest frame names, avatar titles)', async () => {
    const {readFileSync} = await import('node:fs'), {resolve} = await import('node:path');
    let manifest: {frames: {key: string; name: string}[]} | undefined;
    try {manifest = JSON.parse(readFileSync(resolve('../apps/website/public/rewards/manifest.json'), 'utf8'));} catch {/* art not in this checkout */}
    const names = new Map(catalog.filter(entry => entry.kind === 'AVATAR_FRAME').map(entry => [entry.frameStyle!, entry.name]));
    expect(names.get('wings')).toBe('Đôi Cánh Thiên Thần'); expect(names.get('bronze')).toBe('Viền Đồng Cổ Điển');
    for (const frame of manifest?.frames ?? []) expect(names.get(frame.key)).toBe(frame.name);
    const pictures = new Map(catalog.filter(entry => entry.kind === 'AVATAR_PICTURE').map(entry => [avatarKeys[entry.avatarIndex!], entry.name]));
    expect(pictures.get('avatar-02')).toBe('Cún Shiba Vui Vẻ'); expect(pictures.get('avatar-19')).toBe('Rồng Con Hoàng Kim');
  });
  it('derives the tier from the threshold ladder and substitutes placeholders', () => {
    expect([3, 7, 14, 45, 60, 200, 250, 365].map(days => tierFor('STREAK_DAYS', days))).toEqual(['COMMON', 'COMMON', 'RARE', 'RARE', 'EPIC', 'EPIC', 'LEGEND', 'LEGEND']);
    expect([tierFor('FIRST_LESSON', 1), tierFor('TOPIC_COMPLETED', 1), tierFor('WORDS_REMEMBERED', 1000)]).toEqual(['COMMON', 'RARE', 'LEGEND']);
    expect(fillRewardMessage('{ten} nhận {phan_thuong} sau {ngay} ngày', {ten: 'An', ngay: 7, phan_thuong: 'Tuần lửa'})).toBe('An nhận Tuần lửa sau 7 ngày');
  });
  it('rejects bad names and messages in the validator', () => {
    const [first] = catalog;
    expect(validateRewardCatalog([{...first, name: 'Danh hiệu Tuần 1'}])).toEqual(expect.arrayContaining([expect.stringContaining('tiền tố')]));
    expect(validateRewardCatalog([first, {...first, seedKey: 'X'}]).join()).toContain('tên trùng');
    expect(validateRewardCatalog([{...first, name: 'x'.repeat(29)}]).join()).toContain('dài quá');
    expect(validateRewardCatalog([{...first, message: 'Chúc mừng!'}]).join()).toContain('thiếu {ten}');
    expect(rewardKinds).toContain('GOAL');
  });
});

describe('/rewards/ ingress allow-list', () => {
  it('serves exactly the 24 badges and 16 frame SVGs, GET/HEAD only', async () => {
    const site = express(); site.use((req, res) => {res.type('image/svg+xml').send(`<svg xmlns="http://www.w3.org/2000/svg"><!-- ${req.path} --></svg>`);});
    const upstream: Server = site.listen(0, '127.0.0.1'); await once(upstream, 'listening');
    const ingress = express(); ingress.use(createNextPublicProxy(new URL(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`), []));
    try {
      for (let n = 1; n <= 24; n++) {
        const path = `/rewards/badges/badge-${String(n).padStart(2, '0')}.svg`;
        await request(ingress).get(path).expect(200).expect('Content-Type', /image\/svg\+xml/);
      }
      for (const style of frameStyles) {
        await request(ingress).get(`/rewards/frames/${style}.svg`).expect(200).expect('Content-Type', /image\/svg\+xml/);
        await request(ingress).head(`/rewards/frames/${style}.svg`).expect(200);
      }
      for (const path of ['/rewards/badges/badge-00.svg', '/rewards/badges/badge-25.svg', '/rewards/badges/badge-1.svg', '/rewards/frames/unknown.svg', '/rewards/frames/gold.png',
        '/rewards/manifest.json', '/rewards/badges/../frames/gold.svg', '/rewards/frames/nested/gold.svg', '/rewards/'])
        await request(ingress).get(path).expect(404);
      await request(ingress).post('/rewards/frames/gold.svg').expect(405);
    } finally {await new Promise<void>(resolve => upstream.close(() => resolve()));}
  });
});

describe('catalogue upgrade, GOAL removal and celebration feed', () => {
  let app: Awaited<ReturnType<typeof createApp>>, admin: string, learner: string, userId: Types.ObjectId;
  const root = '/api/v1/admin/rewards';
  beforeAll(async () => {
    app = await createApp();
    for (const name of ['admin', 'learner']) {
      const data = (await request(app).post('/api/v1/auth/register').send({email: `q1-${name}@example.test`, password: 'Learning2026!', displayName: `Q1 ${name}`}).expect(201)).body.data;
      if (name === 'admin') {admin = `Bearer ${data.tokens.accessToken}`; await User.updateOne({_id: data.user.id}, {$set: {role: 'ADMIN'}});}
      else {learner = `Bearer ${data.tokens.accessToken}`; userId = new Types.ObjectId(data.user.id);}
    }
    await Promise.all([RewardDefinition.init(), RewardGrant.init()]);
  }, 120000);
  beforeEach(async () => {await RewardGrant.deleteMany({}); await RewardDefinition.deleteMany({});});

  it('renames legacy rows, keeps admin edits and grants, and is idempotent', async () => {
    await RewardDefinition.create([
      {seedKey: 'BADGE:7', name: 'Huy hiệu Tuần 1', kind: 'BADGE', icon: '🔥', message: 'cũ', criteria: {type: 'STREAK_DAYS', threshold: 7}},
      {seedKey: 'TITLE:7', name: 'Danh hiệu Tuần 1', kind: 'TITLE', icon: '🔥', message: 'cũ', criteria: {type: 'STREAK_DAYS', threshold: 7}, editedByAdmin: true},
      {seedKey: 'BADGE:3', name: 'Tên do quản trị', kind: 'BADGE', message: 'cũ', criteria: {type: 'STREAK_DAYS', threshold: 3}, active: false},
      {seedKey: 'AVATAR_FRAME:250', name: 'Khung Rực rỡ', kind: 'AVATAR_FRAME', frameStyle: 'rainbow', icon: '🌈', criteria: {type: 'STREAK_DAYS', threshold: 250}},
    ]);
    const legacy = (await RewardDefinition.findOne({seedKey: 'BADGE:7'}))!;
    const grant = (await grantReward(userId, legacy._id, {days: 7, startDate: '2026-12-01'}))!;
    await seedRewards(); await seedRewards();
    expect(await RewardDefinition.findOne({seedKey: 'BADGE:7'}).lean()).toMatchObject({name: 'Tuần lửa', tier: 'COMMON', grantedCount: 1, active: true});
    expect((await RewardDefinition.findOne({seedKey: 'BADGE:7'}))!.icon).toMatch(/^badge-0[1-6]$/);
    expect(await RewardDefinition.findOne({seedKey: 'TITLE:7'}).lean()).toMatchObject({name: 'Danh hiệu Tuần 1', message: 'cũ'});
    expect(await RewardDefinition.findOne({seedKey: 'BADGE:3'}).lean()).toMatchObject({name: 'Tên do quản trị', active: false, message: 'cũ'});
    expect(await RewardDefinition.findOne({seedKey: 'AVATAR_FRAME:250'}).lean()).toMatchObject({name: 'Đôi Cánh Thiên Thần', frameStyle: 'wings', icon: '🌈'});
    expect(await RewardGrant.findById(grant._id).lean()).toMatchObject({name: 'Huy hiệu Tuần 1', status: 'GRANTED'});
    const count = await RewardDefinition.countDocuments(); await seedRewards(); expect(await RewardDefinition.countDocuments()).toBe(count);
  });
  it('seeds a fresh database with unique names, tiers and messages on every definition', async () => {
    await seedRewards();
    const items = await RewardDefinition.find().lean();
    expect(items).toHaveLength(rewardSeedCatalog().length);
    expect(new Set(items.map(item => item.name)).size).toBe(items.length);
    expect(items.every(item => item.tier && item.message && !/^(Danh hiệu|Huy hiệu) /.test(item.name))).toBe(true);
    expect(items.some(item => item.kind === 'GOAL')).toBe(false);
  });
  it('archives GOAL definitions, hides them, keeps grants and refuses to create new ones', async () => {
    const goal = await RewardDefinition.create({name: 'Nhớ 10 từ', kind: 'GOAL', message: 'Chúc mừng {ten}!', criteria: {type: 'WORDS_REMEMBERED', threshold: 10}, seedKey: 'GOAL:WORDS_REMEMBERED:10'});
    const grant = (await grantReward(userId, goal._id, {days: 10, startDate: '2026-12-01'}, new Date(), undefined, undefined, 'WORDS_REMEMBERED'))!;
    await seedRewards();
    expect((await RewardDefinition.findById(goal._id))).toMatchObject({active: false, archivedAt: expect.any(Date)});
    expect(await grantReward(userId, goal._id, {days: 99, startDate: '2026-12-02'}, new Date(), {actor: new Types.ObjectId(), reason: 'thử'})).toBeNull();
    const listed = (await request(app).get(root).set('Authorization', admin).expect(200)).body.data.items;
    expect(listed.some((item: {kind: string}) => item.kind === 'GOAL')).toBe(false);
    expect((await request(app).get(`${root}?kind=GOAL`).set('Authorization', admin).expect(200)).body.data.items).toHaveLength(0);
    const summary = (await request(app).get('/api/v1/rewards').set('Authorization', learner).expect(200)).body.data;
    expect(summary.catalog.some((item: {kind: string}) => item.kind === 'GOAL')).toBe(false);
    expect(summary.grants.map((item: {_id: string}) => item._id)).toContain(String(grant._id));
    await request(app).post(root).set('Authorization', admin).send({name: 'Mục tiêu mới', kind: 'GOAL', criteria: {type: 'WORDS_REMEMBERED', threshold: 5}}).expect(400);
  });
  it('accepts the new frame styles and tier, defaults the tier and flags admin edits', async () => {
    const body = {name: 'Khung thử', kind: 'AVATAR_FRAME', frameStyle: 'phoenix', criteria: {type: 'STREAK_DAYS', threshold: 120}};
    const created = (await request(app).post(root).set('Authorization', admin).send(body).expect(201)).body.data;
    expect(created).toMatchObject({frameStyle: 'phoenix', tier: 'EPIC'});
    await request(app).post(root).set('Authorization', admin).send({...body, name: 'Khung hỏng', frameStyle: 'plasma'}).expect(400);
    await request(app).patch(`${root}/${created._id}`).set('Authorization', admin).send({active: false}).expect(200);
    expect((await RewardDefinition.findById(created._id))!.editedByAdmin).toBe(false);
    const edited = (await request(app).patch(`${root}/${created._id}`).set('Authorization', admin).send({...body, frameStyle: 'dragon', tier: 'LEGEND'}).expect(200)).body.data;
    expect(edited).toMatchObject({frameStyle: 'dragon', tier: 'LEGEND', editedByAdmin: true});
  });
  it('lists granted-but-unseen rewards with substituted message and tier, and marks them seen', async () => {
    await seedRewards();
    const definition = (await RewardDefinition.findOne({seedKey: 'BADGE:7'}))!;
    const grant = (await grantReward(userId, definition._id, {days: 7, startDate: '2026-12-01'}))!;
    const old = await RewardDefinition.create({name: 'Cũ', kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 3}});
    await RewardGrant.create({userId, definitionId: old._id, period: 'once', name: 'Cũ', kind: 'BADGE', streakDays: 3, grantedAt: new Date(Date.now() - 30 * 86400000)});
    const feed = (await request(app).get('/api/v1/rewards/unseen').set('Authorization', learner).expect(200)).body.data.items;
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({_id: String(grant._id), name: 'Tuần lửa', kind: 'BADGE', tier: 'COMMON', unseen: true});
    expect(feed[0].message).toContain('Q1 learner'); expect(feed[0].message).toContain('Tuần lửa'); expect(feed[0].message).not.toContain('{');
    const summary = (await request(app).get('/api/v1/rewards').set('Authorization', learner).expect(200)).body.data;
    expect(summary.grants.find((item: {_id: string}) => item._id === String(grant._id))).toMatchObject({unseen: true, tier: 'COMMON'});
    await request(app).post(`/api/v1/rewards/${grant._id}/seen`).set('Authorization', learner).send({}).expect(200);
    expect((await request(app).get('/api/v1/rewards/unseen').set('Authorization', learner).expect(200)).body.data.items).toHaveLength(0);
    await request(app).get('/api/v1/rewards/unseen').expect(401);
    expect((await request(app).post('/api/v1/rewards/seen-all').set('Authorization', learner).send({}).expect(200)).body.data.seen).toBe(1);
  });
  it('shows the current catalogue name on grants snapshotted before the upgrade', async () => {
    const legacy = await RewardDefinition.create({seedKey: 'AVATAR_FRAME:250', name: 'Khung Rực rỡ', kind: 'AVATAR_FRAME', frameStyle: 'rainbow', criteria: {type: 'STREAK_DAYS', threshold: 250}});
    const grant = (await grantReward(userId, legacy._id, {days: 250, startDate: '2026-01-01'}))!;
    await seedRewards();
    await request(app).post(`/api/v1/rewards/${grant._id}/equip`).set('Authorization', learner).send({equipped: true}).expect(200);
    const [item] = (await request(app).get('/api/v1/rewards/equipment').set('Authorization', learner).expect(200)).body.data.items;
    expect(item).toMatchObject({name: 'Đôi Cánh Thiên Thần', frameStyle: 'wings', tier: 'LEGEND'});
    expect(await RewardGrant.findById(grant._id).lean()).toMatchObject({name: 'Khung Rực rỡ', frameStyle: 'rainbow'});
  });
  it('enriches admin grant history in batched queries without leaking secrets', async () => {
    await seedRewards();
    const definition = (await RewardDefinition.findOne({seedKey: 'AVATAR_FRAME:250'}))!;
    const other = await User.create({email: 'q1-gone@example.test', passwordHash: 'secret-hash', displayName: 'Người đã đi', role: 'USER', status: 'ACTIVE'});
    const adminUser = (await User.findOne({email: 'q1-admin@example.test'}))!;
    const manual = (await grantReward(other._id, definition._id, {days: 0, startDate: '2026-12-01'}, new Date(), {actor: adminUser._id, reason: 'Thưởng sự kiện'}))!;
    const auto = (await grantReward(userId, (await RewardDefinition.findOne({seedKey: 'BADGE:7'}))!._id, {days: 7, startDate: '2026-12-01'}))!;
    const legacy = (await grantReward(userId, definition._id, {days: 0, startDate: '2026-12-01'}, new Date(), {actor: adminUser._id, reason: 'Cũ'}))!;
    await RewardGrant.updateOne({_id: legacy._id}, {$unset: {grantedBy: 1}});
    const fetch = async (query = '') => (await request(app).get(`${root}/grants${query}`).set('Authorization', admin).expect(200)).body.data;
    let data = await fetch();
    const row = (id: Types.ObjectId) => data.items.find((item: {_id: string}) => item._id === String(id));
    expect(row(manual._id)).toMatchObject({userId: String(other._id), status: 'GRANTED', reason: 'Thưởng sự kiện', grantedBy: {displayName: 'Q1 admin'},
      learner: {id: String(other._id), displayName: 'Người đã đi', email: 'q1-gone@example.test'},
      reward: {id: String(definition._id), name: 'Đôi Cánh Thiên Thần', kind: 'AVATAR_FRAME', frameStyle: 'wings', tier: 'LEGEND'}});
    expect(row(auto._id)).toMatchObject({reason: null, grantedBy: null, reward: {name: 'Tuần lửa', kind: 'BADGE', tier: 'COMMON'}});
    expect(row(legacy._id)).toMatchObject({reason: 'Cũ', grantedBy: {displayName: 'Q1 admin'}});
    expect(JSON.stringify(data)).not.toMatch(/passwordHash|secret-hash|voucherCode/);
    expect(Object.keys(row(manual._id).learner).sort()).toEqual(['displayName', 'email', 'id']);
    await User.updateOne({_id: other._id}, {$set: {status: 'DELETED'}});
    data = await fetch(`?user=${other._id}`);
    expect(data.items[0].learner).toEqual({id: String(other._id), displayName: 'Tài khoản đã xóa', email: null});
    expect(JSON.stringify(data)).not.toContain('q1-gone@example.test');
    await User.deleteOne({_id: other._id});
    expect((await fetch(`?user=${other._id}`)).items[0].learner.displayName).toBe('Tài khoản đã xóa');
    expect((await fetch('?limit=2')).items).toHaveLength(2);
    expect((await fetch('?limit=2')).pageSize).toBe(2);
    await request(app).get(`${root}/grants?limit=51`).set('Authorization', admin).expect(400);
    await request(app).get(`${root}/grants`).expect(401);
    await request(app).get(`${root}/grants`).set('Authorization', learner).expect(403);
  });
});
