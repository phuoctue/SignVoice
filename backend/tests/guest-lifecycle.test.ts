import {legacyGuestResponse} from './guest-fixture';
import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import request from 'supertest';
import {randomBytes} from 'node:crypto';
import mongoose, {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User, AuthSession, UserSettings, Conversation} from '../src/models';
import {GuestTrial} from '../src/models/GuestTrial.model';
import * as authService from '../src/services/auth.service';
import {guestTrialStatus} from '../src/services/guest-retention.service';
import {hashToken} from '../src/utils/jwt.util';

let app: Awaited<ReturnType<typeof createApp>>;
const body = () => ({deviceKey: randomBytes(32).toString('hex'), requestKey: randomBytes(32).toString('hex'), expectedLastGrantAt: null as string | null});
const credentials = () => ({email: randomBytes(12).toString('hex') + '@example.test', password: 'Lifecycle2026!', displayName: 'Lifecycle'});
const events = () => mongoose.connection.collection('guest_lifecycle_outbox');
async function guest() {
  const a = (await legacyGuestResponse()).body.data;
  const status = await guestTrialStatus(new Types.ObjectId(a.user.id));
  return {...a, input: body(), version: status.dataVersion, grant: status.startedAt};
}
beforeAll(async () => {
  await connectDatabase();
  await Promise.all([User, AuthSession, UserSettings, Conversation, GuestTrial].map(model => model.init()));
  app = await createApp();
});
afterAll(async () => {await mongoose.connection.dropDatabase(); await disconnectDatabase();});




async function sessionId(a: any) {
  return (await AuthSession.findOne({tokenHash: hashToken(a.tokens.accessToken)}))!._id;
}
function latch() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => {release = resolve;});
  return {promise, release};
}
// Pause exactly one transaction after its original snapshot read and before any write.
function holdSnapshot() {
  const reached = latch(), resume = latch();
  let held = false;
  const read = User.findById;
  const spy = vi.spyOn(User, 'findById').mockImplementation((function(this: typeof User, ...args: any[]) {
    const query = Reflect.apply(read, this, args), exec = query.exec;
    query.exec = async function(...params: any[]) {
      const row = await Reflect.apply(exec, this, params);
      if (!held && query.getOptions().session?.inTransaction()) {
        held = true; reached.release(); await resume.promise;
      }
      return row;
    };
    return query;
  }) as typeof read);
  return {reached, resume, restore: () => spy.mockRestore()};
}


it('rejects conversion when dataVersion changes after the original request read', async () => {
  const a = await guest(), id = new Types.ObjectId(a.user.id), sid = await sessionId(a);
  const hold = holdSnapshot();
  const pending = authService.convertGuestToPermanent(id, credentials(), {}, false, sid).catch(error => error);
  try {
    await hold.reached.promise;
    await User.updateOne({_id: id}, {$inc: {dataVersion: 1}});
    hold.resume.release();
    expect(await pending).toMatchObject({statusCode: 409, code: 'GUEST_DATA_CHANGED'});
    expect(await User.exists({_id: id, isGuest: true})).not.toBeNull();
    expect(await events().countDocuments({kind: 'CONVERTED', 'payload.sameUserId': a.user.id})).toBe(0);
  } finally {hold.resume.release(); await pending; hold.restore();}
});

it('accepts the existing version-zero default for a legacy row without stored dataVersion on convert', async () => {
  const a = await guest();
  await User.collection.updateOne({_id: new Types.ObjectId(a.user.id)}, {$unset: {guestGrantedAt: '', guestTrialId: '', dataVersion: ''}});
  const status = await guestTrialStatus(new Types.ObjectId(a.user.id));
  expect(status).toMatchObject({dataState: 'legacy_unknown', dataVersion: 0});
  await request(app).post('/api/v1/auth/convert-guest').set('Authorization', 'Bearer ' + a.tokens.accessToken)
    .send(credentials()).expect(200);
});
