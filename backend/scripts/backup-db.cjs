const {createWriteStream} = require('node:fs');
const {open, link, rm} = require('node:fs/promises');
const {Readable} = require('node:stream');
const {pipeline} = require('node:stream/promises');
const {createGzip} = require('node:zlib');
const {createCipheriv, randomBytes, randomUUID} = require('node:crypto');
const {parseArgs} = require('node:util');
const {COLLECTIONS, MAGIC, sha256, encode, serialize, encryptionKey, databaseName,
  uriDatabase, mongoClient} = require('./db-backup-common.cjs');

async function backupDatabase({uri, key, output, controlDatabase, controlCollection = 'transitions'}) {
  const secret = encryptionKey(key);
  const source = uriDatabase(uri);
  if (!source) throw new Error('Backup URI must name the source database');
  if (!output) throw new Error('Encrypted output path required');
  const namespaces = [{database: source, scope: 'app', allowed: COLLECTIONS}];
  if (controlDatabase) {
    databaseName(controlDatabase);
    databaseName(controlCollection);
    if (controlDatabase.toLowerCase() === source.toLowerCase()) throw new Error('Control database must be separate');
    namespaces.push({database: controlDatabase, scope: 'control', allowed: [controlCollection]});
  }
  const client = mongoClient(uri);
  const partial = `${output}.${randomUUID()}.partial`;
  let manifest;
  try {
    await client.connect();
    const payloadHash = sha256();
    const summaries = [];
    const startedAt = new Date().toISOString();
    const records = async function* () {
      for (const ns of namespaces) {
        const db = client.db(ns.database);
        const collections = await db.listCollections({}, {nameOnly: false}).toArray();
        if (collections.some(c => !c.name.startsWith('system.') && (!ns.allowed.includes(c.name) || c.type !== 'collection'))) {
          throw new Error('Source has collections outside the reviewed allowlist or unsupported views');
        }
        for (const info of collections.filter(c => ns.allowed.includes(c.name)).sort((a, b) => a.name.localeCompare(b.name))) {
          if (info.options?.timeseries || info.options?.capped) throw new Error('Time-series/capped collections require a separate backup design');
          const collection = db.collection(info.name);
          const indexes = await collection.listIndexes().toArray();
          const metadata = encode({type: 'collection', database: ns.scope, name: info.name,
            options: serialize(info.options || {}), indexes: serialize(indexes)});
          payloadHash.update(metadata);
          yield metadata;
          const hash = sha256();
          let count = 0;
          const cursor = collection.find({}, {batchSize: 250, promoteLongs: false, promoteValues: false});
          try {
            for await (const document of cursor) {
              const line = encode({type: 'document', document: serialize(document)});
              hash.update(line); payloadHash.update(line); count++;
              yield line;
            }
          } finally { await cursor.close(); }
          summaries.push({database: ns.scope, name: info.name, count, sha256: hash.digest('hex')});
        }
      }
      manifest = {type: 'manifest', version: 1, id: randomUUID(), startedAt,
        completedAt: new Date().toISOString(), sourceDatabases: Object.fromEntries(namespaces.map(ns => [ns.scope, ns.database])),
        sourceCommit: /^[a-f0-9]{40}$/i.test(process.env.CI_COMMIT_SHA || '') ? process.env.CI_COMMIT_SHA : null,
        consistencyMode: 'live-cursor-not-transactional', collections: summaries,
        payloadSha256: payloadHash.digest('hex')};
      yield encode(manifest);
    };
    const iv = randomBytes(12);
    const header = Buffer.concat([MAGIC, iv]);
    const cipher = createCipheriv('aes-256-gcm', secret, iv);
    cipher.setAAD(header);
    // Only ciphertext reaches disk; the GCM tag is appended after the streaming pipeline finishes.
    const file = await open(partial, 'wx', 0o600);
    try { await file.write(header); } finally { await file.close(); }
    await pipeline(Readable.from(records()), createGzip(), cipher,
      createWriteStream(partial, {flags: 'r+', start: header.length}));
    const completed = await open(partial, 'a');
    try { await completed.write(cipher.getAuthTag()); await completed.sync(); }
    finally { await completed.close(); }
    // Atomic publication without replacing an earlier successful backup (same filesystem).
    await link(partial, output);
    return manifest;
  } finally {
    await client.close();
    await rm(partial, {force: true});
  }
}

if (require.main === module) {
  (async () => {
    const {values} = parseArgs({options: {out: {type: 'string'}}});
    const manifest = await backupDatabase({uri: process.env.PROD_MONGODB_URI_READONLY,
      key: process.env.BACKUP_ENCRYPTION_KEY, output: values.out,
      controlDatabase: process.env.BACKUP_CONTROL_DB, controlCollection: process.env.BACKUP_CONTROL_COLLECTION});
    console.log(`Encrypted backup complete: id=${manifest.id}, ${manifest.collections.length} collections`);
  })().catch(() => {
    console.error('Backup failed; check credentials, key, allowlist, network and output permissions (details suppressed).');
    process.exitCode = 1;
  });
}
module.exports = {backupDatabase};
