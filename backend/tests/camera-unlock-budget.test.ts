import {it, expect, vi, beforeEach} from 'vitest';
import {isLessonUnlocked, lessonUnlocks, lessonPageUnlocks} from '../src/services/camera-practice.service';
import {CAMERA_EXEMPT_ENTRIES} from '../src/services/camera-exemption';
import {signTemplateForVideo} from '../src/services/sign-template.service';
vi.mock('../src/services/sign-template.service', () => ({
  allowedTemplateStatuses: () => ['READY'],
  signTemplateForVideo: vi.fn((url: unknown) => url === 'ready' ? {status: 'READY', version: '1', url: '/template'} : null),
}));
beforeEach(() => vi.clearAllMocks());
it('uses the same page gate for a camera attempt and a learning DTO', () => {
  const rows = Array.from({length: 21}, () => ({videoUrl: 'missing', stage: 'LEARNING'}));
  expect(lessonUnlocks(rows)[20]).toBe(false);
  expect(isLessonUnlocked(rows, 20)).toBe(false);
});
it('keeps owner-approved camera exemptions complete before remembered practice, as the UI does', () => {
  const videoUrl = `/sign-media/${CAMERA_EXEMPT_ENTRIES[0].mediaId}.mp4`;
  const rows = Array.from({length: 21}, () => ({videoUrl, stage: 'LEARNING'}));
  expect(lessonPageUnlocks(rows)[20]).toBe(true);
  expect(lessonUnlocks(rows)[20]).toBe(true);
});
it('requires every preceding page and preserves camera, quiz-only, exemption-policy and review completion', () => {
  const rows = Array.from({length: 41}, () => ({videoUrl: 'ready', cameraStatus: 'NONE', stage: 'LEARNING'}));
  expect(lessonPageUnlocks(rows)[20]).toBe(false);
  for (const row of rows.slice(0, 20)) row.cameraStatus = 'PASSED';
  expect(lessonPageUnlocks(rows)[20]).toBe(true);
  expect(lessonPageUnlocks(rows)[40]).toBe(false);
  for (const row of rows.slice(0, 20)) {row.cameraStatus = 'NONE'; row.stage = 'REMEMBERED';}
  expect(lessonPageUnlocks(rows)[20]).toBe(false);
  expect(lessonPageUnlocks(rows, false)[20]).toBe(true);
  for (const row of rows.slice(0, 20)) {row.videoUrl = 'missing'; row.stage = 'REVIEW';}
  expect(lessonPageUnlocks(rows)[20]).toBe(true);
  rows[19].stage = 'LEARNING';
  expect(lessonPageUnlocks(rows)[20]).toBe(false);
  rows[19].cameraStatus = 'BYPASSED';
  expect(lessonPageUnlocks(rows)[20]).toBe(true);
});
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
