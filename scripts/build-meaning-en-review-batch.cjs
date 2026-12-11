// Offline only: consumes owner-exported snapshots; never connects to a database.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const root = process.argv[2];
assert(root, 'Usage: node scripts/build-meaning-en-review-batch.cjs <meaning-en-directory> [batch-number]');
const batchNumber = Number(process.argv[3] ?? 1);
assert(Number.isInteger(batchNumber) && batchNumber >= 1, 'Invalid batch number');
const out = path.join(root, `review-batch-${batchNumber}`);
const inputs = new Set();
function read(name) {
  inputs.add(name);
  return fs.readFileSync(path.join(root, name), 'utf8').replace(/^\uFEFF/, '');
}
const json = name => JSON.parse(read(name));
const key = row => `${row.word.normalize('NFC')}\0${row.category.normalize('NFC')}`;
function csvParse(text) {
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {field += '"'; i++;}
      else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(field.replace(/\r$/, '')); field = '';
      if (c === '\n') {rows.push(row); row = [];}
    } else field += c;
  }
  assert(!quoted, 'Unclosed CSV quote');
  if (field || row.length) {row.push(field.replace(/\r$/, '')); rows.push(row);}
  return rows;
}
const quote = value => `"${String(value).replaceAll('"', '""')}"`;
assert.deepEqual(csvParse('"a,b","a""b","line\nbreak"\r\n'), [['a,b', 'a"b', 'line\nbreak']]);
assert.throws(() => csvParse('"unterminated'));
if (fs.existsSync(path.join(out, 'review.csv'))) {
  const [headers, ...previous] = csvParse(fs.readFileSync(path.join(out, 'review.csv'), 'utf8').replace(/^\uFEFF/, ''));
  const editable = ['expertDecision', 'expertMeaningEn', 'expertNotes', 'reviewer', 'reviewedAt'].map(column => headers.indexOf(column));
  assert(editable.every(index => index >= 0), 'Unknown review sheet; refusing overwrite');
  assert(previous.every(row => editable.every(index => !row[index]?.trim())), 'Expert work exists; refusing overwrite');
}
const sources = json('source-test-20261210.json');
const byId = new Map(sources.map(row => [row.id, row]));
assert.equal(byId.size, sources.length, 'Duplicate source IDs');
const drafts = fs.readdirSync(path.join(root, 'batches')).filter(name => /^batch-\d+\.json$/.test(name)).sort()
  .flatMap(name => json(`batches/${name}`));
const byDraftId = new Map(drafts.map(row => [row.entryId, row]));
const currentRows = json('meaning-en-prod-bywordcat-20261210.json');
const current = new Map(currentRows.map(row => [key(row), row]));
assert.equal(current.size, currentRows.length, 'Ambiguous word/category in current snapshot');
const flagged = new Map();
for (const name of fs.readdirSync(root).filter(name => /^review-low-confidence.*\.csv$/.test(name)).sort()) {
  const [headers, ...rows] = csvParse(read(name));
  for (const values of rows) {
    assert.equal(values.length, headers.length, `Invalid CSV row in ${name}`);
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index]]));
    if (['low', 'medium'].includes(row.confidence)) flagged.set(row.entryId, {...row, sourceFile: name});
  }
}
// Existing review CSVs contain only low items; retain medium items from their translation batches too.
for (const row of drafts) if (row.confidence === 'medium' && !flagged.has(row.entryId)) {
  flagged.set(row.entryId, {...row, sourceFile: 'batches/batch-*.json'});
}
const categories = [
  'Giao tiếp: Chào hỏi và phép lịch sự 1', 'Giao tiếp: Câu hỏi thường ngày 1',
  'Quan hệ: Cha mẹ và con cái 1', 'Quan hệ: Anh chị em và họ hàng 1',
  'Chữ và số: Số nhỏ và hàng chục 1', 'Số lượng: Đếm và cấu tạo số 1',
  'Thời gian: Buổi trong ngày 1', 'Thời gian: Ngày tuần tháng năm 1',
  'Học tập: Trường lớp và thầy cô 1', 'Học tập: Đồ dùng học tập 1',
  'Sinh hoạt: Vệ sinh cá nhân 1', 'Ăn uống: Bữa ăn và thói quen 1',
];
const selected = new Map();
// Later batches skip every entry already sent to an expert in an earlier batch.
const previous = new Set();
for (let n = 1; n < batchNumber; n++) {
  const [headers, ...rows] = csvParse(fs.readFileSync(path.join(root, `review-batch-${n}`, 'review.csv'), 'utf8').replace(/^﻿/, ''));
  assert(headers.includes('entryId'), `review-batch-${n} has no entryId column`);
  for (const values of rows) previous.add(values[headers.indexOf('entryId')]);
}
const proposals = {
  'ả rập (nước ả rập)': 'HOLD: confirm country versus region with the content owner; do not rename to Saudi Arabia without evidence.',
  'áo phao': 'After video check choose one: Puffer jacket - a padded jacket for warmth; OR Life jacket - a vest that helps a person float.',
  'vận động': 'After video check choose one: Exercise - move the body for health; OR Mobilize - encourage people to take action.',
  'sáng': 'If the time-of-day video confirms: Morning - the early part of the day. Otherwise HOLD the bright sense for separate review.',
  'soi': 'After video check choose one: Shine a light - illuminate something to see it; OR Look in a mirror - view your reflection.',
  'sinh hoạt': 'HOLD: obtain a semantic VI definition and matching video context before retaining Daily activities.',
  'dập': 'HOLD: identify flatten, extinguish or strike from the VSL video; replace the combined English senses with that one sense.',
  'cơ sở': 'After video check choose one: Foundation - an underlying basis; OR Facility - a place used for a particular activity.',
  'con chồn': 'HOLD: confirm the animal/species from reference media before using a species-specific English noun.',
};
function add(id, reason) {
  if (selected.has(id) || previous.has(id) || selected.size >= 300) return;
  const source = byId.get(id), draft = byDraftId.get(id);
  assert(source && draft, `Missing source/draft: ${id}`);
  const snapshot = current.get(key(source));
  assert(snapshot, `No local production draft for ${source.word}`);
  const flag = flagged.get(id);
  selected.set(id, {entryId: id, word: source.word, category: source.category, definitionVi: source.definition,
    currentMeaningEn: snapshot.meaningEn, confidence: flag?.confidence ?? draft.confidence,
    suggestedFix: proposals[source.word] ?? (flag ? `Expert must resolve before approval: ${flag.notes}` : 'Retain current draft only if the VI definition and VSL video match; otherwise enter corrected English.'),
    expertDecision: '', expertMeaningEn: '', expertNotes: '', reviewer: '', reviewedAt: '',
    priorityReason: reason, source: flag?.sourceFile ?? 'batches/batch-*.json',
    meaningSource: 'AI_DRAFT', proposedStatus: 'DRAFT'});
}
for (const row of [...flagged.values()].sort((a, b) => (a.confidence === 'low' ? 0 : 1) - (b.confidence === 'low' ? 0 : 1) || a.word.localeCompare(b.word, 'vi'))) add(row.entryId, `${row.confidence}-confidence expert review`);
const order = (a, b) => a.word.localeCompare(b.word, 'vi') || a.id.localeCompare(b.id);
if (batchNumber === 1) {
  for (const category of categories) for (const row of sources.filter(row => row.category === category).sort(order)) add(row.id, 'Foundational first lesson (editorial proxy; no study-count telemetry)');
  for (const row of sources.filter(row => / 1$/.test(row.category)).sort((a, b) => a.category.localeCompare(b.category, 'vi') || order(a, b))) add(row.id, 'Additional first lesson (editorial proxy; no study-count telemetry)');
} else {
  // Proxy without study counts: lowest lesson number first (unnumbered topics count as lesson 1),
  // foundational topics before others, then topic and word order. Only entries with a local draft.
  const lesson = category => Number(/ (\d+)$/.exec(category)?.[1] ?? 1);
  const base = category => category.replace(/ \d+$/, '');
  const foundational = new Set(categories.map(base));
  const rank = row => foundational.has(base(row.category)) ? 0 : 1;
  const candidates = sources.filter(row => current.has(key(row)) && !previous.has(row.id))
    .sort((a, b) => lesson(a.category) - lesson(b.category) || rank(a) - rank(b) || a.category.localeCompare(b.category, 'vi') || order(a, b));
  for (const row of candidates) add(row.id, `Lesson ${lesson(row.category)} (editorial proxy; no study-count telemetry)`);
}
const rows = [...selected.values()];
assert.equal(rows.length, 300);
assert.equal(new Set(rows.map(row => row.entryId)).size, rows.length);
assert.equal(new Set(rows.map(row => key(row))).size, rows.length, 'Duplicate word/category import target');
for (const row of flagged.values()) assert(selected.has(row.entryId) || previous.has(row.entryId), 'Uncertain item omitted');
const meanings = rows.map(row => ({word: row.word, category: row.category, meaningEn: row.currentMeaningEn,
  notes: `DRAFT ONLY; ${row.confidence}; ${row.priorityReason}; expert decision pending`}));
for (const row of meanings) {
  assert(row.word && row.category && row.meaningEn.trim() === row.meaningEn);
  assert(row.meaningEn.length >= 1 && row.meaningEn.length <= 300);
  assert(!/[<>\p{Cc}\p{Cf}]|https?:\/\/|\b(?:ASL|BSL)\b/iu.test(row.meaningEn));
}
const columns = Object.keys(rows[0]);
const displayColumns = ['word', 'category', 'definitionVi', 'currentMeaningEn', 'confidence', 'suggestedFix', 'expertDecision'];
const csv = [columns, ...rows.map(row => columns.map(column => row[column]))].map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
assert.deepEqual(csvParse(csv).slice(1), rows.map(row => columns.map(column => row[column])), 'CSV roundtrip');
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
assert.equal(escape('<script>"&'), '&lt;script&gt;&quot;&amp;');
fs.mkdirSync(out, {recursive: true});
fs.writeFileSync(path.join(out, 'review.csv'), '\uFEFF' + csv);
fs.writeFileSync(path.join(out, 'meanings.json'), JSON.stringify(meanings, null, 2) + '\n');
fs.writeFileSync(path.join(out, 'review.html'), `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SignVoice — English review batch ${batchNumber}</title><style>body{font:16px system-ui;margin:24px;color:#17212b}table{border-collapse:collapse}th,td{border:1px solid #bbc4cc;padding:10px;vertical-align:top;min-width:140px}th{background:#e9eff4}caption{text-align:left;padding:12px}a{color:#174fa1}td{white-space:pre-wrap}@media print{body{margin:0}thead{display:table-header-group}}</style><h1>English meanings — expert review batch ${batchNumber}</h1><p>300 DRAFT items from local snapshots dated 2026-12-10. No live coverage or popularity claim. VSL meanings only; no ASL/BSL gloss substitution.</p><p>Read <a href="REVIEW.md">review instructions</a>; record decisions in <a href="review.csv">review.csv</a>. This HTML is a read-only reference and does not save edits.</p><table><caption>Low/medium confidence first; then lessons in editorial-proxy order.</caption><thead><tr>${displayColumns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${displayColumns.map(column => `<td${column.toLowerCase().includes('meaningen') ? ' lang="en"' : ''}>${escape(row[column])}</td>`).join('')}</tr>`).join('\n')}</tbody></table></html>`);
const manifest = {batch: batchNumber, rows: rows.length, confidence: Object.fromEntries(['low', 'medium', 'high'].map(level => [level, rows.filter(row => row.confidence === level).length])),
  localSnapshotCounts: {vietnameseSourceEntries: sources.length, englishDraftWordCategoryPairs: currentRows.length, selectedDrafts: meanings.length},
  liveCoverage: 'UNKNOWN; no database access or owner live statistics', studyPopularity: 'UNKNOWN; first-lesson editorial proxy',
  approvedByThisTask: 0, decision: 'PENDING_EXPERT',
  inputSha256: Object.fromEntries([...inputs].sort().map(name => [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex')])),
  checks: ['300 unique local entry IDs', 'all low/medium included', '1–300 plain text characters', 'CSV exact roundtrip', 'HTML escaping', 'no approval metadata in import']};
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({rows: rows.length, confidence: manifest.confidence, out, checks: 'PASS'}));
