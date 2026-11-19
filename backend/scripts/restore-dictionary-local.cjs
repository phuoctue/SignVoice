const { execFileSync } = require('node:child_process');
const { createHash, createHmac, randomUUID, timingSafeEqual } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { parse } = require('dotenv');
const { mongo } = require('mongoose');

const sourceDb = 'signvoice';
const namespaces = ['categories', 'dictionary_entries'];
const tempRoot = 'E:\\WorkSpace\\SignVoice';
const categoryFields = ['_id', 'name', 'slug', 'description', 'icon', 'sortOrder', 'parentId',
  'status', 'wordCount', 'createdAt', 'updatedAt'];
const entryFields = ['_id', 'word', 'definition', 'referenceMissing', 'aliases', 'tags', 'difficulty',
  'usageExample', 'notes', 'status', 'viewCount', 'publishedAt', 'createdAt', 'updatedAt'];
const video = /^\/sign-media\/[a-f0-9]{64}(?:-[1-5])?\.mp4$/;
const picture = /^\/sign-media\/[a-f0-9]{64}(?:-[1-5])?\.jpg$/;

function localTarget(config) {
  if ([config.NODE_ENV, process.env.NODE_ENV].some(value => value?.trim().toLowerCase() === 'production')) {
    throw new Error('Dictionary restore refuses production configuration.');
  }
  const match = /^mongodb:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::([1-9]\d{0,4}))?\/(signvoice(?:_local(?:_[a-z0-9]+)*)?)(?:\?replicaSet=rs0)?$/
    .exec(config.MONGODB_URI ?? '');
  const port = Number(match?.[2] ?? 27017);
  if (!match || port > 65535 || match[0] !== config.MONGODB_URI) {
    throw new Error('Dictionary restore requires a single loopback MongoDB target and a local SignVoice database.');
  }
  return { host: match[1] === 'localhost' ? '127.0.0.1' : match[1], port, database: match[3] };
}

function pick(document, fields) {
  return Object.fromEntries(fields.filter(field => Object.hasOwn(document, field)).map(field => [field, document[field]]));
}

function managedPath(value, pattern) {
  if (typeof value !== 'string') return undefined;
  const match = /^https?:\/\/[^/?#@\\\s]+(\/.*)$/i.exec(value);
  const filename = match && URL.canParse(value) ? match[1] : value;
  return pattern.test(filename) && filename === filename.trim() ? filename : undefined;
}

function publicEntry(document, categoryId) {
  const entry = { ...pick(document, entryFields), categoryId };
  const videoUrl = managedPath(document.videoUrl, video);
  const thumbnailUrl = managedPath(document.thumbnailUrl, picture);
  if (videoUrl) entry.videoUrl = videoUrl;
  if (thumbnailUrl) entry.thumbnailUrl = thumbnailUrl;
  if (Array.isArray(document.imageUrls)) {
    entry.imageUrls = document.imageUrls.flatMap(url => managedPath(url, picture) ?? []);
  }
  if (Array.isArray(document.relatedWords)) {
    entry.relatedWords = document.relatedWords.map(related => pick(related, ['entryId', 'relationshipType']));
  }
  return entry;
}

function verifyBackup(manifest, ciphertext, key) {
  function matches(actual, expected) {
    return typeof expected === 'string' && /^[a-f0-9]{64}$/.test(expected) &&
      timingSafeEqual(actual, Buffer.from(expected, 'hex'));
  }
  if (manifest.outcome !== 'succeeded' || manifest.database !== sourceDb ||
      manifest.ciphertextBytes !== ciphertext.length || key.length !== 32 ||
      !matches(createHash('sha256').update(ciphertext).digest(), manifest.ciphertextSha256) ||
      !matches(createHmac('sha256', key).update(ciphertext).digest(), manifest.hmacSha256)) {
    throw new Error('Backup authentication failed. Verify the selected backup and its MAC key.');
  }
}

function run(executable, args, failureMessage, encoding) {
  try {
    return execFileSync(executable, args, {
      windowsHide: true, encoding, stdio: encoding ? ['ignore', 'pipe', 'ignore'] : 'ignore',
    });
  } catch {
    throw new Error(failureMessage);
  }
}

function privateDirectory() {
  const root = fs.realpathSync(tempRoot);
  if (path.normalize(tempRoot).toLowerCase() !== root.toLowerCase()) {
    throw new Error('The restore workspace must be a real directory on E:.');
  }
  const sid = run('whoami.exe', ['/user', '/fo', 'csv', '/nh'], 'Cannot identify the current Windows user.', 'utf8')
    .match(/"((?:S-1)-[\d-]+)"\s*$/)?.[1];
  if (!sid) throw new Error('Cannot identify the current Windows user.');
  const utc = new Date().toISOString().replace(/[-:.]/g, '');
  const directory = fs.mkdtempSync(path.join(root, `tmp-dictrestore-${utc}-`));
  try {
    run('icacls.exe', [directory, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`],
      'Could not protect the temporary restore directory.');
    return directory;
  } catch (error) {
    fs.rmdirSync(directory);
    throw error;
  }
}

async function importDictionary(staging, target, client, expected) {
  const [allCategories, allEntries] = await Promise.all(namespaces.map(name => staging.collection(name).countDocuments()));
  if (allEntries !== expected.dictionary_entries || allCategories !== expected.categories || !allEntries || !allCategories) {
    throw new Error('Staged dictionary counts differ from the backup manifest.');
  }
  const categoryNames = await staging.collection('categories').find({ status: 'ACTIVE' }).toArray();
  const rows = await staging.collection('dictionary_entries').find({ status: 'PUBLISHED' }).toArray();
  if (!categoryNames.length || !rows.length) throw new Error('The backup has no public dictionary data.');
  const categories = target.collection('categories');
  const entries = target.collection('dictionary_entries');
  const media = new Set();

  return client.withSession(session => session.withTransaction(async () => {
    const existing = await categories.find({}, { projection: { _id: 1, slug: 1 }, session }).toArray();
    const byId = new Map(existing.map(category => [String(category._id), category._id]));
    const bySlug = new Map(existing.map(category => [category.slug, category._id]));
    const mapping = new Map(categoryNames.map(category => [
      String(category._id), byId.get(String(category._id)) ?? bySlug.get(category.slug) ?? category._id,
    ]));
    const documents = rows.map(row => {
      const category = mapping.get(String(row.categoryId));
      if (!category) throw new Error('A published entry references an unavailable category.');
      const entry = publicEntry(row, category);
      for (const url of [entry.videoUrl, entry.thumbnailUrl, ...(entry.imageUrls ?? [])]) {
        if (url) media.add(url);
      }
      return entry;
    });
    const localCategories = categoryNames.map(category => {
      const { _id, parentId, ...fields } = pick(category, categoryFields);
      const destination = mapping.get(String(_id));
      const parent = mapping.get(String(parentId));
      return { updateOne: { filter: { _id: destination },
        update: { $setOnInsert: { ...fields, ...(parent ? { parentId: parent } : {}) } }, upsert: true } };
    });
    const categoryResult = await categories.bulkWrite(localCategories, { session });
    const entryResult = await entries.bulkWrite(documents.map(({ _id, ...fields }) => ({
      updateOne: { filter: { _id }, update: { $setOnInsert: fields }, upsert: true },
    })), { session });
    const mediaRoot = path.resolve(__dirname, '../../.runtime/sign-library-media');
    const missing = [...media].filter(url => !fs.existsSync(path.join(mediaRoot, path.basename(url)))).length;
    return { categories: categoryNames.length, published: rows.length,
      insertedCategories: categoryResult.upsertedCount, insertedEntries: entryResult.upsertedCount,
      managedVideos: documents.filter(entry => entry.videoUrl).length, mediaFiles: media.size, missingMedia: missing };
  }));
}

async function main() {
  if (process.platform !== 'win32') throw new Error('This local restore uses the private Windows workspace on E:.');
  const { values } = parseArgs({ options: {
    config: { type: 'string' }, 'backup-dir': { type: 'string' }, 'passphrase-file': { type: 'string' },
    'mac-key-file': { type: 'string' }, mongorestore: { type: 'string', default: 'mongorestore.exe' },
    openssl: { type: 'string', default: 'openssl.exe' },
  } });
  if (!values.config || !values['backup-dir'] || !values['passphrase-file'] || !values['mac-key-file']) {
    throw new Error('Supply --config, --backup-dir, --passphrase-file and --mac-key-file.');
  }
  const { host, port, database } = localTarget(parse(fs.readFileSync(values.config)));
  const base = `mongodb://${host}:${port}/?directConnection=true`;
  const backup = path.resolve(values['backup-dir']);
  const manifest = JSON.parse(fs.readFileSync(path.join(backup, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
  const ciphertext = fs.readFileSync(path.join(backup, 'archive.gz.enc'));
  const key = fs.readFileSync(values['mac-key-file']);
  try {
    verifyBackup(manifest, ciphertext, key);
  } finally {
    key.fill(0);
  }

  const client = new mongo.MongoClient(base, { serverSelectionTimeoutMS: 3000 });
  const staging = client.db(`signvoice_dictrestore_${randomUUID().replaceAll('-', '')}`);
  let directory;
  let restoreStarted = false;
  let result;
  try {
    const hello = await client.db('admin').command({ hello: 1 });
    if (hello.setName !== 'rs0' || hello.isWritablePrimary !== true || hello.hosts?.length !== 1 ||
        ![`${host}:${port}`, ...(host === '127.0.0.1' ? [`localhost:${port}`] : [])].includes(hello.hosts[0])) {
      throw new Error('Dictionary restore requires a writable single-member loopback replica set named rs0.');
    }
    directory = privateDirectory();
    const encrypted = path.join(directory, 'verified.gz.enc');
    const archive = path.join(directory, 'dictionary-source.gz');
    fs.writeFileSync(encrypted, ciphertext, { flag: 'wx' });
    run(values.openssl, ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '600000', '-salt',
      '-pass', 'file:' + path.resolve(values['passphrase-file']), '-in', encrypted, '-out', archive],
    'Dictionary archive decryption failed. Verify the passphrase file.');
    restoreStarted = true;
    run(values.mongorestore, ['--uri=' + base, '--archive=' + archive, '--gzip', '--stopOnError',
      '--noIndexRestore', '--noOptionsRestore', ...namespaces.map(name => `--nsInclude=${sourceDb}.${name}`),
      `--nsFrom=${sourceDb}.*`, `--nsTo=${staging.databaseName}.*`],
    'MongoDB Database Tools failed to stage the two dictionary collections.');
    result = await importDictionary(staging, client.db(database), client, manifest.collections);
  } finally {
    try {
      if (restoreStarted) await staging.dropDatabase();
    } finally {
      try {
        if (directory) {
          const resolved = fs.realpathSync(directory);
          if (resolved !== directory || path.dirname(resolved) !== fs.realpathSync(tempRoot) ||
              !path.basename(resolved).startsWith('tmp-dictrestore-')) {
            throw new Error('The temporary directory was moved. Cleanup requires owner attention.');
          }
          fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 4 });
        }
      } finally {
        await client.close();
      }
    }
  }
  console.log(JSON.stringify(result));
}

module.exports = { localTarget, publicEntry, verifyBackup };
if (require.main === module) main().catch(error => {
  // Native tools and database exceptions may include configuration values.
  console.error(error.constructor === Error && /^[A-Z][a-z]/.test(error.message)
    ? error.message.replace(/(?:mongodb(?:\+srv)?|https?):\/\/[^\s'"]+/gi, '[redacted]')
    : 'Dictionary restore failed. Verify the local database, backup files and tool paths.');
  process.exitCode = 1;
});
