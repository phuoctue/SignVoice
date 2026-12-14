import assert from 'node:assert/strict';
import test from 'node:test';
import {quizAnswers, quizOrder} from '../lib/teaching-quiz.ts';
import type {PresentationWord} from '../lib/presentation-data.ts';
import vi from '../messages/vi/appDictionary.ts';
import en from '../messages/en/appDictionary.ts';

test('class sharing help describes explicit refresh and live failure offers retry', () => {
  assert.match(vi.teacherShareClassHelp, /Tải lại/);
  assert.match(en.teacherShareClassHelp, /Refresh/);
  assert.doesNotMatch(vi.teacherShareClassHelp, /một phút/);
  assert.doesNotMatch(en.teacherShareClassHelp, /minute/);
  assert.doesNotMatch(vi.presentLiveFailed, /tự chuyển/);
  assert.doesNotMatch(en.presentLiveFailed, /browse manually/);
});

const words: PresentationWord[] = ['Mẹ', 'Cha', 'Anh', 'Chị', 'Em', ' MẸ '].map((word, i) => ({id: String(i), word, definition: '', imagePaths: []}));
test('four answers are distinct, stable, include the correct sign and use only collection items', () => {
  const answers = quizAnswers(words, words[0], 'lesson');
  assert.equal(answers.length, 4);
  assert.ok(answers.includes(words[0]));
  assert.equal(new Set(answers.map(item => item.word.trim().toLocaleLowerCase('vi'))).size, 4);
  assert.deepEqual(answers, quizAnswers([...words].reverse(), words[0], 'lesson'));
  assert.ok(answers.every(item => words.includes(item)));
  assert.deepEqual(quizAnswers(words.slice(0, 3), words[0], 'lesson'), []);
});
test('seeded video order preserves every selected sign without mutating the source', () => {
  const original = [...words];
  assert.deepEqual(quizOrder(words, 'lesson'), quizOrder([...words].reverse(), 'lesson'));
  assert.deepEqual(words, original);
  assert.equal(new Set(quizOrder(words, 'lesson').map(item => item.id)).size, words.length);
  assert.notDeepEqual(quizOrder(words, 'lesson'), quizOrder(words, 'another'));
});
