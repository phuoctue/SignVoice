import {afterAll, beforeAll, expect, it, vi} from 'vitest';
import mongoose from 'mongoose';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {checkDictionaryMedia, parseMediaArguments, validateProdMediaEnvironment, writeMediaReport} from '../scripts/check-prod-dictionary-media';
import {SUBPROCESS_TEST_TIMEOUT_MS, SUBPROCESS_TIMEOUT_MS} from './load-tolerance';
// Cold tsx/PowerShell children are slow only when the machine is busy; the timeout is a hang guard.
vi.setConfig({testTimeout: SUBPROCESS_TEST_TIMEOUT_MS});

const prodUri = 'mongodb+srv://fixture:private-password@cluster0.mkxvifd.mongodb.net/signvoice';
const video = `${'a'.repeat(64)}.mp4`;
const thumbnail = `${'a'.repeat(64)}-1.jpg`;
const image = `${'a'.repeat(64)}-2.jpg`;
const missing = `${'b'.repeat(64)}.mp4`;
const url = (name: string) => `http://localhost:3000/sign-media/${name}`;
const client = new mongoose.mongo.MongoClient(process.env.MONGODB_URI!, {monitorCommands: true});
const commands: {name: string; command: Record<string, unknown>}[] = [];
let directory: string;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'dict1-'));
  await Promise.all([video, thumbnail, image].map(name => writeFile(path.join(directory, name), 'fixture')));
  await client.connect();
  client.on('commandStarted', event => commands.push({name: event.commandName, command: event.command}));
});
afterAll(async () => {
  await client.close();
  // Only remove the exact directory returned by mkdtemp, never a computed parent.
  if (directory) await rm(directory, {recursive: true, force: true});
});

it('pins the production target without DNS and accepts only report arguments', () => {
  expect(validateProdMediaEnvironment({MONGODB_URI: prodUri})).toBeUndefined();
  expect(parseMediaArguments(['--env-file', 'private.env', '--media-dir', 'media', '--out', 'report.json']))
    .toEqual({envFile: 'private.env', mediaDir: 'media', out: 'report.json'});
});

it.each([
  prodUri.replace('mkxvifd', 'nxr34vk'), prodUri.replace('/signvoice', '/signvoice_test'),
  prodUri + '?dbName=signvoice_test', prodUri + '?tls=false', prodUri + '?proxyHost=localhost',
  prodUri + '?authSource=signvoice_test', prodUri + '?w=1&w=2', prodUri + '#private',
  'mongodb://127.0.0.1/signvoice', 'private-invalid', undefined,
])('rejects unsafe production targets with sanitized errors', uri => {
  expect(() => validateProdMediaEnvironment({MONGODB_URI: uri})).toThrow(/target refused/);
  try {validateProdMediaEnvironment({MONGODB_URI: uri});} catch (error) {
    expect(String(error)).not.toMatch(/private|mongodb|:\/\//);
  }
});

it.each([
  {DEPLOY_TARGET: 'render-test'}, {SIGNVOICE_LOCAL_ATLAS: 'true'},
  {PROD_ATLAS_CLUSTER_HOST: 'other.mongodb.net'}, {TEST_ATLAS_CLUSTER_HOST: 'cluster0.mkxvifd.mongodb.net'},
])('refuses conflicting environment configuration', override => {
  expect(() => validateProdMediaEnvironment({MONGODB_URI: prodUri, ...override})).toThrow();
});

it.each([[], ['--out'], ['--out', '--media-dir'], ['--apply'], ['--unknown'],
  ['--out', 'a', '--out', 'b'], ['--out', 'a', '--env-file'], ['--out', 'a', 'constructor', 'b']])('rejects invalid arguments', (...args) => {
  expect(() => parseMediaArguments(args)).toThrow();
});

it('reads projected batches, counts every status/source and writes a URI-free bounded report without DB mutations', async () => {
  const collection = client.db().collection('dictionary_entries');
  await collection.insertMany([
    {word: 'đủ', status: 'PUBLISHED', contentSource: 'HUMAN', videoUrl: url(video), thumbnailUrl: url(thumbnail), imageUrls: [url(image)], secret: 'never-project'},
    {word: 'nháp', status: 'DRAFT', contentSource: 'AI_DRAFT', videoUrl: `/sign-media/${video}`, referenceMissing: true},
    {word: 'lưu trữ', status: 'ARCHIVED', videoUrl: url(missing), thumbnailUrl: url('c'.repeat(64) + '.jpg'), imageUrls: [url('d'.repeat(64) + '-1.jpg')]},
    ...Array.from({length: 55}, (_, index) => ({word: `thiếu ${index}`, status: 'PUBLISHED', contentSource: 'AI_DRAFT', videoUrl: url(missing)})),
  ]);
  const before = await collection.find().toArray();
  const indexes = await collection.indexes();
  commands.length = 0;
  const report = await checkDictionaryMedia(client.db(), directory);
  expect(report).toMatchObject({total: 58, published: 56, others: 2, allMediaPresent: 2,
    status: {PUBLISHED: 56, DRAFT: 1, ARCHIVED: 1},
    contentSource: {HUMAN: 1, AI_DRAFT: 56, UNSET: 1}, referenceMissing: 1,
    missingVideo: {entries: 56, references: 56}, missingThumbnail: {entries: 1, references: 1},
    missingImages: {entries: 1, references: 1}, publishedMissingVideo: {entries: 55}});
  expect(report.missingVideo.words).toHaveLength(50);
  expect(report.publishedMissingVideo.words).toHaveLength(50);
  expect(commands.every(command => ['find', 'getMore', 'killCursors'].includes(command.name))).toBe(true);
  expect(commands.some(command => command.name === 'getMore')).toBe(true);
  expect(commands.find(command => command.name === 'find')?.command).toMatchObject({
    find: 'dictionary_entries', batchSize: 50,
    projection: {_id: 0, status: 1, word: 1, videoUrl: 1, thumbnailUrl: 1, imageUrls: 1, contentSource: 1, referenceMissing: 1},
  });
  const output: string[] = [];
  const file = path.join(directory, 'report.json');
  await writeMediaReport(report, file, line => output.push(line));
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(report);
  expect(output.join('\n')).toContain('publishedMissingVideo');
  expect(output.join('\n') + await readFile(file, 'utf8')).not.toMatch(/localhost|mongodb|:\/\/|never-project/);
  expect(await collection.find().toArray()).toEqual(before);
  expect(await collection.indexes()).toEqual(indexes);
});

it('counts absent video, invalid/external references and directories as unavailable; optional absent images are allowed', async () => {
  const db = client.db('signvoice_test_dict1_invalid');
  await mkdir(path.join(directory, `${'e'.repeat(64)}.mp4`));
  await db.collection('dictionary_entries').insertMany([
    {status: 'PUBLISHED', word: 'absent'},
    {status: 'PUBLISHED', word: 'http://private:secret@example.test/x', videoUrl: 'https://external.test/clip.mp4', thumbnailUrl: '../escape.jpg', imageUrls: ['bad', url(image)]},
    {status: 'DRAFT', videoUrl: url(`${'e'.repeat(64)}.mp4`)},
    {status: 'PUBLISHED', videoUrl: url(video) + '?query=1'},
    {status: 'PUBLISHED', videoUrl: `http://localhost:3003/sign-media/${video}`},
  ]);
  const report = await checkDictionaryMedia(db, directory);
  expect(report).toMatchObject({total: 5, allMediaPresent: 1, missingVideo: {entries: 4},
    missingThumbnail: {entries: 1}, missingImages: {entries: 1, references: 1}, publishedMissingVideo: {entries: 3}});
  expect(JSON.stringify(report)).not.toMatch(/secret|example|:\/\//);
});

it('does not create a missing collection and refuses an unavailable media root', async () => {
  const db = client.db('signvoice_test_dict1_empty');
  const report = await checkDictionaryMedia(db, directory);
  expect(report.total).toBe(0);
  expect(await db.listCollections().toArray()).toEqual([]);
  await expect(checkDictionaryMedia(db, path.join(directory, 'absent'))).rejects.toThrow(/media directory/);
});

it.each(['absolute', 'relative'])('CLI reads only the explicit %s env file and hides failures', async kind => {
  const envFile = path.join(directory, 'private.env');
  await writeFile(envFile, 'MONGODB_URI=private-invalid\n');
  const file = kind === 'absolute' ? envFile : path.relative(process.cwd(), envFile);
  const result = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', '--', 'scripts/check-prod-dictionary-media.ts',
    '--env-file', file, '--out', path.join(directory, 'not-written.json')], {
    encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS, env: {...process.env, MONGODB_URI: prodUri},
  });
  expect(result.status).toBe(1);
  expect(result.stdout + result.stderr).toContain('refused or failed');
  expect(result.stdout + result.stderr).not.toMatch(/private|mongodb|:\/\/|dict1-/);
});
