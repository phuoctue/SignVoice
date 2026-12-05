import { describe, expect, it } from 'vitest';
import { staffUpdateDictionarySchema } from '../src/validation/admin.validation';
import { DictionaryEntry } from '../src/models/DictionaryEntry.model';
import { publicDictionaryEntry } from '../src/services/dictionary.service';

describe('optional authored lesson content', () => {
  for (const field of ['instructionText', 'learningGoal', 'socialUse']) {
    it(`validates and publishes ${field} without requiring it on old entries`, () => {
      const params = {id: '650000000000000000000001'};
      const parsed = staffUpdateDictionarySchema.safeParse({params, body: {[field]: ' Nội dung học '}});
      expect(parsed.success).toBe(true);
      expect(staffUpdateDictionarySchema.safeParse({params, body: {[field]: 'x'.repeat(2001)}}).success).toBe(false);
      expect(staffUpdateDictionarySchema.safeParse({params, body: {notes: 'cũ'}}).success).toBe(true);
      const entry = new DictionaryEntry({[field]: 'Nội dung học'});
      expect(publicDictionaryEntry(entry)).toHaveProperty(field, 'Nội dung học');
      entry.set(field, 'x'.repeat(2001));
      expect(entry.validateSync()?.errors[field]).toBeDefined();
    });
  }
});
