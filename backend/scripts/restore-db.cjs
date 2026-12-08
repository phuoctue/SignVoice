const {createReadStream, createWriteStream} = require('node:fs');
const {open, mkdtemp, rm, chmod} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {pipeline} = require('node:stream/promises');
const {Writable} = require('node:stream');
const {createGunzip} = require('node:zlib');
const {createDecipheriv, randomUUID} = require('node:crypto');
const {parseArgs} = require('node:util');
const {BSON} = require('mongodb');
const {COLLECTIONS, MAGIC, HEADER_BYTES, TAG_BYTES, sha256, encryptionKey, databaseName,
  uriDatabase, mongoClient} = require('./db-backup-common.cjs');

function targetDatabase({uri, database, forceProduction, confirm}) {
  const name = databaseName(database || uriDatabase(uri) || `signvoice_restore_${randomUUID().replace(/-/g, '')}`);
  if (!/^signvoice_restore_[a-z0-9_]+$/i.test(name) && !(forceProduction && confirm === 'signvoice')) {
    throw new Error('Refusing non-scratch target; requires --force-production --confirm signvoice');
  }
  return name;
}

async function readArchive(input, secret, onRecord = async () => {}) {
  const file = await open(input, 'r');
  let header, tag, size;
  try {
    size = (await file.stat()).size;
    if (size <= HEADER_BYTES + TAG_BYTES) throw new Error('Truncated backup');
    header = Buffer.alloc(HEADER_BYTES); tag = Buffer.alloc(TAG_BYTES);
    await file.read(header, 0, HEADER_BYTES, 0);
    await file.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally { await file.close(); }
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Unsupported backup format');
  const decipher = createDecipheriv('aes-256-gcm', secret, header.subarray(MAGIC.length));
  decipher.setAAD(header); decipher.setAuthTag(tag);
  const payloadHash = sha256();
  const summaries = [];
  let current, hash, manifest, pending = '';
  const finishCollection = () => {
    if (current) summaries.push({...current, sha256: hash.digest('hex')});
  };
  async function lineRecord(line) {
    if (manifest) throw new Error('Unexpected data after manifest');
    const record = JSON.parse(line);
    if (record.type === 'manifest') {
      finishCollection();
      manifest = record;
      if (manifest.version !== 1 || manifest.payloadSha256 !== payloadHash.digest('hex') ||
          JSON.stringify(manifest.collections) !== JSON.stringify(summaries) || !manifest.sourceDatabases?.app ||
          summaries.some(c => !manifest.sourceDatabases[c.database])) throw new Error('Manifest verification failed');
      for (const name of Object.values(manifest.sourceDatabases)) databaseName(name);
      return;
    }
    payloadHash.update(`${line}\n`);
    if (record.type === 'collection') {
      finishCollection();
      if (!['app', 'control'].includes(record.database) ||
          (record.database === 'app' ? !COLLECTIONS.includes(record.name) : !/^[a-zA-Z0-9_-]{1,63}$/.test(record.name)) ||
          summaries.some(c => c.database === record.database && c.name === record.name) ||
          (record.database === 'control' && summaries.some(c => c.database === 'control')) ||
          !Array.isArray(record.indexes) || !record.options || record.options.timeseries || record.options.capped) {
        throw new Error('Invalid collection metadata');
      }
      current = {database: record.database, name: record.name, count: 0};
      hash = sha256();
    } else if (record.type === 'document' && current) {
      if (!record.document || typeof record.document !== 'object' || !Object.hasOwn(record.document, '_id')) throw new Error('Invalid document');
      BSON.EJSON.deserialize(record.document, {relaxed: false});
      current.count++; hash.update(`${line}\n`);
    } else { throw new Error('Invalid backup record'); }
    await onRecord(record);
  }
  const sink = new Writable({write(chunk, _encoding, callback) {
    (async () => {
      pending += chunk;
      let end;
      while ((end = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, end); pending = pending.slice(end + 1);
        await lineRecord(line);
      }
      // MongoDB documents are limited to 16MiB; EJSON can expand binary/text substantially.
      if (Buffer.byteLength(pending) > 128 * 1024 * 1024) throw new Error('Backup record exceeds safety limit');
    })().then(() => callback(), callback);
  }});
  // setEncoding preserves UTF-8 characters split across decompression chunks.
  const gunzip = createGunzip(); gunzip.setEncoding('utf8');
  await pipeline(createReadStream(input, {start: HEADER_BYTES, end: size - TAG_BYTES - 1}), decipher, gunzip, sink);
  if (pending || !manifest) throw new Error('Missing or incomplete manifest');
  return manifest;
}

async function restoreDatabase(options) {
  const database = targetDatabase(options); // Guard before file access or a network connection.
  const secret = encryptionKey(options.key);
  const temporary = await mkdtemp(path.join(tmpdir(), 'signvoice-restore-'));
  let client;
  try {
    await chmod(temporary, 0o700);
    const snapshot = path.join(temporary, 'backup.enc');
    // Two passes use a private, immutable copy of ciphertext; no plaintext is written to disk.
    await pipeline(createReadStream(options.input), createWriteStream(snapshot, {flags: 'wx', mode: 0o600}));
    const manifest = await readArchive(snapshot, secret);
    const targetNames = {app: database, control: databaseName(`${database}_control`)};
    if (!(options.forceProduction && options.confirm === 'signvoice') &&
        Object.values(manifest.sourceDatabases).some(name => Object.values(targetNames).some(t => t.toLowerCase() === name.toLowerCase()))) {
      throw new Error('Refusing source database as restore target');
    }
    client = mongoClient(options.uri);
    await client.connect();
    const scopes = [...new Set(manifest.collections.map(c => c.database))];
    for (const scope of scopes) {
      if ((await client.db(targetNames[scope]).listCollections({}, {nameOnly: true}).toArray()).length) {
        throw new Error('Restore requires empty target databases; existing data is never dropped');
      }
    }
    let collection, metadata, batch = [], batchBytes = 0;
    const flush = async () => {
      if (batch.length) { await collection.insertMany(batch, {ordered: true}); batch = []; batchBytes = 0; }
    };
    const finish = async () => {
      await flush();
      if (metadata) {
        const indexes = BSON.EJSON.deserialize(metadata.indexes, {relaxed: true})
          .filter(index => index.name !== '_id_').map(index => {
            const definition = {...index};
            delete definition.v; delete definition.ns; delete definition.background;
            return definition;
          });
        if (indexes.length) await collection.createIndexes(indexes);
        const expected = manifest.collections.find(c => c.database === metadata.database && c.name === metadata.name);
        if (await collection.countDocuments() !== expected.count) throw new Error('Restored count verification failed');
      }
    };
    await readArchive(snapshot, secret, async record => {
      if (record.type === 'collection') {
        await finish(); metadata = record;
        const db = client.db(targetNames[record.database]);
        collection = await db.createCollection(record.name, BSON.EJSON.deserialize(record.options, {relaxed: true}));
      } else {
        const document = BSON.EJSON.deserialize(record.document, {relaxed: false});
        const bytes = BSON.calculateObjectSize(document);
        if (batchBytes + bytes > 4 * 1024 * 1024) await flush();
        batch.push(document); batchBytes += bytes;
        if (batch.length >= 250) await flush();
      }
    });
    await finish();
    return {database, manifest};
  } finally {
    await client?.close();
    await rm(temporary, {recursive: true, force: true});
  }
}

if (require.main === module) {
  (async () => {
    const {values} = parseArgs({options: {input: {type: 'string'}, database: {type: 'string'},
      'force-production': {type: 'boolean'}, confirm: {type: 'string'}}});
    const result = await restoreDatabase({uri: process.env.TARGET_MONGODB_URI, key: process.env.BACKUP_ENCRYPTION_KEY,
      input: values.input, database: values.database, forceProduction: values['force-production'], confirm: values.confirm});
    console.log(`Restore verified into ${result.database}: backup=${result.manifest.id}, documents/counts and index creation complete; inspect the isolated target before application use.`);
  })().catch(error => {
    console.error(error.message.startsWith('Refusing non-scratch target') ? error.message :
      'Restore failed; check target guard, key, integrity, empty targets and permissions (details suppressed).');
    process.exitCode = 1;
  });
}
module.exports = {restoreDatabase};
