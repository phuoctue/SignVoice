import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dictionarySentence, selectVoice, voiceLocale } from '../lib/sign-languages.ts';
const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('offline dictionary covers every original ASL label and current VSL demo word', () => {
  const dictionary = read('../lib/sign-dictionary.json');
  const labels = read('../public/asl/models/labels.json').signs;
  assert.equal(labels.length, 250);
  for (const { sign, label } of labels) {
    assert.ok(dictionary.en[sign]?.text, sign);
    assert.ok(dictionarySentence([label], "en", "vi"), label);
  }
  const words = read('../../../ai_service/models/gesturesign_208/model200_labels.json').words;
  assert.equal(words.length, 208);
  assert.deepEqual(words, read('../../../backend/src/config/demo-vocab.json'));
  assert.deepEqual(new Set(read('../lib/sign-sentences.json').flat()), new Set(words));
  for (const word of words) assert.ok(dictionary.vi[word]?.text, word);
  assert.equal(dictionarySentence(['con mèo'], 'vi', 'en'), 'cat');
});
test('voice locale is independent from sign language and translates whole glosses', () => {
  assert.equal(voiceLocale('en'), 'en-US');
  assert.equal(voiceLocale('vi'), 'vi-VN');
  assert.equal(dictionarySentence(['hello', 'water'], 'en', 'vi'), 'xin chào nước');
  assert.equal(dictionarySentence(['cảm ơn'], 'vi', 'en'), 'thank you');
  assert.equal(dictionarySentence(['hello'], 'en', 'en'), 'hello');
  assert.equal(dictionarySentence(['UNKNOWN'], 'en', 'vi'), null);
});
test('voice selection prefers local voices, accepts available matching voices, and reports none', () => {
  const voices = [{lang:'vi-VN', localService:true}, {lang:'en-GB', localService:false}, {lang:'en-US', localService:true}];
  assert.equal(selectVoice(voices, 'en'), voices[2]);
  assert.equal(selectVoice(voices.slice(0,2), 'en'), voices[1]);
  assert.equal(selectVoice([], 'vi'), undefined);
  assert.equal(selectVoice([voices[0]], 'en'), undefined);
});
