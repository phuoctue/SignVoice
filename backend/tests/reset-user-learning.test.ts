import {afterAll, afterEach, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import mongoose from 'mongoose';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {parseResetArguments, resetUserLearning, validateResetEnvironment} from '../scripts/reset-user-learning';
import {SUBPROCESS_TEST_TIMEOUT_MS, SUBPROCESS_TIMEOUT_MS} from './load-tolerance';
// Cold tsx/PowerShell children are slow only when the machine is busy; the timeout is a hang guard.
vi.setConfig({testTimeout: SUBPROCESS_TEST_TIMEOUT_MS});

const userId = new mongoose.Types.ObjectId('6ac9a5a26cc3f4ac0dd51b8e');
const otherId = new mongoose.Types.ObjectId();
const email = 'admin@signvoice.com';
const learning = ['learning_enrollments', 'learning_word_progress', 'learning_events', 'learning_review_quizzes',
  'sentence_progress', 'sentence_exercises', 'learning_practice_sessions', 'scoringreports'];
const kept = ['user_settings', 'learning_personal_words', 'learning_sign_collections', 'learning_sign_notes',
  'favorites', 'notifications', 'reward_grants', 'reward_definitions', 'reward_vouchers'];
const prodUri = 'mongodb+srv://fixture:private@cluster0.mkxvifd.mongodb.net/signvoice';
const testHost = 'cluster0.fixture.mongodb.net';
const testUri = `mongodb+srv://fixture:private@${testHost}/signvoice_test`;
const args = ['--user-id', userId.toHexString(), '--email', email];
const now = new Date('2026-12-08T12:00:00Z');
let connection: mongoose.Connection;
let directory: string;
const lines: string[] = [];
const log = (line: string) => lines.push(line);
const apply = () => ({apply: true, backupDir: path.join(directory, 'backup'), includeRewards: false});

beforeAll(async () => {
  connection = await mongoose.createConnection(process.env.MONGODB_URI!, {autoCreate: false, autoIndex: false}).asPromise();
});
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'reset-learning-'));
  lines.length = 0;
  await connection.db!.dropDatabase();
  await connection.collection('users').insertMany([
    {_id: userId, email, accountType: 'LOCAL', isGuest: false, displayName: 'Owner'},
    {_id: otherId, email: 'other@example.com', accountType: 'GOOGLE', isGuest: false},
  ]);
  for (const name of [...learning, ...kept, 'reward_evaluations']) {
    await connection.collection(name).insertMany([userId, otherId].map(id => ({userId: id, createdAt: now,
      currentStreak: 12, timezone: 'Asia/Ho_Chi_Minh', evaluatedAt: now, carry: {days: 12},
      scanFrom: now, workOffset: 4, definitionAfter: otherId, nested: {entryId: otherId},
      rawDouble: new mongoose.mongo.BSON.Double(12), marker: name})));
  }
});
afterAll(async () => {await connection?.close();});
// Only disposable directories created by this test are removed.
afterEach(async () => {vi.restoreAllMocks(); await rm(directory, {recursive: true, force: true});});

it('dry-run reports every affected collection and leaves all documents unchanged', async () => {
  const report = await resetUserLearning(connection.db!, userId.toHexString(), email, {apply: false}, log);
  for (const name of learning) {
    expect(report[name]).toMatchObject({matched: 1, deleted: 0});
    expect(await connection.collection(name).countDocuments()).toBe(2);
    expect(lines.join('\n')).toContain(`${name}: matched=1`);
  }
  expect((await connection.collection('reward_evaluations').findOne({userId}))?.currentStreak).toBe(12);
  expect(await readdir(directory)).toEqual([]);
});

it('resets just one user, keeps personal data/rewards, backs up BSON and resets only streak checkpoints', async () => {
  const before = new Map();
  for (const name of ['users', ...kept]) before.set(name, await connection.collection(name).find().toArray());
  const report = await resetUserLearning(connection.db!, userId.toHexString(), email, apply(), log);
  for (const name of learning) {
    expect(report[name]).toMatchObject({matched: 1, deleted: 1});
    expect(await connection.collection(name).countDocuments({userId})).toBe(0);
    expect(await connection.collection(name).countDocuments({userId: otherId})).toBe(1);
  }
  for (const name of ['users', ...kept]) expect(await connection.collection(name).find().toArray()).toEqual(before.get(name));
  const evaluation = await connection.collection('reward_evaluations').findOne({userId});
  expect(evaluation).toMatchObject({currentStreak: 0, evaluatedAt: now, timezone: 'Asia/Ho_Chi_Minh'});
  for (const key of ['carry', 'scanFrom', 'workOffset', 'definitionAfter']) expect(evaluation).not.toHaveProperty(key);
  expect((await connection.collection('reward_evaluations').findOne({userId: otherId}))?.currentStreak).toBe(12);
  const raw = await readFile(path.join(apply().backupDir, 'backup.json'), 'utf8');
  const backup = mongoose.mongo.BSON.EJSON.parse(raw);
  expect(Object.keys(backup.collections).sort()).toEqual([...learning, 'reward_evaluations'].sort());
  for (const name of learning) {
    expect(backup.collections[name]).toHaveLength(1);
    expect(backup.collections[name][0]).toMatchObject({userId, createdAt: now, nested: {entryId: otherId}});
  }
  expect(backup.collections.reward_evaluations[0]).toMatchObject({currentStreak: 12, carry: {days: 12}});
  const restorable = mongoose.mongo.BSON.EJSON.parse(raw, {relaxed: false});
  expect(restorable.collections.learning_events[0].rawDouble).toBeInstanceOf(mongoose.mongo.BSON.Double);
  expect(raw).not.toMatch(/mongodb|private/);
  expect(lines.join('\n')).toMatch(/rollback.*backup.json/i);
  // Exercise the rollback hint against the disposable DB, including the evaluation update.
  for (const [name, rows] of Object.entries(restorable.collections) as [string, mongoose.mongo.Document[]][]) {
    for (const row of rows) await connection.collection(name).replaceOne({_id: row._id, userId}, row, {upsert: true});
    expect(await connection.collection(name).find({userId}, {promoteValues: false}).toArray()).toEqual(rows);
    expect(await connection.collection(name).countDocuments({userId: otherId})).toBe(1);
  }
});

it('include-rewards backs up and deletes grants/evaluations without modifying shared catalogues or the other user', async () => {
  await resetUserLearning(connection.db!, userId.toHexString(), email, {...apply(), includeRewards: true}, log);
  for (const name of ['reward_grants', 'reward_evaluations']) {
    expect(await connection.collection(name).countDocuments({userId})).toBe(0);
    expect(await connection.collection(name).countDocuments({userId: otherId})).toBe(1);
  }
  expect(await connection.collection('reward_definitions').countDocuments()).toBe(2);
  expect(await connection.collection('reward_vouchers').countDocuments()).toBe(2);
  const backup = mongoose.mongo.BSON.EJSON.parse(await readFile(path.join(apply().backupDir, 'backup.json'), 'utf8'));
  expect(backup.collections.reward_grants[0].userId).toEqual(userId);
});

it('is idempotent with a new backup directory and refuses reuse of a nonempty directory', async () => {
  await resetUserLearning(connection.db!, userId.toHexString(), email, apply(), log);
  const file = await readFile(path.join(apply().backupDir, 'backup.json'), 'utf8');
  await expect(resetUserLearning(connection.db!, userId.toHexString(), email, apply(), log)).rejects.toThrow(/backup/i);
  expect(await readFile(path.join(apply().backupDir, 'backup.json'), 'utf8')).toBe(file);
  const report = await resetUserLearning(connection.db!, userId.toHexString(), email,
    {...apply(), backupDir: path.join(directory, 'again')}, log);
  for (const name of learning) expect(report[name].deleted).toBe(0);
});

it.each(['wrong email', 'missing user', 'isGuest', 'accountType'])('refuses %s before backup or deletion', async kind => {
  if (kind === 'isGuest') await connection.collection('users').updateOne({_id: userId}, {$set: {isGuest: true}});
  if (kind === 'accountType') await connection.collection('users').updateOne({_id: userId}, {$set: {accountType: 'GUEST'}});
  await expect(resetUserLearning(connection.db!, kind === 'missing user' ? new mongoose.Types.ObjectId().toHexString() : userId.toHexString(),
    kind === 'wrong email' ? 'Admin@signvoice.com' : email, apply(), log)).rejects.toThrow();
  expect(await connection.collection('learning_events').countDocuments()).toBe(2);
  expect(await readdir(directory)).toEqual([]);
});

it('requires a writable backup before the first deletion', async () => {
  await writeFile(path.join(directory, 'file'), 'occupied');
  await expect(resetUserLearning(connection.db!, userId.toHexString(), email,
    {...apply(), backupDir: path.join(directory, 'file')}, log)).rejects.toThrow(/backup/i);
  await expect(resetUserLearning(connection.db!, userId.toHexString(), email, {apply: true}, log)).rejects.toThrow(/backup/i);
  expect(await connection.collection('learning_events').countDocuments()).toBe(2);
});

it('reports partial deletion counts and rollback after a write failure without leaking driver errors', async () => {
  const collection = connection.db!.collection('learning_word_progress');
  const prototype = Object.getPrototypeOf(collection);
  const original = prototype.deleteMany;
  vi.spyOn(prototype, 'deleteMany').mockImplementation(function(this: typeof collection, ...parameters: unknown[]) {
    if (this.collectionName === 'learning_word_progress') throw new Error(prodUri);
    return original.apply(this, parameters);
  });
  await expect(resetUserLearning(connection.db!, userId.toHexString(), email, apply(), log)).rejects.toThrow(/reset failed/i);
  expect(await connection.collection('learning_enrollments').countDocuments({userId})).toBe(0);
  expect(await connection.collection('learning_word_progress').countDocuments({userId})).toBe(1);
  expect(lines.join('\n')).toContain('deleted=1');
  expect(lines.join('\n')).toMatch(/rollback.*backup.json/i);
  expect(lines.join('\n')).not.toMatch(/mongodb|private/);
});

it('requires both identity arguments, exact database confirmation and rejects ambiguous flags', () => {
  expect(parseResetArguments(args).apply).toBe(false);
  expect(parseResetArguments([...args, '--apply', '--confirm', 'signvoice', '--backup-dir', 'backup']).apply).toBe(true);
  for (const invalid of [[], ['--user-id', userId.toHexString()], ['--email', email],
    [...args, '--apply'], [...args, '--apply', '--confirm', 'signvoice'],
    [...args, '--confirm', 'signvoice_test'], [...args, '--apply', '--dry-run'], [...args, '--user-id', userId.toHexString()],
    [...args, '--user-id', '--apply'], [...args, '--unknown'], ['--user-id', 'bad', '--email', email]]) {
    expect(() => parseResetArguments(invalid)).toThrow();
  }
});

it('pins prod/test hosts, databases, TLS and deployment settings before connecting', () => {
  expect(validateResetEnvironment({MONGODB_URI: prodUri}, args).database).toBe('signvoice');
  const testArgs = [...args, '--target', 'test'];
  const testSource = {MONGODB_URI: testUri, TEST_ATLAS_CLUSTER_HOST: testHost};
  expect(validateResetEnvironment(testSource, testArgs).database).toBe('signvoice_test');
  for (const source of [{MONGODB_URI: testUri}, {MONGODB_URI: prodUri.replace('/signvoice', '/wrong')},
    {MONGODB_URI: prodUri + '?tls=false'}, {MONGODB_URI: prodUri + '?proxyHost=evil'},
    {MONGODB_URI: prodUri + '?authSource=wrong'}, {MONGODB_URI: prodUri, DEPLOY_TARGET: 'render-test'},
    {MONGODB_URI: prodUri, TEST_ATLAS_CLUSTER_HOST: 'cluster0.mkxvifd.mongodb.net'},
    {MONGODB_URI: 'mongodb://127.0.0.1/signvoice'}]) expect(() => validateResetEnvironment(source, args)).toThrow();
  for (const source of [{MONGODB_URI: testUri}, {...testSource, TEST_ATLAS_CLUSTER_HOST: 'other.mongodb.net'},
    {...testSource, MONGODB_URI: prodUri, TEST_ATLAS_CLUSTER_HOST: 'cluster0.mkxvifd.mongodb.net'},
    {...testSource, MONGODB_URI: 'mongodb+srv://fixture:private@Cluster0.mkxvifd.mongodb.net/signvoice_test',
      TEST_ATLAS_CLUSTER_HOST: 'Cluster0.mkxvifd.mongodb.net'},
    {...testSource, MONGODB_URI: testUri + '?tls=false'}, {...testSource, MONGODB_URI: testUri + '?dbName=signvoice'},
    {...testSource, MONGODB_URI: testUri.replace('/signvoice_test', '/signvoice')},
    {...testSource, PROD_ATLAS_CLUSTER_HOST: testHost}, {...testSource, DEPLOY_TARGET: 'render-prod'},
    {...testSource, SIGNVOICE_LOCAL_ATLAS: 'true'}]) expect(() => validateResetEnvironment(source, testArgs)).toThrow();
});

it('CLI refuses an explicit unsafe env file without exposing paths, credentials or making a connection', async () => {
  const file = path.join(directory, 'private-fixture.env');
  await writeFile(file, `MONGODB_URI=${prodUri}?tls=false\n`);
  const result = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', '--', 'scripts/reset-user-learning.ts',
    ...args, '--env-file', file], {encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS});
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/refused/i);
  expect(result.stdout + result.stderr).not.toMatch(/mongodb|private|fixture|reset-learning-/);
});
