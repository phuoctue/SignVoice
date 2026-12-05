import {afterEach, expect, it, vi} from 'vitest';
import {stat} from 'node:fs/promises';
import {validateManagedMedia} from '../src/services/managed-media-validation.service';
vi.mock('node:fs/promises', () => ({stat: vi.fn()}));
afterEach(() => {vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks();});
const media = `/sign-media/${'a'.repeat(64)}.mp4`;
it('validates relative managed references locally without any network probe', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  vi.mocked(stat).mockRejectedValueOnce(new Error('ENOENT'));
  await expect(validateManagedMedia({videoUrl: media})).rejects.toMatchObject({statusCode: 422, code: 'MANAGED_MEDIA_NOT_FOUND'});
  await expect(validateManagedMedia({videoUrl: '/sign-media/s4-qa-rand-missing-f6.mp4'})).rejects.toMatchObject({statusCode: 422, code: 'MANAGED_MEDIA_NOT_FOUND'});
  vi.mocked(stat).mockResolvedValue({isFile: () => true, size: 10} as Awaited<ReturnType<typeof stat>>);
  await validateManagedMedia({videoUrl: media, thumbnailUrl: `/sign-media/${'a'.repeat(64)}-1.jpg`});
  expect(stat).toHaveBeenCalledTimes(3);
  expect(fetch).not.toHaveBeenCalled();
});
it('checks only explicitly configured HTTPS video hosts with a bounded non-redirecting HEAD', async () => {
  vi.stubEnv('MEDIA_VIDEO_PROBE_HOSTS', 'media.signvoice.example');
  const fetch = vi.fn().mockResolvedValue(new Response(null, {status: 404}));
  vi.stubGlobal('fetch', fetch);
  await expect(validateManagedMedia({videoUrl: 'https://media.signvoice.example/missing.mp4'})).rejects.toMatchObject({statusCode: 422});
  expect(fetch).toHaveBeenCalledWith('https://media.signvoice.example/missing.mp4', expect.objectContaining({method: 'HEAD', redirect: 'error', signal: expect.any(AbortSignal)}));
  fetch.mockResolvedValue(new Response(null, {status: 200, headers: {'content-type': 'text/html'}}));
  await expect(validateManagedMedia({videoUrl: 'https://media.signvoice.example/page'})).rejects.toMatchObject({statusCode: 422});
  fetch.mockResolvedValue(new Response(null, {status: 200, headers: {'content-type': 'video/mp4'}}));
  await validateManagedMedia({videoUrl: 'https://media.signvoice.example/sign.mp4'});
  fetch.mockRejectedValue(new Error('timeout or redirect'));
  await expect(validateManagedMedia({videoUrl: 'https://media.signvoice.example/slow'})).rejects.toMatchObject({statusCode: 422});
  fetch.mockClear();
  await validateManagedMedia({videoUrl: 'https://media.signvoice.example.attacker.invalid/sign.mp4'});
  expect(fetch).not.toHaveBeenCalled();
});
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

it('validates configured public service hosts locally without probing external URLs', async () => {
  vi.stubEnv('RENDER_EXTERNAL_URL', 'https://signvoice-test.onrender.com');
  vi.stubEnv('PUBLIC_BASE_URL', 'https://public.signvoice.example');
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  vi.mocked(stat).mockRejectedValue(new Error('ENOENT'));
  for (const host of ['signvoice-test.onrender.com', 'public.signvoice.example']) {
    await expect(validateManagedMedia({videoUrl: 'https://' + host + media})).rejects.toMatchObject({statusCode:422,code:'MANAGED_MEDIA_NOT_FOUND'});
  }
  expect(stat).toHaveBeenCalledTimes(2);
  vi.stubEnv('MEDIA_VIDEO_PROBE_HOSTS', 'signvoice-test.onrender.com');
  vi.mocked(stat).mockResolvedValue({isFile: () => true, size: 10} as Awaited<ReturnType<typeof stat>>);
  await validateManagedMedia({videoUrl:'https://signvoice-test.onrender.com'+media});
  expect(stat).toHaveBeenCalledTimes(3);
  await validateManagedMedia({videoUrl:'https://attacker.onrender.com'+media});
  await validateManagedMedia({videoUrl:'https://spoofed.invalid'+media});
  expect(stat).toHaveBeenCalledTimes(3);
  expect(fetch).not.toHaveBeenCalled();
});
