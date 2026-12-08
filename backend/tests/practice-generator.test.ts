import { describe, expect, it } from 'vitest';
import { generatePracticeQuestions, PracticeWord } from '../src/services/practice-generator';

const words: PracticeWord[] = Array.from({ length: 23 }, (_, index) => ({
  id: String(index), word: `Từ ${index}`, videoPath: `/video/${index}.mp4`, stage: 'LEARNING',
}));
describe('server practice generator', () => {
  it('finishes within 500ms when 500 distinct videos only offer two alias groups', () => {
    const target = {...words[0], id: 'target', word: 'Target', videoPath: '/target.mp4', stage: 'REVIEW'};
    const pool = Array.from({length: 500}, (_, i) => ({id: String(i), word: `Word ${i}`,
      aliases: [i % 2 ? 'class-A' : 'class-B'], videoPath: `/pool/${i}.mp4`, stage: 'REVIEW'}));
    const start = performance.now();
    const result = generatePracticeQuestions([target], 'review-probe', pool, ['target']);
    const elapsed = performance.now() - start;
    expect(result).toEqual([]);
    expect(elapsed).toBeLessThan(500);
  });
  it('is deterministic and covers the page with four unambiguous choices over many seeds', () => {
    for (let seed = 0; seed < 100; seed++) {
      const questions = generatePracticeQuestions(words.slice(0, 10), String(seed));
      expect(questions).toEqual(generatePracticeQuestions(words.slice(0, 10), String(seed)));
      expect(new Set(questions.map(q => q.target.id)).size).toBe(10);
      expect(new Set(questions.map(q => q.direction)).size).toBe(2);
      for (const q of questions) {
        expect(q.choices).toHaveLength(4);
        expect(new Set(q.choices.map(w => w.videoPath)).size).toBe(4);
        expect(new Set(q.choices.map(w => w.word)).size).toBe(4);
        expect(q.choices.filter(w => w.id === q.target.id)).toHaveLength(1);
        expect(q.choices[q.correctIndex].id).toBe(q.target.id);
      }
    }
  });
  it('covers a short last page and interleaves at most three previous review words, missed first', () => {
    const previous = words.slice(0, 20).map(w => ({ ...w, stage: 'REMEMBERED' }));
    const questions = generatePracticeQuestions(words.slice(20), 'review', previous, ['1']);
    expect(questions).toHaveLength(6);
    expect(questions[1].target.id).toBe('1');
    expect(questions.filter(q => Number(q.target.id) >= 20)).toHaveLength(3);
  });
  it('rejects ambiguous videos/aliases, preserves shared-video forward direction, and has no partial page', () => {
    const duplicate = { ...words[0], id: 'duplicate' };
    const questions = generatePracticeQuestions([...words.slice(0, 5), duplicate], 'duplicates');
    expect(questions).toHaveLength(6);
    expect(questions.filter(q => ['0', 'duplicate'].includes(q.target.id)).every(q => q.direction === 'WORD_TO_VIDEO')).toBe(true);
    expect(generatePracticeQuestions(words.slice(0, 3), 'small')).toEqual([]);
    const aliases = words.slice(0, 4).map(w => ({ ...w, aliases: ['same'] }));
    expect(generatePracticeQuestions(aliases, 'aliases')).toEqual([]);
  });
});
