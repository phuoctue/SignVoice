/** Explicit owner-approved head/face/body gestures; null templates alone never grant exemption. */
export const CAMERA_EXEMPT_ENTRIES = [
  { word: 'bất động', mediaId: '3b64af5e9829ba67da8002cbe381ceac5e95c8315ac15d9ecb927d5bf659b4af' },
  { word: 'cười nhếch mép', mediaId: 'c46991198677936b271892ec07afe2feea6aa47801e45d1a8702c865dbb4a43a' },
  { word: 'đứng nghiêm', mediaId: 'a46e6c6eae5bfac2c06ac2690ccf1f7681face0b34bc989aae9522f9ab358f5d' },
  { word: 'gật gù', mediaId: '95eae541905120bdc41c14adb4437ac1895b4d90bf5b5e790564fcc8ba548f24' },
  { word: 'hắt hơi', mediaId: '909291873c54ad87aae2a3e57badc9cbe360da0a66be3c24200b842a46971b7c' },
  { word: 'lắc đầu', mediaId: 'f48ebf2290a3c323825aa5090dc037537016848d5c9440001edefc9c11106af3' },
] as const;
const mediaIds = new Set<string>(CAMERA_EXEMPT_ENTRIES.map(entry => entry.mediaId));
export function isCameraExempt(entry: { videoUrl?: unknown } | null | undefined): boolean {
  const mediaId = typeof entry?.videoUrl === 'string' ? /\/sign-media\/([a-f0-9]{64})\.mp4$/.exec(entry.videoUrl)?.[1] : undefined;
  return !!mediaId && mediaIds.has(mediaId);
}
