/** OFFLINE DRY-RUN ONLY. No database client, network, env/config loading or apply mode.
 * Future use (NOT run during V117): node V117-merge-plan.mjs approved.json snapshot.json output-prefix
 * snapshot: {collections:{dictionary_entries:[...], ...}, sourceFingerprints:{...}}
 * Mongo exports must use canonical EJSON ({$oid:...}); retain all fields in before-images.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const id = value => typeof value === 'string' ? value : value?.$oid;
const uniq = values => [...new Map(values.map(value => [JSON.stringify(value), value])).values()];
const read = path => JSON.parse(fs.readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));

// Each selector describes a future read query, NEVER an executed query.
const references = [
  ['dictionary_entries', ['relatedWords[].entryId'], 'Remap relatedWords; remove self links; preserve relationship types.'],
  ['learning_sign_collections', ['entryIds[]', 'moderationSnapshot.entryIds[]'], 'Stable dedup of current and moderation snapshot memberships; preserve owner/share/import IDs and moderation version.'],
  ['learning_word_progress', ['entryId'], 'Unique userId+entryId: collision blocks plan; owner must approve a per-user reconciliation preserving stage/due/camera history, never summing mastery.'],
  ['learning_sign_notes', ['entryId'], 'Unique userId+entryId: collision blocks; preserve both texts in owner-reviewed resolution.'],
  ['favorites', ['entryId'], 'Unique userId+entryId: collision blocks; recompute favoriteCount after resolution.'],
  ['search_history', ['entryId'], 'Preserve history, dates and view counts.'],
  ['conversations', ['messages.entryReferences[]'], 'Retain historical conversation references and message text via durable ID mapping; no free-text replacement.'],
  ['learning_events', ['entryId'], 'Immutable history: keep original IDs with mapping; do not rewrite events or unique quiz/practice receipts.'],
  ['scoringreports', ['entryId'], 'Keep original ID/template evidence; resolve via mapping; unique user/entry/template/version/day must survive.'],
  ['learning_review_quizzes', ['questions', 'answers', 'captures', 'hintedEntries', 'recallResponses', 'result'], 'Mixed fields: inspect all nested exact IDs locally, freeze writes, abandon/reissue affected DRAFTs; retain completed snapshots and grading receipts via mapping.'],
  ['learning_practice_sessions', ['questions', 'firstAttemptCorrectByEntry', 'completion'], 'Inspect targetEntryId/options.entryId/map keys/completion.updated.entryId; expire/reissue OPEN sessions, preserve completed attempts/media/camera receipts via mapping.'],
  ['sentence_units', ['constituentEntryIds[]'], 'Ordered substitution, NO dedup: repeated words are meaningful; contentVersion/unlock revalidation required.'],
  ['sentence_progress', ['unitId'], 'Indirect: query unitId in affected sentence units; retain historical contentVersion; owner must approve continuity.'],
  ['sentence_exercises', ['unitId'], 'Indirect: invalidate/reissue active exercises for affected units, preserve submitted receipts/options/orderings.'],
  ['learning_enrollments', ['topicId'], 'Indirect: users enrolled in affected categories; preserve enrollment/unlock; reconcile category counts and topic memberships.'],
  ['learning_personal_words', ['collectionId'], 'Indirect: collectionId in affected collections; personal words have no dictionary entryId, do not rewrite names/media/notes.'],
  ['collection_imports', ['collectionId'], 'Indirect: affected collectionId; preserve saver counters.'],
  ['collection_reports', ['collectionId'], 'Indirect: affected collectionId; preserve reports and moderation evidence.'],
  ['categories', ['_id'], 'Indirect: categoryId in affected dictionary entries; reconcile counts, preserve lesson/topic membership and access.'],
  ['dictionary_revision', ['_id'], 'Refresh global dictionary revision after atomic remap; invalidate clients/offline caches.'],
];

function makePlan(decisions, snapshot) {
  assert.equal(decisions.task, 'V117'); assert.equal(decisions.version, 2);
  assert.equal(decisions.ownerApproved, true, 'Unapproved suggestion is rejected');
  assert.ok(typeof decisions.approvedBy === 'string' && decisions.approvedBy.trim());
  assert.ok(Number.isFinite(Date.parse(decisions.approvedAt)), 'Approval date required');
  assert.deepEqual(snapshot.sourceFingerprints, decisions.sourceFingerprints, 'Snapshot provenance differs');
  assert.ok(Array.isArray(decisions.groups));
  const approved = decisions.groups.filter(g => g.decision === 'merge');
  assert.ok(approved.length, 'No merge decisions');
  const collections = snapshot.collections;
  assert.ok(collections && Array.isArray(collections.dictionary_entries), 'Full local export required');
  const conflicts = [], mappings = {}, groups = new Set(), allIds = new Set();
  const dictionary = new Map(collections.dictionary_entries.map(row => [id(row._id), row]));
  for (const g of approved) {
    assert.equal(g.ownerApproved, true, 'Each merge requires explicit approval');
    assert.ok(!groups.has(g.groupId)); groups.add(g.groupId);
    assert.equal(g.confidence, 'Q1');
    assert.ok(g.canonicalName?.trim() && g.canonicalName.length <= 200);
    assert.ok(Array.isArray(g.duplicateIds) && g.duplicateIds.length);
    const memberIds = g.members.map(m => m.id);
    assert.ok(memberIds.includes(g.canonicalId));
    assert.deepEqual([...g.duplicateIds].sort(), memberIds.filter(v => v !== g.canonicalId).sort());
    for (const value of [g.canonicalId, ...g.duplicateIds]) {
      assert.match(value, /^[0-9a-f]{24}$/); assert.ok(!allIds.has(value), 'Overlapping groups forbidden');
      allIds.add(value); assert.ok(dictionary.has(value), 'Entry missing from snapshot');
    }
    assert.equal(g.keepMedia?.status, 'READY');
    assert.match(g.keepMedia.templateSha256, /^[0-9a-f]{64}$/);
    assert.ok(g.members.some(m => m.id === g.keepMedia.entryId && m.mediaId === g.keepMedia.mediaId && m.status === 'READY'));
    for (const duplicate of g.duplicateIds) mappings[duplicate] = g.canonicalId;
  }
  const batch = hash(approved), operations = [];
  const patch = (collection, before, after) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    const previous = operations.find(op => op.collection === collection && op.id === id(before._id));
    if (previous) { previous.after = after; previous.afterHash = hash(after); return; }
    operations.push({collection, id: id(before._id), beforeHash: hash(before), afterHash: hash(after), before: clone(before), after});
  };
  for (const g of approved) {
    const before = dictionary.get(g.canonicalId), after = clone(before);
    after.word = g.canonicalName;
    after.aliases = uniq([...(after.aliases || []), ...g.aliases]);
    after.tags = uniq([...(after.tags || []), ...g.aliases]); // existing text index indexes tags, not aliases
    assert.ok(after.aliases.length <= 20 && after.aliases.every(v => typeof v === 'string' && v.length && v.length <= 200));
    const mediaEntry = dictionary.get(g.keepMedia.entryId);
    assert.ok(/^https?:\/\//.test(mediaEntry.videoUrl), 'Backend requires an approved absolute media URL');
    after.videoUrl = mediaEntry.videoUrl;
    after.thumbnailUrl = mediaEntry.thumbnailUrl;
    // Combine relatedWords changes later in one operation to avoid stale beforeHash.
    after.relatedWords = (after.relatedWords || []).map(r => ({...r, entryId: mappings[id(r.entryId)] ? {$oid:mappings[id(r.entryId)]} : r.entryId})).filter(r => id(r.entryId) !== g.canonicalId);
    patch('dictionary_entries', before, after);
    for (const duplicate of g.duplicateIds) {
      const old = dictionary.get(duplicate), next = clone(old);
      const priorMerge = (next.notes || '').match(/\[MERGED:([0-9a-f]{24});/);
      assert.ok(!priorMerge || priorMerge[1] === g.canonicalId, 'Duplicate already merged to another canonical');
      // Current schema has ARCHIVED, no MERGED enum/mergedInto field. Durable marker
      // records merge without deleting; a future resolver feature must read mapping.
      next.status = 'ARCHIVED';
      const marker = `[MERGED:${g.canonicalId};V117:${batch}]`;
      if (!(next.notes || '').includes(marker)) next.notes = `${next.notes || ''}\n${marker}`.trim();
      assert.ok(next.notes.length <= 2000, 'Notes limit: do not truncate user data');
      patch('dictionary_entries', old, next);
    }
  }
  for (const before of collections.dictionary_entries) {
    const previous = operations.find(op => op.collection === 'dictionary_entries' && op.id === id(before._id));
    const after = clone(previous?.after || before);
    if (!Array.isArray(after.relatedWords)) continue;
    if (!previous && !after.relatedWords.some(r => mappings[id(r.entryId)])) continue;
    after.relatedWords = uniq(after.relatedWords.map(r => ({...r,
      entryId: mappings[id(r.entryId)] ? {$oid:mappings[id(r.entryId)]} : r.entryId
    })).filter(r => id(r.entryId) !== id(after._id)));
    patch('dictionary_entries', before, after);
  }
  function replace(value, stableDedup = false) {
    if (Array.isArray(value)) { const result = value.map(v => replace(v)); return stableDedup ? uniq(result) : result; }
    if (id(value) && mappings[id(value)]) return typeof value === 'string' ? mappings[value] : {$oid:mappings[id(value)]};
    return value;
  }
  const fieldRules = {
    learning_sign_collections: ['entryIds', 'moderationSnapshot.entryIds'],
    learning_word_progress: ['entryId'], learning_sign_notes: ['entryId'], favorites: ['entryId'],
    search_history: ['entryId'], sentence_units: ['constituentEntryIds'],
  };
  for (const [collection, paths] of Object.entries(fieldRules)) {
    if (!Array.isArray(collections[collection])) { conflicts.push(`${collection}: missing export (empty array required if empty)`); continue; }
    const resulting = [];
    for (const before of collections[collection]) {
      const after = clone(before);
      for (const path of paths) {
        const parts = path.split('.'); let parent = after;
        for (const key of parts.slice(0,-1)) parent = parent?.[key];
        const key = parts.at(-1);
        if (parent && key in parent) parent[key] = replace(parent[key], collection === 'learning_sign_collections');
      }
      resulting.push(after); patch(collection, before, after);
    }
    if (['learning_word_progress','learning_sign_notes','favorites'].includes(collection)) {
      const keys = new Set();
      for (const row of resulting) {
        const key = `${id(row.userId)}|${id(row.entryId)}`;
        if (keys.has(key)) conflicts.push(`${collection}: unique collision ${key}; explicit per-user resolution required`);
        keys.add(key);
      }
    }
  }
  // Full affected-type report, including opaque historical and indirect references.
  // Literal scan is intentionally conservative; paths/query recipes explain the follow-up.
  const needles = [...allIds], affectedUnits = new Set((collections.sentence_units || [])
    .filter(row => row.constituentEntryIds?.some(v => allIds.has(id(v)))).map(row => id(row._id)));
  const affectedCollections = new Set((collections.learning_sign_collections || [])
    .filter(row => needles.some(v => JSON.stringify(row).includes(v))).map(row => id(row._id)));
  const topics = new Set([...allIds].map(v => id(dictionary.get(v).categoryId)).filter(Boolean));
  const queryReport = references.map(([collection, paths, policy]) => {
    const rows = collections[collection];
    if (!Array.isArray(rows)) conflicts.push(`${collection}: export missing, impact unknown`);
    const indirect = ['sentence_progress','sentence_exercises'].includes(collection) ? [...affectedUnits]
      : ['learning_personal_words','collection_imports','collection_reports'].includes(collection) ? [...affectedCollections]
      : ['learning_enrollments','categories'].includes(collection) ? [...topics] : needles;
    const affected = collection === 'dictionary_revision' ? (rows || []) : (rows || []).filter(row => indirect.some(v => JSON.stringify(row).includes(v)));
    return {collection, paths, query: `find OR over listed paths using $in of ${JSON.stringify(indirect)}; Mixed fields require recursive exact-ID inspection incl. map keys`,
      count: Array.isArray(rows) ? affected.length : null, recordIds: affected.map(row => id(row._id)), policy};
  });
  // These operations need separate schema/application support and policy approval.
  // Plan is intentionally fail-closed until runtime resolver and continuity work exists.
  const prerequisites = ['Owner-reviewed sign equivalence and current READY artifact hashes',
    'Read-by-old-ID merge resolver + search tags/aliases + ordered lesson/topic membership policy implemented in a separate task',
    'Resolve every unique collision without data loss; preserve history and camera/template lineage',
    'Freeze affected quiz/practice writes, reissue active sessions; sentence version/unlock continuity approved',
    'Backup/restore rehearsal; transaction/CAS executor with journal and cache/revision refresh implemented separately'];
  const plan = {task:'V117', mode:'DRY_RUN_ONLY', batch, status:conflicts.length?'BLOCKED':'PREPARED_REQUIRES_SAFETY_CHECKLIST',
    mappings, conflicts, prerequisites, queryReport, operations,
    applyProtocol:'For each operation: current hash==afterHash => already applied, skip; ==beforeHash => replace exact _id with CAS in transaction; otherwise abort. Journal batch+collection+id uniquely. Never delete dictionary entries. No executor included.'};
  const undo = {task:'V117', mode:'UNDO_PLAN_ONLY', batch, entries:operations.map(op => ({collection:op.collection,id:op.id,
    expectedCurrentHash:op.afterHash, restoreHash:op.beforeHash, restore:op.before})),
    protocol:'Reverse transaction order; skip if already restoreHash, restore only at expectedCurrentHash, otherwise abort concurrent modification; include journal and derived caches/revisions. These are actual before-images from supplied local export, not a live backup.'};
  return {plan, undo};
}

const [decisionsPath, snapshotPath, outputPrefix, ...extra] = process.argv.slice(2);
assert.ok(decisionsPath && snapshotPath && outputPrefix && !extra.length, 'Usage: approved.json snapshot.json output-prefix (offline only)');
const result = makePlan(read(decisionsPath), read(snapshotPath));
// Identical reruns reuse output; a changed plan never overwrites an earlier undo.
function writeOnce(path, value) {
  const bytes = JSON.stringify(value,null,2);
  if (fs.existsSync(path)) { assert.equal(fs.readFileSync(path,'utf8'), bytes, 'Existing output differs; choose a fresh prefix'); return; }
  fs.writeFileSync(path, bytes, {flag:'wx'});
}
writeOnce(`${outputPrefix}-undo.json`, result.undo);
writeOnce(`${outputPrefix}-plan.json`, result.plan);
console.log(JSON.stringify({mode:'DRY_RUN_ONLY',status:result.plan.status,operations:result.plan.operations.length,conflicts:result.plan.conflicts.length}));
if (result.plan.conflicts.length) process.exitCode = 2;
