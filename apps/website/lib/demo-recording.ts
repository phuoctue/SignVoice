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

export function recordingMimeType(supported: (type: string) => boolean) {
  return ["video/webm;codecs=vp8", "video/webm", "video/mp4"].find(supported) ?? null;
}

export function autoSaveEnabled(stored: string | null) {
  return stored === "true";
}

export function recordingShortcut(code: string, pending: boolean) {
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
