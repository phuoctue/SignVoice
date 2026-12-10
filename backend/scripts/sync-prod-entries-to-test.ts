#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import {readFile, stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {parse} from 'dotenv';
import {BSON, MongoClient, ObjectId, type Db, type Document, type ClientSession} from 'mongodb';
import {validateProdMediaEnvironment} from './check-prod-dictionary-media';
import {validateEditorialBackfillEnvironment} from './backfill-editorial-metadata';

type Options = {apply: boolean; dryRun?: boolean; confirm?: string; sourceEnvFile?: string;
  targetEnvFile?: string; targetMediaDir?: string; targetTemplateDir?: string; sourceReadwriteAcknowledged?: boolean};
export function parseSyncArguments(args: string[]) {
  const options: Options = {apply: false};
  const names = {'--source-env-file': 'sourceEnvFile', '--target-env-file': 'targetEnvFile',
    '--target-media-dir': 'targetMediaDir', '--target-template-dir': 'targetTemplateDir', '--confirm': 'confirm'} as const;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--apply' && !options.apply) options.apply = true;
    else if (args[i] === '--dry-run' && !options.dryRun) options.dryRun = true;
    else if (args[i] === '--source-readwrite-acknowledged' && !options.sourceReadwriteAcknowledged) options.sourceReadwriteAcknowledged = true;
    else {
      const key = Object.hasOwn(names, args[i]) ? names[args[i] as keyof typeof names] : undefined;
      const value = args[++i];
      if (!key || options[key] !== undefined || !value?.trim() || value.startsWith('--')) throw new Error('Invalid sync arguments.');
      options[key] = value;
    }
  }
  if (!options.sourceEnvFile || !options.targetEnvFile || !options.targetMediaDir || options.apply && options.dryRun ||
      options.confirm !== undefined && options.confirm !== 'signvoice_test' || options.apply && options.confirm !== 'signvoice_test') {
    throw new Error('Require both env files and --target-media-dir; writes require --apply --confirm signvoice_test.');
  }
  return {...options, sourceEnvFile: options.sourceEnvFile, targetEnvFile: options.targetEnvFile, targetMediaDir: options.targetMediaDir};
}

/** Both targets are validated offline, before DNS or any connection. No process-env fallback. */
export function validateSyncEnvironment(source: NodeJS.ProcessEnv, target: NodeJS.ProcessEnv, args: string[]) {
  const options = parseSyncArguments(args);
  validateProdMediaEnvironment(source);
  validateEditorialBackfillEnvironment(target, ['--target', 'test']);
  return options;
}

export function assertReadOnlyPrivileges(result: Document) {
  const privileges = result.authInfo?.authenticatedUserPrivileges;
  const allowed = new Set(['find', 'listCollections', 'listIndexes', 'collStats', 'dbStats', 'dbHash',
    'killCursors', 'changeStream', 'planCacheRead', 'indexStats', 'listSearchIndexes', 'bypassDefaultMaxTimeMS']);
  if (!Array.isArray(privileges) || !privileges.length || privileges.some(privilege =>
    !Array.isArray(privilege.actions) || privilege.actions.some((action: string) => !allowed.has(action)))) {
    throw new Error('Source credentials must have verifiable read-only effective privileges.');
  }
}

type ReadCursor = {toArray(): Promise<Document[]>};
type ReadOnlySource = {
  databaseName: string;
  collection(name: string): {
    find(filter?: Document, options?: {maxTimeMS?: number}): ReadCursor;
    aggregate(pipeline: Document[]): ReadCursor;
    countDocuments(filter?: Document): Promise<number>;
  };
  listCollections(): ReadCursor;
  command(command: Document): Promise<Document>;
};

/** Expose closures only: native collections/cursors also expose their writable client. */
export function createReadOnlySource(database: ReadOnlySource): ReadOnlySource {
  const refuse = (): never => {throw new Error('Source wrapper is read-only; operation refused.');};
  const guard = <T extends object>(allowed: T): T => new Proxy(Object.freeze(allowed), {
    get: (object, key) => Object.hasOwn(object, key) ? Reflect.get(object, key) : refuse(),
  });
  const cursor = (value: ReadCursor): ReadCursor => guard({toArray: () => value.toArray()});
  const assertReadPipeline = (value: unknown): void => {
    if (value && typeof value === 'object') {
      for (const [key, nested] of Object.entries(value)) {
        if (key === '$out' || key === '$merge') refuse();
        assertReadPipeline(nested);
      }
    }
  };
  return guard({
    databaseName: database.databaseName,
    collection: (name: string) => guard({
      find: (filter: Document = {}, options: {maxTimeMS?: number} = {}) => cursor(database.collection(name).find(filter, options)),
      aggregate: (pipeline: Document[]) => {
        const snapshot = BSON.deserialize(BSON.serialize({pipeline})).pipeline as Document[];
        assertReadPipeline(snapshot);
        return cursor(database.collection(name).aggregate(snapshot));
      },
      countDocuments: (filter: Document = {}) => database.collection(name).countDocuments(filter),
    }),
    listCollections: () => cursor(database.listCollections()),
    command: (command: Document) => {
      if (command.connectionStatus !== 1 || Object.keys(command).some(key => key !== 'connectionStatus' && key !== 'showPrivileges') ||
          command.showPrivileges !== undefined && command.showPrivileges !== true) refuse();
      return database.command({connectionStatus: 1, showPrivileges: true});
    },
  });
}

export async function verifySourcePrivileges(source: ReadOnlySource, acknowledged = false) {
  const privileges = await source.command({connectionStatus: 1, showPrivileges: true});
  try {assertReadOnlyPrivileges(privileges);}
  catch (error) {
    if (!acknowledged) throw error;
    console.warn('WARNING: Source read-write or unverifiable privileges explicitly acknowledged; source wrapper still blocks writes.');
  }
}

const normalize = (value: unknown) => typeof value === 'string'
  ? value.normalize('NFC').toLowerCase().replace(/_/g, ' ').trim().replace(/\s+/g, ' ') : '';
const safe = (value: unknown) => typeof value === 'string'
  ? value.replace(/[a-z][a-z0-9+.-]*:\S*/gi, '[redacted]').replace(/\p{Cc}/gu, ' ').slice(0, 200) : '';
const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
type Media = {entryId: string; word: string; field: string; reference: string; required: boolean; available: boolean; reason: string};
type SyncOptions = {apply?: boolean; targetMediaDir: string; targetTemplateDir?: string};

async function inspectMedia(entry: Document, options: SyncOptions) {
  const media: Media[] = [];
  const replacements: Document = {};
  const check = async (value: unknown, field: string, required = true) => {
    const raw = typeof value === 'string' ? value : '';
    const local = /^(?:https?:\/\/[^/?#@\\\s]+)?(\/sign-media\/(?:tpl\/)?[a-f0-9]{64}(?:-[1-5])?\.(?:mp4|jpg|json))$/.exec(raw)?.[1];
    const filename = local?.split('/').at(-1);
    const template = /^\/sign-media\/tpl\/[a-f0-9]{64}\.json$/.test(local ?? '');
    let available = false;
    let reason = 'unverified or unsupported reference; skipped without network access';
    if (local && filename && (template || /^\/sign-media\/[a-f0-9]{64}(?:-[1-5])?\.(?:mp4|jpg)$/.test(local))) {
      try {
        const directory = template ? options.targetTemplateDir : options.targetMediaDir;
        if (!directory) throw new Error();
        const file = path.join(directory, filename), info = await stat(file);
        if (!info.isFile() || info.size === 0) throw new Error();
        reason = 'verified in operator-supplied test image artifact directory';
        if (filename.endsWith('.mp4')) {
          const bytes = await readFile(file);
          const boxSize = bytes.length >= 16 ? bytes.readUInt32BE(0) : 0;
          if (boxSize < 16 || boxSize > bytes.length || (boxSize - 16) % 4 !== 0 ||
              bytes.toString('ascii', 4, 8) !== 'ftyp') throw new Error();
          // shortcut: no bundle checksum manifest exists; header-only validation needs trusted operator artifacts, not arbitrary uploads.
          if (digest(bytes) !== filename.slice(0, 64)) reason = 'available:legacy-recipe-id';
        }
        if (template) {
          const manifest = JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8'));
          const id = filename.slice(0, 64), record = manifest.media?.[id];
          const bytes = await readFile(file), artifact = JSON.parse(bytes.toString('utf8'));
          if (manifest.version !== 1 || record?.processed !== true || record.status !== 'READY' || record.templateFile !== filename ||
              digest(bytes) !== record.templateSha256 || bytes.length > 256 * 1024 || artifact.version !== 1 || artifact.mediaId !== id) throw new Error();
        }
        available = true;
      } catch {reason = 'missing, empty or invalid test image artifact';}
    }
    media.push({entryId: String(entry._id), word: safe(entry.word), field, reference: local ?? `sha256:${digest(raw)}`,
      required, available, reason});
    return local ?? raw;
  };
  replacements.videoUrl = await check(entry.videoUrl, 'videoUrl');
  for (const field of ['thumbnailUrl', 'templateUrl']) {
    if (entry[field] != null && entry[field] !== '') replacements[field] = await check(entry[field], field);
  }
  for (const field of ['imageUrls', 'templateUrls']) {
    if (entry[field] == null) continue;
    if (!Array.isArray(entry[field])) {await check(null, field); continue;}
    replacements[field] = [];
    for (const value of entry[field]) replacements[field].push(await check(value, field));
  }
  // Camera templates are derived at runtime, not dictionary content; absence allows the app's NO_TEMPLATE flow.
  const id = /^\/sign-media\/([a-f0-9]{64})\.mp4$/.exec(replacements.videoUrl)?.[1];
  if (id) await check(`/sign-media/tpl/${id}.json`, 'derivedTemplate', false);
  return {media, replacements};
}

/** Source is used only for finds; all mutations and the audit summary share a target-only transaction. */
export async function syncProdEntriesToTest(sourceDatabase: ReadOnlySource, target: Db, options: SyncOptions) {
  const source = createReadOnlySource(sourceDatabase);
  if (!/^signvoice_test(?:_|$)/.test(target.databaseName) || source.databaseName === target.databaseName) throw new Error('Unsafe sync target.');
  const sourceEntries = await source.collection('dictionary_entries').find({}, {maxTimeMS: 30000}).toArray();
  const sourceCategories = await source.collection('categories').find({}, {maxTimeMS: 30000}).toArray();
  const sourceById = new Map(sourceCategories.map(row => [String(row._id), row]));
  const sourceNames = new Map<string, Document[]>();
  for (const row of sourceCategories) sourceNames.set(normalize(row.name), [...(sourceNames.get(normalize(row.name)) ?? []), row]);
  const mediaCache = new Map<string, Awaited<ReturnType<typeof inspectMedia>>>();
  const run = async (session?: ClientSession) => {
    const report = {scanned: sourceEntries.length, existing: 0, missing: 0, eligible: 0, inserted: 0, categoriesCreated: 0,
      mediaSkipped: 0, categoriesToCreate: [] as string[],
      ambiguous: [] as {entryId: string; word: string; reason: string}[], media: [] as Media[]};
    const categories = await target.collection('categories').find({}, {session}).toArray();
    const entries = await target.collection('dictionary_entries').find({}, {session}).toArray();
    const targetCategories = new Map(categories.map(row => [String(row._id), row]));
    const targetNames = new Map<string, Document[]>();
    for (const row of categories) targetNames.set(normalize(row.name), [...(targetNames.get(normalize(row.name)) ?? []), row]);
    const key = (row: Document, byId: Map<string, Document>) => {
      const category = byId.get(String(row.categoryId));
      return normalize(row.word) && normalize(category?.name) ? JSON.stringify([normalize(row.word), normalize(category?.name)]) : undefined;
    };
    const sourceKeys = new Map<string, Document[]>(), targetKeys = new Map<string, Document[]>();
    for (const [rows, byId, keys] of [[sourceEntries, sourceById, sourceKeys], [entries, targetCategories, targetKeys]] as const) {
      for (const row of rows) {const k = key(row, byId); if (k) keys.set(k, [...(keys.get(k) ?? []), row]);}
    }
    const creations = new Map<string, Document>(), resolved = new Map<string, Document>();
    const resolveCategory = (id: unknown, visiting = new Set<string>()): Document => {
      const sourceId = String(id), row = sourceById.get(sourceId), name = normalize(row?.name);
      if (!row || !name) throw new Error('missing category reference');
      if (visiting.has(sourceId)) throw new Error('cyclic category hierarchy');
      if ((sourceNames.get(name)?.length ?? 0) !== 1 || (targetNames.get(name)?.length ?? 0) > 1) throw new Error('ambiguous category name');
      if (resolved.has(sourceId)) return resolved.get(sourceId)!;
      visiting.add(sourceId);
      const parent = row.parentId == null ? undefined : resolveCategory(row.parentId, visiting);
      const existing = targetNames.get(name)?.[0];
      if (existing) {
        if (existing.status !== row.status || String(existing.parentId ?? '') !== String(parent?._id ?? '')) throw new Error('category status or hierarchy conflict');
        resolved.set(sourceId, existing); return existing;
      }
      if (typeof row.slug !== 'string' || !/^[a-z0-9-]+$/.test(row.slug) ||
          categories.some(category => category.slug === row.slug) || [...creations.values()].some(category => category.slug === row.slug)) throw new Error('category slug conflict');
      const {_id: ignored, parentId: ignoredParent, ...content} = row;
      void ignored; void ignoredParent;
      const created = {...content, _id: new ObjectId(), wordCount: 0, mutationVersion: 0, ...(parent ? {parentId: parent._id} : {})};
      creations.set(sourceId, created); resolved.set(sourceId, created); return created;
    };
    const pending: {source: Document; copy: Document}[] = [];
    const entryIds = new Map<string, ObjectId>();
    const skip = (row: Document, reason: string) => report.ambiguous.push({entryId: String(row._id), word: safe(row.word), reason});
    for (const row of sourceEntries) {
      const k = key(row, sourceById), matches = k ? targetKeys.get(k) ?? [] : [];
      if (!k) {skip(row, 'missing word/category'); continue;}
      if ((sourceKeys.get(k)?.length ?? 0) > 1) {skip(row, 'duplicate source word/category'); continue;}
      if (matches.length > 1) {skip(row, 'duplicate target word/category'); continue;}
      if (matches.length === 1) {report.existing++; entryIds.set(String(row._id), matches[0]._id); continue;}
      report.missing++;
      try {
        const category = resolveCategory(row.categoryId);
        const topic = row.topicId == null ? undefined : resolveCategory(row.topicId);
        let inspection = mediaCache.get(String(row._id));
        if (!inspection) {inspection = await inspectMedia(row, options); mediaCache.set(String(row._id), inspection);}
        report.media.push(...inspection.media);
        if (inspection.media.some(media => media.required && !media.available)) {report.mediaSkipped++; continue;}
        const copy: Document = {...row, ...inspection.replacements, _id: new ObjectId(), categoryId: category._id,
          ...(topic ? {topicId: topic._id} : {}), createdBy: null, viewCount: 0, favoriteCount: 0};
        // Production users are not test users. Editorial decisions (including their historical reviewer) stay verbatim.
        delete copy.lastModifiedBy;
        pending.push({source: row, copy}); entryIds.set(String(row._id), copy._id);
      } catch (error) {skip(row, error instanceof Error ? error.message : 'invalid mapping');}
    }
    // Drop unresolved cross-database relations, including dependents of a skipped entry, by skipping the whole entry.
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = pending.length - 1; i >= 0; i--) {
        const row = pending[i].source;
        if (row.relatedWords != null && (!Array.isArray(row.relatedWords) || row.relatedWords.some((link: Document) => !entryIds.has(String(link?.entryId))))) {
          skip(row, 'unresolved related entry'); entryIds.delete(String(row._id)); pending.splice(i, 1); changed = true;
        }
      }
    }
    const needed = new Set<string>();
    const need = (id: unknown) => {
      const row = [...creations.values()].find(category => String(category._id) === String(id));
      if (row && !needed.has(String(row._id))) {needed.add(String(row._id)); if (row.parentId) need(row.parentId);}
    };
    for (const row of pending) {need(row.copy.categoryId); if (row.copy.topicId) need(row.copy.topicId);}
    const newCategories = [...creations.values()].filter(row => needed.has(String(row._id)));
    report.categoriesToCreate = newCategories.map(row => safe(row.name));
    report.eligible = pending.length;
    if (!options.apply) return report;
    if (newCategories.length) await target.collection('categories').insertMany(newCategories, {session});
    for (const {source: original, copy} of pending) {
      if (Array.isArray(original.relatedWords)) copy.relatedWords = original.relatedWords.map((link: Document) => ({...link, entryId: entryIds.get(String(link.entryId))}));
      await target.collection('dictionary_entries').insertOne(copy, {session}); report.inserted++;
    }
    report.categoriesCreated = newCategories.length;
    for (const id of new Set(pending.map(row => String(row.copy.categoryId)))) {
      const categoryId = new ObjectId(id);
      const wordCount = await target.collection('dictionary_entries').countDocuments({categoryId, status: 'PUBLISHED'}, {session});
      await target.collection('categories').updateOne({_id: categoryId}, {$set: {wordCount, updatedAt: new Date()}, $inc: {mutationVersion: 1}}, {session});
    }
    const now = new Date();
    await target.collection('audit_logs').insertOne({action: 'ENTRY_CREATE', actorRole: 'SYSTEM', severity: 'INFO',
      resourceType: 'DictionaryEntry', success: true, timestamp: now, createdAt: now,
      details: {operation: 'SYNC_PROD_ENTRIES_TO_TEST', scanned: report.scanned, inserted: report.inserted,
        categoriesCreated: report.categoriesCreated, mediaSkipped: report.mediaSkipped, ambiguous: report.ambiguous.length}}, {session});
    return report;
  };
  if (!options.apply) return run();
  const session = target.client.startSession();
  try {return await session.withTransaction(() => run(session), {readConcern: {level: 'snapshot'}, writeConcern: {w: 'majority'}});}
  finally {await session.endSession();}
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const args = process.argv.slice(2), parsed = parseSyncArguments(args);
    const source = parse(readFileSync(path.resolve(parsed.sourceEnvFile)));
    const target = parse(readFileSync(path.resolve(parsed.targetEnvFile)));
    const options = validateSyncEnvironment(source, target, args);
    if (!(await stat(options.targetMediaDir)).isDirectory()) throw new Error('Test image artifact directory required.');
    const sourceClient = new MongoClient(source.MONGODB_URI!, {serverSelectionTimeoutMS: 15000, readPreference: 'primary'});
    const targetClient = new MongoClient(target.MONGODB_URI!, {serverSelectionTimeoutMS: 15000});
    try {
      await sourceClient.connect();
      const sourceDatabase = createReadOnlySource(sourceClient.db('signvoice'));
      await verifySourcePrivileges(sourceDatabase, options.sourceReadwriteAcknowledged);
      await targetClient.connect();
      console.log(JSON.stringify(await syncProdEntriesToTest(sourceDatabase, targetClient.db('signvoice_test'), options), null, 2));
    } finally {await sourceClient.close(); await targetClient.close();}
  }).catch(() => {
    console.error('Dictionary sync refused or failed; verify pinned targets, read-only source credentials (or explicit --source-readwrite-acknowledged), test image artifacts and confirmation. Connection details hidden.');
    process.exitCode = 1;
  });
}
