import { ApiError, type createAppSession } from "./app-session.ts";

export function countStatus(count: number) {
  return count >= 10 ? "green" : count > 0 ? "amber" : "red";
}

export function nextMissingWord(words: readonly string[], counts: Record<string, number>, current: string) {
  const start = words.indexOf(current);
  for (let offset = 1; offset <= words.length; offset++) {
    const word = words[(start + offset) % words.length];
    if ((counts[word] ?? 0) < 10) return word;
  }
  return null;
}

export function nextRecordingWord(words: readonly string[], counts: Record<string, number>, current: string) {
  return nextMissingWord(words, counts, current) ?? words[(words.indexOf(current) + 1) % words.length] ?? null;
}

export function nextHandsFreeWord(words: readonly string[], counts: Record<string, number>, current: string, oneTake: boolean, advance: boolean) {
  if (!words.some(word => (counts[word] ?? 0) < 10)) return null;
  return oneTake || (advance && (counts[current] ?? 0) >= 10)
    ? nextMissingWord(words, counts, current) : current;
}

export function optimisticCounts(saved: Record<string, number>, pending: readonly { word: string; deleteAfter?: boolean }[]) {
  const counts = { ...saved };
  for (const item of pending) if (!item.deleteAfter) counts[item.word] = (counts[item.word] ?? 0) + 1;
  return counts;
}

export function samplePrefetchWords(words: readonly string[], counts: Record<string, number>, current: string) {
  const result: string[] = [];
  let cursor = current;
  while (result.length < 3) {
    const next = nextRecordingWord(words, counts, cursor);
    if (!next || next === current || result.includes(next)) break;
    result.push(next);
    cursor = next;
  }
  return result;
}

export class LruCache<T> {
  private entries = new Map<string, T>();
  private limit: number;
  private dispose: (value: T) => void;
  constructor(limit: number, dispose: (value: T) => void) {
    this.limit = limit;
    this.dispose = dispose;
  }
  get(key: string) {
    if (!this.entries.has(key)) return undefined;
    const value = this.entries.get(key)!;
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }
  set(key: string, value: T) {
    if (this.entries.has(key)) this.dispose(this.entries.get(key)!);
    this.entries.delete(key);
    this.entries.set(key, value);
    while (this.entries.size > this.limit) {
      const oldest = this.entries.keys().next().value!;
      this.dispose(this.entries.get(oldest)!);
      this.entries.delete(oldest);
    }
  }
  clear() {
    for (const value of this.entries.values()) this.dispose(value);
    this.entries.clear();
  }
}

export function recordingMimeType(supported: (type: string) => boolean) {
  return ["video/webm;codecs=vp8", "video/webm", "video/mp4"].find(supported) ?? null;
}

export function autoSaveEnabled(stored: string | null) {
  return stored === "true";
}

export function recordingShortcut(code: string, pending: boolean) {
  if (code === "Delete") return "delete";
  if (pending) {
    if (code === "Enter") return "save";
    if (code === "KeyR" || code === "Backspace") return "retake";
  } else if (code === "Space") return "record";
}

export async function blobToBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  }
  return btoa(binary);
}

export function savedRecording(value: unknown) {
  const data = value as { id?: string; counts: Record<string, number> } | null;
  return data?.counts && typeof data.counts === "object" ? data : undefined;
}

export async function uploadDemoRecording(
  request: ReturnType<typeof createAppSession>["request"],
  body: { takeId: string; word: string; mimeType: string; durationMs: number; video: string },
  signal?: AbortSignal,
) {
  let failures = 0;
  for (;;) {
    signal?.throwIfAborted();
    try {
      return await request("/api/v1/demo-recordings", savedRecording, { method: "POST", body, signal, timeoutMs: 90_000 });
    } catch (error) {
      const saving = error instanceof ApiError && error.status === 409 && error.code === "DEMO_RECORDING_SAVING";
      if (signal?.aborted || (!saving && ++failures >= 3)) throw error;
      await new Promise(resolve => setTimeout(resolve, saving ? error.retryAfterMs : 1000 * 2 ** (failures - 1)));
    }
  }
}
