import {afterEach, expect, it, vi} from 'vitest';
import {stat} from 'node:fs/promises';
import {validateManagedMedia} from '../src/services/managed-media-validation.service';
vi.mock('node:fs/promises', () => ({stat: vi.fn()}));
afterEach(() => {vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks();});
const media = `/sign-media/${'a'.repeat(64)}.mp4`;
it('validates our managed store on disk, while preserving reachable draft files and URL query strings', async () => {
  vi.mocked(stat).mockResolvedValue({isFile: () => true, size: 10} as Awaited<ReturnType<typeof stat>>);
  await validateManagedMedia({videoUrl: `http://localhost:4211${media}?v=2`});
  expect(stat).toHaveBeenCalledTimes(1);
  vi.stubEnv('PUBLIC_ORIGIN', 'https://signvoice.example');
  await validateManagedMedia({videoUrl: `https://signvoice.example${media}`});
  expect(stat).toHaveBeenCalledTimes(2);
});
it('never fetches arbitrary external URLs or follows redirects to validate media', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  await validateManagedMedia({videoUrl: 'https://example.com/video.mp4', thumbnailUrl: `https://external.example${media}`});
  expect(fetch).not.toHaveBeenCalled(); expect(stat).not.toHaveBeenCalled();
});
it('rejects missing, empty, non-file and malformed managed references with a clear 422', async () => {
  vi.mocked(stat).mockRejectedValueOnce(new Error('ENOENT'));
  await expect(validateManagedMedia({videoUrl: `http://localhost${media}`})).rejects.toMatchObject({statusCode: 422, code: 'MANAGED_MEDIA_NOT_FOUND'});
  for (const file of [{isFile: () => false, size: 10}, {isFile: () => true, size: 0}]) {
    vi.mocked(stat).mockResolvedValueOnce(file as Awaited<ReturnType<typeof stat>>);
    await expect(validateManagedMedia({videoUrl: `http://localhost${media}`})).rejects.toMatchObject({code: 'MANAGED_MEDIA_NOT_FOUND'});
  }
  await expect(validateManagedMedia({videoUrl: 'http://localhost/sign-media/missing.mp4'})).rejects.toMatchObject({code: 'MANAGED_MEDIA_NOT_FOUND'});
  await expect(validateManagedMedia({videoUrl: 'http://localhost:4211/api/v1/missing-video.mp4'})).rejects.toMatchObject({statusCode: 400, code: 'MANAGED_MEDIA_INVALID'});
});
