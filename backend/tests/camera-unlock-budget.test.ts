import {it, expect, vi, beforeEach} from 'vitest';
import {lessonUnlocks} from '../src/services/camera-practice.service';
import {signTemplateForVideo} from '../src/services/sign-template.service';
vi.mock('../src/services/sign-template.service', () => ({
  allowedTemplateStatuses: () => ['READY'],
  signTemplateForVideo: vi.fn((url: unknown) => url === 'ready' ? {status: 'READY', version: '1', url: '/template'} : null),
}));
beforeEach(() => vi.clearAllMocks());
it('computes the full lesson prefix once and preserves missing-template and passed rules', () => {
  const rows = [
    {videoUrl: 'ready', cameraStatus: 'PASSED'}, {videoUrl: 'missing'},
    {videoUrl: 'ready', cameraStatus: 'PASSED'}, {videoUrl: 'ready'}, {videoUrl: 'ready', cameraStatus: 'PASSED'},
  ];
  expect(lessonUnlocks(rows)).toEqual([true, true, true, true, false]);
  expect(lessonUnlocks(rows, false)).toEqual(Array(5).fill(true));
  expect(lessonUnlocks([])).toEqual([]);
});
it('keeps template lookups linear in a large topic', () => {
  const rows = Array.from({length: 3600}, () => ({videoUrl: 'ready', cameraStatus: 'PASSED'}));
  expect(lessonUnlocks(rows)).toEqual(Array(3600).fill(true));
  expect(vi.mocked(signTemplateForVideo).mock.calls.length).toBeLessThanOrEqual(rows.length);
});
