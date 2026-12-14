import type {PresentationWord} from './presentation-data.ts';

// A seeded order keeps teacher and student choices stable across re-renders.
export function quizOrder<T extends {id: string}>(items: T[], seed: string): T[] {
  const rank = (id: string) => {
    let value = 2166136261;
    for (const char of `${seed}:${id}`) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
    return value >>> 0;
  };
  return [...items].sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
}

export function quizAnswers(items: PresentationWord[], correct: PresentationWord, seed: string): PresentationWord[] {
  const label = (word: PresentationWord) => word.word.trim().normalize('NFC').toLocaleLowerCase('vi');
  const seen = new Set([label(correct)]);
  const others = quizOrder(items, `${seed}:${correct.id}`).filter(item => {
    const key = label(item);
    if (!key || seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 3);
  return others.length === 3 ? quizOrder([correct, ...others], `${correct.id}:${seed}`) : [];
}
