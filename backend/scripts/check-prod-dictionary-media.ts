#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import {stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose from 'mongoose';
import type {Db} from 'mongodb';

export function parseMediaArguments(args: string[]) {
  const options: {envFile?: string; mediaDir?: string; out?: string} = {};
  const names = {'--env-file': 'envFile', '--media-dir': 'mediaDir', '--out': 'out'} as const;
  for (let i = 0; i < args.length; i++) {
    const key = Object.hasOwn(names, args[i]) ? names[args[i] as keyof typeof names] : undefined;
    const value = args[++i];
    if (!key || options[key] !== undefined || !value?.trim() || value.startsWith('--')) {
      throw new Error('Invalid media check arguments.');
    }
    options[key] = value;
  }
  if (!options.out) throw new Error('Media check requires --out.');
  return {...options, out: options.out};
}

/** Same offline target guard as create-prod-indexes.ts, without importing application models. */
export function validateProdMediaEnvironment(source: NodeJS.ProcessEnv) {
  try {
    const uri = source.MONGODB_URI!;
    const url = new URL(uri);
    const allowed = new Set(['retrywrites', 'w', 'appname', 'authsource', 'maxpoolsize', 'readpreference',
      'wtimeoutms', 'serverselectiontimeoutms']);
    const seen = new Set<string>();
    for (const [key, value] of url.searchParams) {
      const name = key.toLowerCase();
      if (!allowed.has(name) || seen.has(name) || name === 'authsource' && value !== 'admin') throw new Error();
      seen.add(name);
    }
    const target = new mongoose.mongo.MongoClient(uri).options;
    if (url.protocol !== 'mongodb+srv:' || target.srvHost !== 'cluster0.mkxvifd.mongodb.net' ||
        target.dbName !== 'signvoice' || decodeURIComponent(url.pathname.slice(1)) !== 'signvoice' ||
        target.tls !== true || target.proxyHost || url.hash || source.SIGNVOICE_LOCAL_ATLAS ||
        source.DEPLOY_TARGET && source.DEPLOY_TARGET !== 'render-prod' ||
        source.PROD_ATLAS_CLUSTER_HOST && source.PROD_ATLAS_CLUSTER_HOST !== target.srvHost ||
        source.TEST_ATLAS_CLUSTER_HOST === target.srvHost) throw new Error();
  } catch {throw new Error('Production media target refused; verify approved host, database and options.');}
}

type Entry = {
  status?: unknown; word?: unknown; videoUrl?: unknown; thumbnailUrl?: unknown; imageUrls?: unknown;
  contentSource?: unknown; referenceMissing?: unknown;
};
const missingGroup = () => ({entries: 0, references: 0, words: [] as string[]});

/** No stored URLs or driver errors enter the report, even from malformed word fields. */
function safeWord(value: unknown) {
  if (typeof value !== 'string') return '[missing word]';
  return value.replace(/[a-z][a-z0-9+.-]*:\S*/gi, '[redacted]')
    .replace(/\p{Cc}/gu, ' ').slice(0, 200);
}

function mediaFilename(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  // Match the raw path before URL parsing can normalize traversal or escapes.
  const mediaPath = value.startsWith('/') ? value : /^https?:\/\/[^/?#@\\\s]+(\/.*)$/i.exec(value)?.[1];
  const match = mediaPath && /^\/sign-media\/([a-f0-9]{64}(?:-[1-5])?\.(?:mp4|jpg))$/.exec(mediaPath);
  if (!match) return;
  try {if (!value.startsWith('/')) new URL(value);} catch {return;}
  return match[1];
}

async function requireMediaDirectory(directory: string) {
  try {if ((await stat(directory)).isDirectory()) return; } catch { /* Hide local paths. */ }
  throw new Error('Packaged media directory unavailable.');
}

/** Native find only: no models, hooks, startup services, automatic DDL or mutations. */
export async function checkDictionaryMedia(db: Db, directory: string) {
  await requireMediaDirectory(directory);
  const report = {
    total: 0, published: 0, others: 0, allMediaPresent: 0,
    status: {PUBLISHED: 0, DRAFT: 0, ARCHIVED: 0, OTHER: 0, UNSET: 0},
    contentSource: {AI_DRAFT: 0, HUMAN: 0, OTHER: 0, UNSET: 0},
    referenceMissing: 0,
    missingVideo: missingGroup(), missingThumbnail: missingGroup(), missingImages: missingGroup(),
    publishedMissingVideo: missingGroup(),
  };
  const files = new Map<string, boolean>();
  const available = async (value: unknown) => {
    const name = mediaFilename(value);
    if (!name) return false;
    if (!files.has(name)) {
      try {files.set(name, (await stat(path.join(directory, name))).isFile());}
      catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) {
          throw new Error('Unable to inspect packaged media.');
        }
        files.set(name, false);
      }
    }
    return files.get(name)!;
  };
  const recordMissing = (group: ReturnType<typeof missingGroup>, references: number, word: unknown) => {
    if (!references) return;
    group.entries++;
    group.references += references;
    if (group.words.length < 50) group.words.push(safeWord(word));
  };
  const cursor = db.collection<Entry>('dictionary_entries').find({}, {
    projection: {_id: 0, status: 1, word: 1, videoUrl: 1, thumbnailUrl: 1, imageUrls: 1, contentSource: 1, referenceMissing: 1},
    batchSize: 50,
  });
  try {
    for await (const entry of cursor) {
      report.total++;
      const published = entry.status === 'PUBLISHED';
      if (published) report.published++; else report.others++;
      const status = entry.status === 'PUBLISHED' || entry.status === 'DRAFT' || entry.status === 'ARCHIVED'
        ? entry.status : entry.status == null ? 'UNSET' : 'OTHER';
      const source = entry.contentSource === 'AI_DRAFT' || entry.contentSource === 'HUMAN'
        ? entry.contentSource : entry.contentSource == null ? 'UNSET' : 'OTHER';
      report.status[status]++;
      report.contentSource[source]++;
      if (entry.referenceMissing === true) report.referenceMissing++;
      const videoMissing = await available(entry.videoUrl) ? 0 : 1;
      const thumbnailMissing = entry.thumbnailUrl == null || entry.thumbnailUrl === '' || await available(entry.thumbnailUrl) ? 0 : 1;
      let imagesMissing = 0;
      if (Array.isArray(entry.imageUrls)) {
        for (const value of entry.imageUrls) if (!await available(value)) imagesMissing++;
      } else if (entry.imageUrls != null) imagesMissing++;
      if (!videoMissing && !thumbnailMissing && !imagesMissing) report.allMediaPresent++;
      recordMissing(report.missingVideo, videoMissing, entry.word);
      recordMissing(report.missingThumbnail, thumbnailMissing, entry.word);
      recordMissing(report.missingImages, imagesMissing, entry.word);
      if (published) recordMissing(report.publishedMissingVideo, videoMissing, entry.word);
    }
  } finally {await cursor.close();}
  return report;
}

export async function writeMediaReport(report: Awaited<ReturnType<typeof checkDictionaryMedia>>, out: string, log = console.log) {
  const summary = JSON.stringify(report, null, 2);
  await writeFile(out, summary + '\n', {mode: 0o600});
  log('Production dictionary media: read-only; database signvoice.');
  log(summary);
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const options = parseMediaArguments(process.argv.slice(2));
    const file = options.envFile === undefined ? path.resolve(__dirname, '../.env.production.local') : path.resolve(options.envFile);
    const source = parse(readFileSync(file));
    validateProdMediaEnvironment(source);
    // Same repo/.runtime root as src/routes/sign-media.routes.ts (one directory deeper).
    const directory = options.mediaDir === undefined ? path.resolve(__dirname, '../../.runtime/sign-library-media') : path.resolve(options.mediaDir);
    await requireMediaDirectory(directory);
    const client = new mongoose.mongo.MongoClient(source.MONGODB_URI!, {serverSelectionTimeoutMS: 15000});
    try {
      await client.connect();
      await writeMediaReport(await checkDictionaryMedia(client.db('signvoice'), directory), path.resolve(options.out));
    } finally {await client.close();}
  }).catch(() => {
    console.error('Production dictionary media check refused or failed; verify env file, target, media directory and --out. Connection details hidden.');
    process.exitCode = 1;
  });
}
