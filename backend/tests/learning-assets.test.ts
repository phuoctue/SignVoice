import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {withLearningAssets, withAvailableMedia} from '../src/services/learning.service';
vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
  return {...actual, existsSync: vi.fn(actual.existsSync), lstatSync: vi.fn(actual.lstatSync),
    readFileSync: vi.fn(actual.readFileSync), readdirSync: vi.fn(actual.readdirSync)};
});
let folder: string;
const id = '9'.repeat(64), word = {videoUrl: `/sign-media/${id}.mp4`, thumbnailUrl: `/sign-media/${id}-1.jpg`};
beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'v47-assets-'));
  vi.stubEnv('CAMERA_TEMPLATE_DIR', folder);
  const bytes = JSON.stringify({version: 1, mediaId: id});
  await writeFile(path.join(folder, `${id}.json`), bytes);
  await writeFile(path.join(folder, 'manifest.json'), JSON.stringify({version: 1, media: {
    [id]: {status: 'READY', processed: true, templateFile: `${id}.json`, templateSha256: createHash('sha256').update(bytes).digest('hex')},
  }}));
});
afterAll(async () => {vi.restoreAllMocks(); vi.unstubAllEnvs(); await rm(folder, {recursive: true, force: true});});
it('resolves managed media and verified templates asynchronously, and degrades corrupt/missing assets', async () => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const method of ['existsSync', 'lstatSync', 'readFileSync', 'readdirSync'] as const) {
    vi.mocked(fs[method]).mockImplementation(() => {throw new Error('synchronous hot path');});
  }
  const ready = await withLearningAssets([word], () => withAvailableMedia(word));
  expect(ready.signTemplate).toEqual({status: 'READY', url: `/sign-media/tpl/${id}.json`, version: '1',
    hash: createHash('sha256').update(JSON.stringify({version: 1, mediaId: id})).digest('hex')});
  expect(ready).toMatchObject({videoUrl: '', thumbnailUrl: '', mediaUnavailable: true});
  await writeFile(path.join(folder, `${id}.json`), 'corrupt template');
  const degraded = await withLearningAssets([word], () => withAvailableMedia(word));
  expect(degraded.signTemplate).toBeNull();
  expect(degraded.mediaUnavailable).toBe(true);
  expect(warning).toHaveBeenCalled();
  expect(JSON.stringify(warning.mock.calls)).not.toContain(folder);
});
