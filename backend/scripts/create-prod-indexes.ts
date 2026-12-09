#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose, {Connection, IndexDefinition, IndexOptions} from 'mongoose';
import '../src/models';
import '../src/models/AccountDeletion.model';
import '../src/models/CollectionImport.model';
import '../src/models/ContentReport.model';
import '../src/models/GuestCleanupControl.model';
import '../src/models/GuestLifecycle.model';
import '../src/models/GuestMediaCleanup.model';
import '../src/models/GuestRetentionActivation.model';
import '../src/models/GuestTrial.model';
import '../src/models/Learning.model';
import '../src/models/LearningAdminBackup.model';
import '../src/models/LearningEvent.model';
import '../src/models/LibraryRevision.model';
import '../src/models/NativeGoogleChallenge.model';
import '../src/models/Notification.model';
import '../src/models/OAuthState.model';
import '../src/models/PracticeSession.model';
import '../src/models/ReviewQuiz.model';
import '../src/models/Role.model';
import '../src/models/ScoringReport.model';
import '../src/models/SentenceProgress.model';
import '../src/models/SentenceUnit.model';
import '../src/models/SessionChain.model';
import '../src/models/SignCollection.model';

function parseIndexArguments(args: string[]) {
  let apply = false, dryRun = false, confirm: string | undefined;
  let envFile: string | undefined;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--apply' && !apply) apply = true;
    else if (args[i] === '--dry-run' && !dryRun) dryRun = true;
    else if (args[i] === '--confirm' && confirm === undefined && args[i + 1] === 'signvoice') confirm = args[++i];
    else if (args[i] === '--env-file' && envFile === undefined) {
      if (!args[i + 1]?.trim() || args[i + 1].startsWith('--')) throw new Error('Invalid env file argument.');
      envFile = args[++i];
    }
    else throw new Error('Invalid index arguments.');
  }
  if (apply && dryRun || confirm !== undefined && confirm !== 'signvoice') throw new Error('Invalid index arguments.');
  if (apply && confirm !== 'signvoice') throw new Error('Writes require --apply --confirm signvoice.');
  return {apply, envFile};
}

/** Parse locally, like admin-script-guard.cjs; never resolve DNS or echo driver errors. */
export function validateProdIndexEnvironment(source: NodeJS.ProcessEnv, args: string[]) {
  const {apply} = parseIndexArguments(args);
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
  } catch {throw new Error('Production index target refused; verify approved host, database and options.');}
  return {apply};
}

/** Bind every application model to a dedicated connection with implicit DDL disabled. */
export function loadIndexModels(connection: Connection) {
  return Object.values(mongoose.models).map(source => {
    if (connection.models[source.modelName]) return connection.models[source.modelName];
    const schema = source.schema.clone();
    // Optional read index: provision explicitly without adding a sentence readiness prerequisite.
    if (source.modelName === 'SentenceExercise') schema.index({userId: 1, mode: 1, answeredAt: 1}, {name: 'review_day_sentence_budget'});
    schema.set('autoCreate', false);
    schema.set('autoIndex', false);
    return connection.model(source.modelName, schema, source.collection.name);
  }).sort((a, b) => a.collection.name.localeCompare(b.collection.name));
}

function indexName(key: IndexDefinition, options: IndexOptions) {
  return options.name ?? Object.entries(key).map(([field, order]) => `${field}_${order}`).join('_');
}

/** Additive Mongoose createIndexes only; conflicts are reported individually and retained. */
export async function createProdIndexes(connection: Connection, apply: boolean, log: (line: string) => void) {
  let conflicts = 0;
  for (const model of loadIndexModels(connection)) {
    const collection = model.collection.name;
    if (!apply) {
      log(`${collection} _id_ planned`);
      for (const [key, options] of model.schema.indexes()) log(`${collection} ${indexName(key, options)} planned`);
      continue;
    }
    const indexes = await model.collection.indexes().catch((error: {code?: number}) => {
      if (error.code === 26) return [];
      throw new Error('Index metadata unavailable; connection details hidden.');
    });
    // Collections with no declared indexes still need explicit provisioning.
    try {await model.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
    log(`${collection} _id_ ${indexes.length ? 'exists' : 'created'}`);
    if (collection === 'learning_review_quizzes' && indexes.some(index =>
      index.name === 'userId_1_topicId_1' && index.unique === true &&
      JSON.stringify(index.key) === JSON.stringify({userId: 1, topicId: 1}) &&
      JSON.stringify(index.partialFilterExpression) === JSON.stringify({status: 'DRAFT'}))) {
      log(`${collection} userId_1_topicId_1 conflict LEARNING_LEGACY_INDEX_REQUIRES_OWNER_MIGRATION`);
      conflicts++;
    }
    const existing = new Set(indexes.map(index => index.name));
    const report = (error: {code?: number} | null, key: IndexDefinition, options: IndexOptions, name?: string) => {
      const label = indexName(key, options);
      if (error) {
        const reason = error.code === 11000 ? 'DUPLICATE_DATA' : [85, 86].includes(error.code ?? 0) ? 'INDEX_SPEC' : 'INDEX_BUILD_FAILED';
        log(`${collection} ${label} conflict ${reason}`);
        conflicts++;
      } else log(`${collection} ${name ?? label} ${existing.has(name ?? label) ? 'exists' : 'created'}`);
    };
    model.on('index-single-done', report);
    const previousConflicts = conflicts;
    try {await model.createIndexes();}
    catch {
      // Also fail closed if Mongoose fails before emitting a per-index result.
      if (conflicts === previousConflicts) {
        log(`${collection} declared_indexes conflict INDEX_BUILD_FAILED`);
        conflicts++;
      }
    }
    finally {model.off('index-single-done', report);}
  }
  return conflicts;
}

export async function runProdIndexScript(source: NodeJS.ProcessEnv, args: string[], log = console.log) {
  const {apply} = validateProdIndexEnvironment(source, args);
  log(`Production indexes: ${apply ? 'apply' : 'dry-run'}; database signvoice.`);
  const connection = mongoose.createConnection();
  try {
    // A plan is completely offline, including no DNS, collection reads or implicit DDL.
    if (apply) await connection.openUri(source.MONGODB_URI!, {autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 15000});
    const conflicts = await createProdIndexes(connection, apply, log);
    log(`Production indexes: ${conflicts ? 'conflicts require owner action' : apply ? 'complete' : 'plan only; use --apply --confirm signvoice'}.`);
    return conflicts ? 1 : 0;
  } finally {await connection.close();}
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const args = process.argv.slice(2);
    const {envFile} = parseIndexArguments(args);
    // Relative explicit paths resolve from the operator's working directory.
    const file = envFile === undefined ? path.resolve(__dirname, '../.env.production.local') : path.resolve(envFile);
    let source: NodeJS.ProcessEnv;
    try {source = parse(readFileSync(file));}
    catch {throw new Error('Unable to read env file.');}
    process.exitCode = await runProdIndexScript(source, args);
  }).catch(() => {
    console.error('Production index creation refused or failed; verify env file, target, --confirm signvoice and owner conflicts. Connection details hidden.');
    process.exitCode = 1;
  });
}
