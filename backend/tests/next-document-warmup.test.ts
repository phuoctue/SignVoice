import { afterEach, describe, expect, it, vi } from 'vitest';
import { warmNextDocuments } from '../src/next-document-warmup';

describe('Next document warm-up', () => {
  const target = new URL('http://127.0.0.1:3003');

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('warms only anonymous entry documents with one shared deadline', async () => {
    const fetchDocument = vi.fn<typeof fetch>(async () => new Response('html'));
    vi.stubGlobal('fetch', fetchDocument);

    await warmNextDocuments(target);

    expect(fetchDocument.mock.calls.map(([url]) => String(url))).toEqual(
      ['/app', '/app/tu-dien', '/app/tu-dien/kham-pha', '/dang-nhap'].map(path => target.origin + path),
    );
    const deadline = fetchDocument.mock.calls[0][1]?.signal;
    expect(deadline).toBeInstanceOf(AbortSignal);
    for (const [, options] of fetchDocument.mock.calls) {
      expect(options).toEqual({ redirect: 'error', signal: deadline });
    }
  });

  it('leaves API startup available when the Next listener is unavailable', async () => {
    const fetchDocument = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('listener unavailable'));
    vi.stubGlobal('fetch', fetchDocument);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(warmNextDocuments(target)).resolves.toBeUndefined();

    expect(fetchDocument).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('Next.js document warm-up stopped at /app.');
  });
});
