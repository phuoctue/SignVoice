import sentences from "./sign-sentences.json" with { type: "json" };
import { dictionarySentence, type Language } from "./sign-languages.ts";

// Source: vsl200_toolkit/cau_ghep_208.txt, tokenized with its vocab.csv (2026-12-13).
// English uses only complete entries from the existing bilingual sign dictionary.
const corpus = {
  vi: sentences,
  en: sentences.map(sentence => sentence.map(word => dictionarySentence([word], "vi", "en")))
    .filter((sentence): sentence is string[] => sentence.every(word => word !== null)),
};
const normalize = (word: string) => word.normalize("NFC").trim().toLocaleLowerCase();

/** Rank local continuations of the last word; an empty sentence has no suggestions. */
export function nextSignSuggestions(words: readonly string[], language: Language): string[] {
  if (words.length === 0) return [];
  const last = normalize(words[words.length - 1]);
  const counts = new Map<string, number>();
  for (const sentence of corpus[language]) {
    for (let at = 1; at < sentence.length; at++) {
      if (normalize(sentence[at - 1]) !== last) continue;
      const word = sentence[at];
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], language)).slice(0, 8).map(([word]) => word);
}
