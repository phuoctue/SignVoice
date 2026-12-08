const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp, readFile, writeFile, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {createDecipheriv, createCipheriv, randomBytes} = require('node:crypto');
const {gzipSync, gunzipSync} = require('node:zlib');
const {MongoMemoryServer} = require('mongodb-memory-server-core');
const {MongoClient, BSON} = require('mongodb');

const key = 'ab'.repeat(32);
let mongo, client, directory, uri;
const backup = (...args) => require('./backup-db.cjs').backupDatabase(...args);
const restore = (...args) => require('./restore-db.cjs').restoreDatabase(...args);

before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'signvoice-backup-test-'));
  mongo = await MongoMemoryServer.create({binary: {version: '7.0.24'},
    instance: {ip: '127.0.0.1', args: ['--wiredTigerCacheSizeGB', '0.25']}});
  uri = mongo.getUri();
  client = await new MongoClient(uri).connect();
});
after(async () => {
  await client?.close();
  // Shut down cleanly before the helper's Windows SIGINT fallback.
  if (mongo) {
    const admin = new MongoClient(uri, {serverSelectionTimeoutMS: 2000});
    try { await admin.db('admin').command({shutdown: 1, force: true}); }
    catch (error) { if (error.name !== 'MongoNetworkError') throw error; }
    finally { await admin.close(); }
    await mongo.stop();
  }
  if (directory) await rm(directory, {recursive: true, force: true});
});

test('EJSON round trip preserves documents, indexes, empty collections and control data', async () => {
  const source = client.db('source');
  const documents = [{_id: new BSON.ObjectId(), email: 'fixture@example.invalid',
    createdAt: new Date('2026-12-09T00:00:00Z'), bytes: new BSON.Binary(Buffer.from([0, 255])),
    large: BSON.Long.fromString('9007199254740993'), decimal: BSON.Decimal128.fromString('12.34'),
    number: new BSON.Int32(7), nested: {text: 'Tiếng Việt\nsecond line', array: [null, true]}}];
  await source.collection('users').insertMany(documents);
  await source.collection('users').createIndex({email: 1}, {unique: true, name: 'email_unique'});
  await source.createCollection('favorites', {validator: {userId: {$type: 'objectId'}}});
  await client.db('source_control').collection('transitions').insertOne({_id: 'transition', version: 1});
  const output = path.join(directory, 'roundtrip.enc');
  const manifest = await backup({uri: `${uri}source`, key, output,
    controlDatabase: 'source_control', controlCollection: 'transitions'});
  assert.equal(manifest.collections.find(c => c.name === 'users').count, 1);
  assert.match(manifest.payloadSha256, /^[a-f0-9]{64}$/);
  const encrypted = await readFile(output);
  assert.equal(encrypted.includes(Buffer.from('fixture@example.invalid')), false);
  const restored = await restore({uri, key, input: output});
  assert.match(restored.database, /^signvoice_restore_/);
  assert.equal(BSON.EJSON.stringify(await client.db(restored.database).collection('users').find().toArray(), {relaxed: false}),
    BSON.EJSON.stringify(documents, {relaxed: false}));
  assert.equal(await client.db(restored.database).collection('favorites').countDocuments(), 0);
  assert.equal((await client.db(restored.database).collection('users').indexes()).find(i => i.name === 'email_unique').unique, true);
  assert.deepEqual((await client.db(restored.database).listCollections({name: 'favorites'}).toArray())[0].options.validator,
    {userId: {$type: 'objectId'}});
  assert.equal(await client.db(`${restored.database}_control`).collection('transitions').countDocuments(), 1);
});

test('wrong key and changed/truncated ciphertext fail before creating target collections', async () => {
  const input = path.join(directory, 'roundtrip.enc');
  for (const [name, changedKey, mutate] of [
    ['wrong_key', 'cd'.repeat(32), b => b],
    ['tampered', key, b => { b[b.length - 4] ^= 1; return b; }],
    ['truncated', key, b => b.subarray(0, b.length - 7)],
  ]) {
    const corrupted = path.join(directory, `${name}.enc`);
    await writeFile(corrupted, mutate(await readFile(input)));
    await assert.rejects(restore({uri, key: changedKey, input: corrupted, database: `signvoice_restore_${name}`}));
    assert.deepEqual(await client.db(`signvoice_restore_${name}`).listCollections().toArray(), []);
  }
});

test('production URI/database are refused before any connection, including incomplete confirmation', () => {
  const env = {...process.env, TARGET_MONGODB_URI: 'mongodb://127.0.0.1:1/signvoice', BACKUP_ENCRYPTION_KEY: key};
  for (const args of [[], ['--force-production'], ['--confirm', 'signvoice'], ['--force-production', '--confirm', 'wrong']]) {
    const result = spawnSync(process.execPath, [path.join(__dirname, 'restore-db.cjs'),
      '--input', 'absent.enc', ...args], {env, encoding: 'utf8', timeout: 5000});
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Refusing non-scratch target/);
    assert.equal(result.stderr.includes(env.TARGET_MONGODB_URI), false);
  }
});

test('restore refuses an occupied target and never overwrites its data', async () => {
  await client.db('signvoice_restore_occupied').collection('users').insertOne({_id: 'keep'});
  await assert.rejects(restore({uri, key, input: path.join(directory, 'roundtrip.enc'), database: 'signvoice_restore_occupied'}), /empty/);
  assert.deepEqual(await client.db('signvoice_restore_occupied').collection('users').findOne(), {_id: 'keep'});
});

test('backup fails closed on unallowlisted collections and never replaces a good artifact', async () => {
  await client.db('unknown_source').collection('unreviewed').insertOne({_id: 'sensitive'});
  const output = path.join(directory, 'unknown.enc');
  await assert.rejects(backup({uri: `${uri}unknown_source`, key, output}), /allowlist/);
  await assert.rejects(readFile(output), {code: 'ENOENT'});
  const existing = path.join(directory, 'roundtrip.enc');
  const before = await readFile(existing);
  await assert.rejects(backup({uri: `${uri}source`, key, output: existing}));
  assert.deepEqual(await readFile(existing), before);
});

test('authenticated files with incorrect manifest counts/hashes or a missing manifest are rejected before writes', async () => {
  const file = await readFile(path.join(directory, 'roundtrip.enc'));
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), file.subarray(8, 20));
  decipher.setAAD(file.subarray(0, 20)); decipher.setAuthTag(file.subarray(-16));
  const lines = gunzipSync(Buffer.concat([decipher.update(file.subarray(20, -16)), decipher.final()]))
    .toString('utf8').trimEnd().split('\n');
  for (const mode of ['count', 'hash', 'missing']) {
    const records = lines.map(line => JSON.parse(line));
    if (mode === 'count') records.at(-1).collections[0].count++;
    if (mode === 'hash') records.at(-1).payloadSha256 = '00'.repeat(32);
    if (mode === 'missing') records.pop();
    const iv = randomBytes(12), header = Buffer.concat([Buffer.from('SVBAK001'), iv]);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv); cipher.setAAD(header);
    const ciphertext = Buffer.concat([cipher.update(gzipSync(records.map(r => JSON.stringify(r)).join('\n') + '\n')), cipher.final()]);
    const input = path.join(directory, `manifest_${mode}.enc`);
    await writeFile(input, Buffer.concat([header, ciphertext, cipher.getAuthTag()]));
    const database = `signvoice_restore_manifest_${mode}`;
    await assert.rejects(restore({uri, key, input, database}), /[Mm]anifest/);
    assert.deepEqual(await client.db(database).listCollections().toArray(), []);
  }
});

test('streaming round trip retains split UTF-8 and multiple document batches', async () => {
  const documents = Array.from({length: 550}, (_, i) => ({_id: i, text: 'Ký hiệu 👐 tiếng Việt '.repeat(500)}));
  await client.db('source_stream').collection('users').insertMany(documents);
  const output = path.join(directory, 'stream.enc');
  await backup({uri: `${uri}source_stream`, key, output});
  const {database} = await restore({uri, key, input: output});
  assert.deepEqual(await client.db(database).collection('users').find().sort({_id: 1}).toArray(), documents);
});

test('CLI restore succeeds into a scratch DB and explicit dual confirmation permits a non-scratch DB', () => {
  for (const [database, flags] of [
    ['signvoice_restore_cli', []], ['signvoice', ['--force-production', '--confirm', 'signvoice']],
  ]) {
    const result = spawnSync(process.execPath, [path.join(__dirname, 'restore-db.cjs'),
      '--input', path.join(directory, 'roundtrip.enc'), '--database', database, ...flags],
    {env: {...process.env, TARGET_MONGODB_URI: uri, BACKUP_ENCRYPTION_KEY: key}, encoding: 'utf8', timeout: 15000});
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(`Restore verified into ${database}`));
    assert.equal(result.stdout.includes(uri), false);
    assert.equal(result.stdout.includes(key), false);
  }
});

test('CLI backup errors never expose the source URI or encryption key', () => {
  const secretUri = 'mongodb://private_user:private_password@127.0.0.1:1/source';
  const result = spawnSync(process.execPath, [path.join(__dirname, 'backup-db.cjs'), '--out', path.join(directory, 'invalid.enc')],
    {env: {...process.env, PROD_MONGODB_URI_READONLY: secretUri, BACKUP_ENCRYPTION_KEY: 'invalid-secret-key'}, encoding: 'utf8', timeout: 5000});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Backup failed/);
  assert.equal((result.stderr + result.stdout).includes(secretUri), false);
  assert.equal((result.stderr + result.stdout).includes('private_password'), false);
  assert.equal((result.stderr + result.stdout).includes('invalid-secret-key'), false);
});

test('reports, OAuth challenges and account operation locks are included in recovery', async () => {
  const names = ['contentreports', 'scoringreports', 'oauthstates', 'nativegooglechallenges', 'account_operation_locks'];
  for (const name of names) await client.db('source_auxiliary').collection(name).insertOne({_id: 'fixture', value: name});
  const output = path.join(directory, 'auxiliary.enc');
  await backup({uri: `${uri}source_auxiliary`, key, output});
  const {database} = await restore({uri, key, input: output});
  for (const name of names) assert.deepEqual(await client.db(database).collection(name).findOne(), {_id: 'fixture', value: name});
});
