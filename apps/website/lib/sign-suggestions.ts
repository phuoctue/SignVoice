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

/** Longest matching sentence suffix wins, then local occurrence count; no network or history reads. */
export function nextSignSuggestions(words: readonly string[], language: Language): string[] {
  const context = words.map(normalize);
  const counts = new Map<string, number>();
  let longest = 0;
  for (const sentence of corpus[language]) {
    for (let at = 0; at < sentence.length; at++) {
      let matched = 0;
      for (let length = 1; length <= Math.min(at, context.length); length++) {
        if (sentence.slice(at - length, at).every((word, offset) => normalize(word) === context[context.length - length + offset])) matched = length;
      }
      if (matched < longest || (context.length === 0 && at !== 0)) continue;
      if (matched > longest) { longest = matched; counts.clear(); }
      const word = sentence[at];
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], language)).slice(0, 8).map(([word]) => word);
}
