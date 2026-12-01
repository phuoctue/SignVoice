import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const scriptPath = resolve(__dirname, '../../../content/approve-reviewed-content.ts').replaceAll('\\', '/');
const approval = existsSync(scriptPath) ? await import(scriptPath) : null;
const { approvalOperation, approvalState } = approval ?? {};

describe.skipIf(!approval)('owner content approval plan', () => {
  it('uses the admin approval transition and restores absent metadata on rollback', () => {
    const actor = new Types.ObjectId(), at = new Date();
    const after = approvalState(actor, at);
    expect(after).toEqual({ contentSource: 'HUMAN', contentReview: { needsReview: false, reviewedAt: at, reviewedBy: actor }, lastModifiedBy: actor, updatedAt: at });
    const row = { id: String(new Types.ObjectId()), before: { contentSource: 'AI_DRAFT', contentReview: { needsReview: true } }, after };
    const apply = approvalOperation(row, false);
    expect(apply.filter.contentReview).toEqual({ needsReview: true });
    expect(apply.update.$set).toEqual(after);
    const rollback = approvalOperation(row, true);
    expect(rollback.filter.contentSource).toBe('HUMAN');
    expect(rollback.update.$set).toEqual(row.before);
    expect(rollback.update.$unset).toEqual({ lastModifiedBy: '', updatedAt: '' });
    expect(Object.keys(apply.update.$set || {})).not.toContain('definition');
  });
});
