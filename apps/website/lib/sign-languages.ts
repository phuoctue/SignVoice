import dictionary from "./sign-dictionary.json" with { type: "json" };
export type Language = "vi" | "en";
export type SignLanguage = "vsl" | "asl";
export const voiceLocale = (language: Language) => language === "vi" ? "vi-VN" : "en-US";
export function selectVoice<T extends { lang: string; localService: boolean }>(voices: readonly T[], language: Language): T | undefined {
  const matching = voices.filter(voice => voice.lang.toLowerCase().split(/[-_]/)[0] === language);
  return matching.find(voice => voice.localService) ?? matching[0];
}
export function dictionarySentence(words: readonly string[], from: Language, to: Language): string | null {
  if (from === to) return words.join(" ");
  const entries = dictionary[from] as Record<string, { text: string; review?: boolean }>;
  const translated = words.map(word => entries[word.normalize("NFC")]?.text);
  return translated.every((word): word is string => Boolean(word)) ? translated.join(" ") : null;
}
