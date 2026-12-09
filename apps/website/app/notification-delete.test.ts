import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stageNotificationDelete} from '../lib/notification-delete.ts';
test('single delete hides immediately and undo prevents the hard delete', async () => {
  let visible = true, writes = 0;
  const staged = stageNotificationDelete({hide: () => {visible = false;}, restore: () => {visible = true;}, commit: async () => {writes++;}});
  assert.equal(visible, false);
  staged.undo();
  await staged.done;
  assert.equal(visible, true);
  assert.equal(writes, 0);
});
test('expiry commits once and errors restore the notification', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  let visible = true, writes = 0;
  const staged = stageNotificationDelete({hide: () => {visible = false;}, restore: () => {visible = true;}, commit: async () => {writes++; throw new Error('offline');}});
  t.mock.timers.tick(4999);
  assert.equal(writes, 0);
  t.mock.timers.tick(1);
  await assert.rejects(staged.done, /offline/);
  assert.equal(writes, 1);
  assert.equal(visible, true);
});
test('account teardown restores the local view and cancels a queued delete', async () => {
  const controller = new AbortController();
  let visible = true, writes = 0;
  const staged = stageNotificationDelete({hide: () => {visible = false;}, restore: () => {visible = true;}, commit: async () => {writes++;}, signal: controller.signal});
  controller.abort();
  await staged.done;
  assert.equal(visible, true);
  assert.equal(writes, 0);
});
