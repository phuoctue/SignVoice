import {afterAll, beforeAll, expect, it, vi} from 'vitest';
import mongoose, {Connection} from 'mongoose';
import {createProdIndexes, loadIndexModels, runProdIndexScript, validateProdIndexEnvironment} from '../scripts/create-prod-indexes';
import {ensureSentenceIndexes} from '../src/services/sentence-indexes.service';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, unlinkSync, rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {SUBPROCESS_TEST_TIMEOUT_MS, SUBPROCESS_TIMEOUT_MS} from './load-tolerance';
// Cold tsx/PowerShell children are slow only when the machine is busy; the timeout is a hang guard.
vi.setConfig({testTimeout: SUBPROCESS_TEST_TIMEOUT_MS});

const uri = 'mongodb+srv://fixture:fixture-password@cluster0.mkxvifd.mongodb.net/signvoice';
const output: string[] = [];
let connection: Connection;
const fixtureDirectory = mkdtempSync(path.join(tmpdir(), 'idx1-env-'));
const fixtureFile = path.join(fixtureDirectory, 'private-fixture-path.env');
writeFileSync(fixtureFile, `NODE_ENV=development\nPUBLIC_ORIGIN=http://localhost:3000\nMONGODB_URI=${uri}\n`);
const log = (line: string) => output.push(line);
beforeAll(async () => {
  connection = await mongoose.createConnection(process.env.MONGODB_URI!, {autoCreate: false, autoIndex: false}).asPromise();
});
afterAll(async () => {
  await connection?.close();
  unlinkSync(fixtureFile);
  rmdirSync(fixtureDirectory);
});

it('defaults to a plan and requires explicit confirmation for writes', () => {
  expect(validateProdIndexEnvironment({MONGODB_URI: uri}, [])).toEqual({apply: false});
  expect(validateProdIndexEnvironment({MONGODB_URI: uri}, ['--dry-run'])).toEqual({apply: false});
  expect(() => validateProdIndexEnvironment({MONGODB_URI: uri}, ['--apply'])).toThrow(/confirm/);
  expect(validateProdIndexEnvironment({MONGODB_URI: uri}, ['--apply', '--confirm', 'signvoice'])).toEqual({apply: true});
});

it.each([undefined, 'development', 'production'])('accepts local-run NODE_ENV %s with the pinned production target', NODE_ENV => {
  const source = {MONGODB_URI: uri, NODE_ENV, PUBLIC_ORIGIN: 'http://localhost:3000'};
  expect(validateProdIndexEnvironment(source, ['--apply', '--confirm', 'signvoice'])).toEqual({apply: true});
});

it.each(['absolute', 'relative'])('runs the offline CLI with an explicit %s env file', kind => {
  const file = kind === 'absolute' ? fixtureFile : path.relative(process.cwd(), fixtureFile);
  const result = spawnSync(process.execPath, ['--require', 'tsx/cjs', '--', 'scripts/create-prod-indexes.ts',
    '--env-file', file, '--dry-run'], {encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS});
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Production indexes: dry-run');
  expect(result.stdout).toContain('learning_word_progress learning_review_due planned');
  expect(result.stdout + result.stderr).not.toMatch(/fixture|mongodb|:\/\//);
});

it('refuses a missing explicit env file with no path or credentials in output', () => {
  const result = spawnSync(process.execPath, ['--require', 'tsx/cjs', '--', 'scripts/create-prod-indexes.ts',
    '--env-file', path.join(fixtureDirectory, 'private-missing.env'), '--dry-run'], {encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS});
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('env file');
  expect(result.stdout + result.stderr).not.toMatch(/private-|idx1-env-|fixture|mongodb|:\/\//);
});

it.each([
  {MONGODB_URI: undefined}, {DEPLOY_TARGET: 'render-test'},
  {SIGNVOICE_LOCAL_ATLAS: 'true'}, {PROD_ATLAS_CLUSTER_HOST: 'cluster0.nxr34vk.mongodb.net'},
  {TEST_ATLAS_CLUSTER_HOST: 'cluster0.mkxvifd.mongodb.net'},
])('rejects missing target and conflicting deployment configuration', overrides => {
  expect(() => validateProdIndexEnvironment({MONGODB_URI: uri, ...overrides}, [])).toThrow(/target/);
});

it.each([
  uri.replace('mkxvifd', 'nxr34vk'), uri.replace('/signvoice', '/signvoice_test'),
  uri.replace('/signvoice', '/other'), uri + '?dbName=signvoice_test', uri + '?tls=false',
  uri + '?proxyHost=localhost', uri + '?authSource=signvoice_test', 'mongodb://127.0.0.1/signvoice',
  'mongodb+srv://fixture:fixture-password@other.mongodb.net/signvoice', 'invalid-fixture-password',
])('refuses unsafe targets without exposing connection details', target => {
  let message = '';
  try {validateProdIndexEnvironment({MONGODB_URI: target}, ['--apply', '--confirm', 'signvoice']);}
  catch (error) {message = (error as Error).message;}
  expect(message).toMatch(/target/);
  expect(message).not.toMatch(/fixture|mongodb|:\/\//);
});

it.each([
  ['--confirm', 'other'], ['--apply', '--confirm', 'other'],
  ['--apply', '--dry-run', '--confirm', 'signvoice'], ['--unknown'], ['--confirm'],
  ['--env-file'], ['--env-file', '--dry-run'], ['--env-file', fixtureFile, '--env-file', fixtureFile],
])('rejects invalid arguments', (...args) => {
  expect(() => validateProdIndexEnvironment({MONGODB_URI: uri}, args)).toThrow();
});

it('runs the default command offline and never prints its URI or credentials', async () => {
  const lines: string[] = [];
  expect(await runProdIndexScript({MONGODB_URI: uri}, [], line => lines.push(line))).toBe(0);
  expect(lines[0]).toContain('dry-run');
  expect(lines.at(-1)).toContain('plan only');
  expect(lines.join('\n')).not.toMatch(/mongodb|fixture|:\/\//);
  await expect(runProdIndexScript({MONGODB_URI: uri}, ['--apply'], log)).rejects.toThrow(/confirm/);
});

it('dry-run creates no collections, including models with explicit automatic DDL settings', async () => {
  expect(loadIndexModels(connection).length).toBeGreaterThan(35);
  expect(await createProdIndexes(connection, false, log)).toBe(0);
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(await connection.db!.listCollections().toArray()).toEqual([]);
  expect(output.join('\n')).toContain('learning_word_progress learning_review_due planned');
  expect(output.join('\n')).toContain('learning_review_quizzes draft_review_queue_scope planned');
  expect(output.join('\n')).not.toMatch(/mongodb|fixture-password|:\/\//);
});

it('confirmed provisioning creates all declared indexes and is idempotent', async () => {
  output.length = 0;
  expect(await createProdIndexes(connection, true, log)).toBe(0);
  expect(output.some(line => line.endsWith(' created'))).toBe(true);
  const models = loadIndexModels(connection);
  const before = new Map();
  for (const model of models) {
    const indexes = await model.collection.indexes();
    before.set(model.collection.name, indexes);
    expect(indexes.length).toBe(model.schema.indexes().length + 1);
  }
  for (const [collection, names] of [
    ['learning_word_progress', ['learning_review_due', 'admin_learning_stage_user', 'admin_learning_topic_stage_user', 'admin_learning_camera_attempted']],
    ['learning_events', ['admin_learning_events_recent', 'admin_learning_topic_attempts']],
    ['learning_review_quizzes', ['draft_review_queue_scope']],
    ['reward_grants', ['userId_1_definitionId_1_period_1']],
    ['sentence_progress', ['userId_1_unitId_1_contentVersion_1']],
    ['sentence_exercises', ['review_day_sentence_budget']],
  ] as const) {
    expect(before.get(collection).map((index: {name: string}) => index.name)).toEqual(expect.arrayContaining([...names]));
  }
  expect((await connection.collection('learning_review_quizzes').indexes()).find(index => index.name === 'draft_review_queue_scope')).toMatchObject({
    unique: true, partialFilterExpression: {status: 'DRAFT', reviewScope: {$exists: true}},
  });
  await expect(ensureSentenceIndexes({connection})).resolves.toBeUndefined();
  const grants = connection.collection('reward_grants');
  const grant = {userId: new mongoose.Types.ObjectId(), definitionId: new mongoose.Types.ObjectId(), period: 'fixture'};
  await grants.insertOne(grant);
  await expect(grants.insertOne({...grant, _id: new mongoose.Types.ObjectId()})).rejects.toMatchObject({code: 11000});
  output.length = 0;
  expect(await createProdIndexes(connection, true, log)).toBe(0);
  expect(output.filter(line => / created$| conflict/.test(line))).toEqual([]);
  for (const model of models) expect(await model.collection.indexes()).toEqual(before.get(model.collection.name));
});

it('preserves conflicting definitions, duplicate data and the legacy learning index', async () => {
  // This connection is supplied only by the disposable loopback test harness.
  await connection.collection('users').dropIndex('oauth_email_unique');
  await connection.collection('users').insertMany([{email: 'duplicate-fixture'}, {email: 'duplicate-fixture'}]);
  await connection.collection('sentence_progress').dropIndex('userId_1_unitId_1_contentVersion_1');
  await connection.collection('sentence_progress').createIndex({userId: 1, unitId: 1, contentVersion: 1});
  await connection.collection('learning_review_quizzes').createIndex({userId: 1, topicId: 1}, {
    name: 'userId_1_topicId_1', unique: true, partialFilterExpression: {status: 'DRAFT'},
  });
  output.length = 0;
  expect(await createProdIndexes(connection, true, log)).toBeGreaterThan(0);
  const text = output.join('\n');
  expect(text).toContain('users oauth_email_unique conflict DUPLICATE_DATA');
  expect(text).toContain('sentence_progress userId_1_unitId_1_contentVersion_1 conflict INDEX_SPEC');
  expect(text).toContain('learning_review_quizzes userId_1_topicId_1 conflict LEARNING_LEGACY_INDEX_REQUIRES_OWNER_MIGRATION');
  expect(text).not.toMatch(/duplicate-fixture|mongodb|fixture-password|:\/\//);
  expect(await connection.collection('users').countDocuments({email: 'duplicate-fixture'})).toBe(2);
  expect((await connection.collection('sentence_progress').indexes()).find(index => index.name === 'userId_1_unitId_1_contentVersion_1')?.unique).not.toBe(true);
  expect((await connection.collection('learning_review_quizzes').indexes()).some(index => index.name === 'userId_1_topicId_1')).toBe(true);
});
