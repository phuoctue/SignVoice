const {BSON, MongoClient} = require('mongodb');
const {createHash} = require('node:crypto');

const COLLECTIONS = Object.freeze([
  'users', 'roles', 'user_settings', 'auth_sessions', 'session_chains', 'guest_trials',
  'oauthstates', 'nativegooglechallenges', 'account_operation_locks', 'contentreports', 'scoringreports',
  'guest_retention_activation', 'guest_media_cleanup', 'guest_cleanup_control',
  'guest_lifecycle_outbox', 'guest_lifecycle_counter', 'audit_logs', 'conversations',
  'categories', 'dictionary_entries', 'dictionary_revision', 'favorites', 'search_history',
  'collection_imports', 'collection_reports', 'learning_sign_collections', 'learning_sign_notes',
  'learning_enrollments', 'learning_word_progress', 'learning_personal_words', 'sentence_units',
  'sentence_progress', 'sentence_exercises', 'learning_events', 'learning_practice_sessions',
  'learning_review_quizzes', 'learning_admin_backups', 'reward_definitions', 'reward_grants',
  'reward_vouchers', 'reward_evaluations', 'user_notifications', 'notification_devices',
]);
const MAGIC = Buffer.from('SVBAK001');
const HEADER_BYTES = MAGIC.length + 12;
const TAG_BYTES = 16;
const sha256 = () => createHash('sha256');
const encode = record => `${JSON.stringify(record)}\n`;
const serialize = value => BSON.EJSON.serialize(value, {relaxed: false});

function encryptionKey(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || '')) throw new Error('BACKUP_ENCRYPTION_KEY must be 64 hex characters');
  return Buffer.from(value, 'hex');
}
function databaseName(value) {
  if (!/^[a-zA-Z0-9_-]{1,63}$/.test(value || '') || /^(admin|local|config)$/i.test(value)) {
    throw new Error('Explicit non-system database name required');
  }
  return value;
}
function uriDatabase(uri) {
  if (!/^mongodb(?:\+srv)?:\/\//.test(uri || '')) throw new Error('MongoDB URI required in environment');
  // Do not print or include the URI in an error, including parser/driver errors.
  const match = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)(?:\?|$)/);
  try { return match?.[1] ? databaseName(decodeURIComponent(match[1])) : undefined; }
  catch { throw new Error('Invalid database in MongoDB URI'); }
}
function mongoClient(uri) {
  uriDatabase(uri);
  return new MongoClient(uri, {serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000,
    socketTimeoutMS: 120000});
}

module.exports = {COLLECTIONS, MAGIC, HEADER_BYTES, TAG_BYTES, sha256, encode, serialize,
  encryptionKey, databaseName, uriDatabase, mongoClient};
