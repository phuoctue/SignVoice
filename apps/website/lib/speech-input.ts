import viErrors from "../messages/vi/errors.ts";
import enErrors from "../messages/en/errors.ts";
import type { Locale } from "./i18n/types.ts";
import { maxSignSequenceTextLength } from "../app/(app)/app/giao-tiep/sign-sequence-data.ts";

export type SpeechFailure = "denied" | "no-speech" | "no-mic" | "network" | "other";

// Browsers report permission failures under these two codes; "aborted" is our own stop.
export function speechFailure(code: string): SpeechFailure | undefined {
  if (code === "not-allowed" || code === "service-not-allowed") return "denied";
  if (code === "no-speech") return "no-speech";
  if (code === "audio-capture") return "no-mic";
  if (code === "network") return "network";
  if (code === "aborted") return undefined;
  return "other";
}

export function getSpeechFailureMessages(locale: Locale = "vi"): Record<SpeechFailure, string> {
const copy = locale === "en" ? enErrors : viErrors;
return {
  denied: copy.speechDenied,
  "no-speech": copy.speechNoSpeech,
  "no-mic": copy.speechNoMic,
  network: copy.speechNetwork,
  other: copy.speechOther,
};
}
export const speechFailureMessages = getSpeechFailureMessages();

// Joins the text typed before listening with what was heard, capped at the sequence limit.
export function mergeSpeech(base: string, heard: string) {
  const prefix = base.trim() ? `${base.trimEnd()} ` : "";
  return `${prefix}${heard.trim()}`.slice(0, maxSignSequenceTextLength);
}
