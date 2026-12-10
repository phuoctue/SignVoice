const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');

test('batch rebuild refuses to overwrite expert decisions or corrections', () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'x7-review-'));
  const directory = path.join(temporary, 'review-batch-1');
  fs.mkdirSync(directory);
  const sheet = path.join(directory, 'review.csv');
  try {
    for (const values of ['KEEP,,,,', ',Corrected English,,,', ',,Needs video,,', ',,,Reviewer,', ',,,,2026-12-11']) {
      const original = `expertDecision,expertMeaningEn,expertNotes,reviewer,reviewedAt\r\n${values}\r\n`;
      fs.writeFileSync(sheet, original);
      const result = spawnSync(process.execPath, [path.join(__dirname, 'build-meaning-en-review-batch.cjs'), temporary], {encoding: 'utf8'});
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Expert work exists; refusing overwrite/);
      assert.equal(fs.readFileSync(sheet, 'utf8'), original);
    }
  } finally {
    assert.equal(path.dirname(path.resolve(temporary)), path.resolve(os.tmpdir()));
    assert(path.basename(temporary).startsWith('x7-review-'));
    fs.rmSync(temporary, {recursive: true});
  }
});
