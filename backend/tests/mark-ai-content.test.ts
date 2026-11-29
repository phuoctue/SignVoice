import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

// This operator script intentionally lives outside the repository; CI clones may omit it.
const scriptPath = resolve(__dirname, '../../../content/mark-ai-content.ts').replaceAll('\\', '/');
const marking = existsSync(scriptPath) ? await import(scriptPath) : null;
const { markCandidate, markOperation, validateMarkPlan, markMode } = marking ?? {};
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const id = '507f1f77bcf86cd799439011';
const input = {id, definition: 'Pipeline definition.', usageExample: 'Example.', review: true};
const entry = {_id: new Types.ObjectId(id), word: 'word', definition: input.definition, usageExample: input.usageExample, tags: [], status: 'PUBLISHED'};

describe.skipIf(!marking)('AI marking plan (pure, no database connection)', () => {
  it('marks exact pipeline definitions and carries review flags', () => {
    expect(markCandidate(entry, input)).toMatchObject({id, before: {}, after: {contentSource: 'AI_DRAFT', contentReview: {needsReview: true}}});
    expect(markCandidate({...entry, contentSource: null}, {...input, review: false})).toMatchObject({before: {contentSource: null}, after: {contentReview: {needsReview: false}}});
  });
  it('marks the 260 new words only with dictnew provenance and authored definitions/examples', () => {
    const example = {id, usageExample: 'Example.'};
    expect(markCandidate({...entry, tags: ['dictnew:batch']}, example)?.after.contentSource).toBe('AI_DRAFT');
    expect(markCandidate(entry, example)).toBeNull();
    expect(markCandidate({...entry, tags: ['dictnew:batch'], definition: ''}, example)).toBeNull();
    expect(markCandidate({...entry, tags: ['dictnew:batch'], definition: 'Mẫu ký hiệu tham khảo cho “word”, theo nhãn trong dataset nguồn.'}, example)).toBeNull();
    expect(markCandidate({...entry, tags: ['dictnew:batch'], usageExample: 'Edited.'}, example)).toBeNull();
  });
  it('skips nonmatching, unpublished, already marked and reviewed entries', () => {
    for (const changes of [{definition: 'Human change.'}, {status: 'DRAFT'}, {contentSource: 'HUMAN'},
      {contentSource: 'AI_DRAFT'}, {contentReview: {needsReview: false}}, {usageExample: 'Different.'}]) {
      expect(markCandidate({...entry, ...changes}, input)).toBeNull();
    }
  });
  it('uses compare-and-set guards and restores absent fields on rollback', () => {
    const row = markCandidate(entry, input)!;
    const apply = markOperation(row, false).updateOne;
    expect(apply.filter).toMatchObject({word: entry.word, definition: entry.definition, usageExample: entry.usageExample,
      contentSource: {$exists: false}, contentReview: {$exists: false}});
    const rollback = markOperation(row, true).updateOne;
    expect(rollback.filter).toMatchObject({contentSource: 'AI_DRAFT', contentReview: {needsReview: true}, definition: entry.definition});
    expect(rollback.update).toEqual({$unset: {contentSource: '', contentReview: ''}});
    const withNull = markCandidate({...entry, contentSource: null}, input)!;
    expect(markOperation(withNull, true).updateOne.update).toEqual({$set: {contentSource: null}, $unset: {contentReview: ''}});
  });
  it('validates snapshot checksum, target, IDs, duplicates and fixed update fields', () => {
    const row = markCandidate(entry, input)!;
    const plan = {target: 'target', input: 'input', rows: [row]};
    const snapshot = {plan, checksum: digest(plan)};
    expect(validateMarkPlan(snapshot, 'target')).toEqual(plan);
    expect(() => validateMarkPlan(snapshot, 'another')).toThrow();
    expect(() => validateMarkPlan({...snapshot, checksum: 'bad'}, 'target')).toThrow();
    for (const rows of [[row, row], [{...row, id: 'bad'}], [{...row, after: {...row.after, definition: 'injected'}}]]) {
      const invalid = {...plan, rows};
      expect(() => validateMarkPlan({plan: invalid, checksum: digest(invalid)}, 'target')).toThrow();
    }
  });
  it('requires exactly one mode, including an explicit dry-run', () => {
    expect(markMode(['--dry-run'])).toBe('dry-run');
    expect(markMode(['--apply'])).toBe('apply');
    expect(markMode(['--rollback'])).toBe('rollback');
    for (const args of [[], ['--apply', '--dry-run'], ['--typo'], ['--rollback', '--apply']]) expect(() => markMode(args)).toThrow();
  });
});
