import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeLibraryEntry} from './(app)/app/tu-dien/library.ts';

test('lesson decoding retains authored sections and omits empty legacy content', () => {
  const entry = {_id: '650000000000000000000001', word: 'Chào'};
  const content = {learningGoal: 'Nhận biết lời chào', socialUse: 'Chào người mới gặp', instructionText: 'Quan sát và làm theo video'};
  const decoded = decodeLibraryEntry({...entry, ...content});
  for (const [field, value] of Object.entries(content)) assert.equal(decoded?.[field as keyof typeof decoded], value);
  const legacy = decodeLibraryEntry({...entry, learningGoal: '   ', instructionText: 7});
  assert.equal(legacy?.learningGoal, undefined);
  assert.equal(legacy?.instructionText, undefined);
});
