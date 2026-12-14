import assert from 'node:assert/strict';
import {test} from 'node:test';
import {consumePresentation, decodePresentationSession, decodeLiveQuestion, presentationEventsPath} from '../lib/presentation-live.ts';

test('teacher session decoder accepts the unwrapped app-session result and rejects unsafe ids', () => {
  assert.equal(decodePresentationSession({id: 'c'.repeat(32), position: 1, hidden: true, quiz: true, version: 1}), 'c'.repeat(32));
  for (const value of [null, {}, {id: '../other'}, {data: {id: 'c'.repeat(32)}}]) assert.equal(decodePresentationSession(value), undefined);
});

test('public capability paths reject malformed or extra credentials', () => {
  assert.equal(presentationEventsPath('a'.repeat(32), 'b'.repeat(32)), `/api/v1/shared-collections/${'a'.repeat(32)}/presentations/${'b'.repeat(32)}/events`);
  for (const value of ['../admin', 'b'.repeat(31), `${'b'.repeat(32)}?token=x`]) assert.equal(presentationEventsPath('a'.repeat(32), value), undefined);
});
test('fragmented SSE delivers validated positions in order, ignores stale versions and ends cleanly', async () => {
  const values: unknown[] = [];
  const text = ': heartbeat\n\nevent: position\ndata: {"position":12,"hidden":true,"quiz":true,"version":2}\n\n' +
    'event: position\ndata: {"position":1,"hidden":false,"quiz":false,"version":1}\n\n' +
    'event: position\ndata: {"position":0,"hidden":false,"quiz":true,"version":3}\n\nevent: ended\ndata: {}\n\n';
  const body = new ReadableStream<Uint8Array>({start(controller) {
    for (const character of text) controller.enqueue(new TextEncoder().encode(character));
    controller.close();
  }});
  assert.equal(await consumePresentation(body, state => values.push(state)), 'ended');
  assert.deepEqual(values, [{position: 12, hidden: true, quiz: true, version: 2}]);
});
test('oversized SSE is rejected so a broken stream can fall back to manual navigation', async () => {
  const body = new ReadableStream<Uint8Array>({start(controller) {controller.enqueue(new TextEncoder().encode('x'.repeat(9000))); controller.close();}});
  await assert.rejects(consumePresentation(body, () => {}), /FRAME_TOO_LARGE/);
});

test('opaque questions work without a source position and reject unsafe media or malformed choices', async () => {
  const question = {id: 'a'.repeat(64), answers: [1, 2, 3, 4].map(i => ({id: String(i).repeat(64), word: `Choice ${i}`}))};
  const states: unknown[] = [];
  const body = new ReadableStream<Uint8Array>({start(controller) {
    controller.enqueue(new TextEncoder().encode(`event: position\ndata: ${JSON.stringify({question, hidden: true, quiz: true, version: 1})}\n\n`));
    controller.close();
  }});
  await consumePresentation(body, state => states.push(state));
  assert.deepEqual(states, [{position: 1, question, hidden: true, quiz: true, version: 1}]);
  assert.equal(decodeLiveQuestion({...question, video: '//evil.test/video.mp4'}), undefined);
  assert.equal(decodeLiveQuestion({...question, answers: [question.answers[0], ...question.answers.slice(0, 3)]}), undefined);
});
