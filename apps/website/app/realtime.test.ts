import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createAppSession} from '../lib/app-session.ts';
import {consumeRealtime} from '../lib/realtime-stream.ts';
import {createAccountRealtime} from '../lib/realtime-connection.ts';
import {sessionExpired} from '../lib/auth-rules.ts';
const token = (tag: string) => `h.${Buffer.from(JSON.stringify({userId: 'a'.repeat(24), tag})).toString('base64url')}.s`;

test('a second realtime 401 expires once and stops reconnect and fallback polling', async t => {
  const previousWindow = globalThis.window, previousDocument = globalThis.document;
  const browser = new EventTarget(), document = Object.assign(new EventTarget(), {hidden: false});
  Object.assign(globalThis, {window: browser, document});
  t.mock.timers.enable({apis: ['setTimeout', 'setInterval', 'Date']});
  let expired = 0, streams = 0, refreshes = 0, refetches = 0;
  const session = createAppSession(() => {expired++;}, async input => {
    const path = String(input);
    if (path.endsWith('/refresh')) {refreshes++; return Response.json({success: true, data: {accessToken: token('fixture')}});}
    if (path.endsWith('/me')) return Response.json({success: true, data: {id: 'a'.repeat(24), displayName: 'An', isGuest: false}});
    streams++;
    return Response.json({error: {code: 'AUTH_SESSION_INVALID'}}, {status: 401});
  }, {});
  const channel = createAccountRealtime(session.openRealtime);
  channel.subscribe(() => {refetches++;});
  try {
    await session.restore(true);
    channel.start();
    for (let i = 0; i < 100; i++) await Promise.resolve();
    assert.deepEqual([expired, streams, refreshes], [1, 2, 2]);
    await assert.rejects(session.openRealtime(new AbortController().signal), {message: sessionExpired});
    for (let i = 0; i < 10; i++) {
      t.mock.timers.tick(60000);
      browser.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      for (let j = 0; j < 30; j++) await Promise.resolve();
    }
    assert.deepEqual([expired, streams, refreshes, refetches], [1, 2, 2, 0]);
  } finally {channel.stop(); session.close(); Object.assign(globalThis, {window: previousWindow, document: previousDocument});}
});

test('one account owner shares one stream with page subscribers and cleans up on unmount', async t => {
  const previousWindow = globalThis.window, previousDocument = globalThis.document;
  const browser = new EventTarget(), document = Object.assign(new EventTarget(), {hidden: false});
  Object.assign(globalThis, {window: browser, document});
  t.mock.timers.enable({apis: ['setTimeout', 'setInterval', 'Date']});
  let connections = 0, signal: AbortSignal | undefined, stream: ReadableStreamDefaultController<Uint8Array> | undefined;
  const channel = createAccountRealtime(async current => {
    connections++; signal = current;
    const body = new ReadableStream<Uint8Array>({start(controller) {stream = controller;}});
    current.addEventListener('abort', () => {try {stream?.close();} catch { /* Already ended. */ }});
    return new Response(body);
  });
  const application: string[] = [], review: string[] = [];
  const unsubscribe = channel.subscribe(event => application.push(event));
  channel.subscribe(event => review.push(event));
  const flush = async () => {for (let i = 0; i < 10; i++) await Promise.resolve();};
  try {
    channel.start(); channel.start();
    await flush();
    assert.equal(connections, 1);
    browser.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange'));
    assert.deepEqual(application, ['refetch'], 'focus and visibility do not duplicate an immediate refetch');
    assert.ok(stream);
    stream.enqueue(new TextEncoder().encode('event: teacher-application\ndata: {}\n\n'));
    await flush();
    assert.deepEqual(application, ['refetch', 'teacher-application']);
    assert.deepEqual(review, application);
    unsubscribe();
    t.mock.timers.tick(30000); await flush();
    assert.equal(application.length, 2);
    assert.equal(review.at(-1), 'refetch');
    document.hidden = true; document.dispatchEvent(new Event('visibilitychange'));
    t.mock.timers.tick(60000); await flush();
    assert.equal(signal?.aborted, true);
    document.hidden = false; document.dispatchEvent(new Event('visibilitychange')); await flush();
    assert.equal(connections, 2, 'visible tabs reconnect after releasing their hidden stream');
    const count = review.length;
    channel.stop();
    document.hidden = false; document.dispatchEvent(new Event('visibilitychange'));
    browser.dispatchEvent(new Event('focus'));
    t.mock.timers.tick(120000); await flush();
    assert.equal(connections, 2); assert.equal(review.length, count);
  } finally {channel.stop(); t.mock.timers.reset(); Object.assign(globalThis, {window: previousWindow, document: previousDocument});}
});

test('unavailable streams retry with bounded exponential backoff and jitter', async t => {
  const previousWindow = globalThis.window, previousDocument = globalThis.document;
  Object.assign(globalThis, {window: new EventTarget(), document: Object.assign(new EventTarget(), {hidden: false})});
  t.mock.timers.enable({apis: ['setTimeout', 'setInterval', 'Date']});
  t.mock.method(Math, 'random', () => 0.5);
  let attempts = 0;
  const channel = createAccountRealtime(async () => {attempts++; throw new Error('REALTIME_UNAVAILABLE');});
  const flush = async () => {for (let i = 0; i < 10; i++) await Promise.resolve();};
  try {
    channel.start(); await flush(); assert.equal(attempts, 1);
    t.mock.timers.tick(5499); await flush(); assert.equal(attempts, 1);
    t.mock.timers.tick(1); await flush(); assert.equal(attempts, 2);
    t.mock.timers.tick(10499); await flush(); assert.equal(attempts, 2);
    t.mock.timers.tick(1); await flush(); assert.equal(attempts, 3);
  } finally {channel.stop(); t.mock.timers.reset(); Object.assign(globalThis, {window: previousWindow, document: previousDocument});}
});

test('authenticated streams use the in-memory token, refresh expired auth and abort with the session', async () => {
  let refreshes = 0, streams = 0;
  let streamSignal: AbortSignal | null | undefined;
  const session = createAppSession(() => assert.fail('unexpected expiry'), async (input, init) => {
    const path = String(input);
    if (path.endsWith('/refresh')) return Response.json({success: true, data: {accessToken: token(`token-${++refreshes}`)}});
    if (path.endsWith('/me')) return Response.json({success: true, data: {id: 'a'.repeat(24), displayName: 'An', isGuest: false, permissions: []}});
    assert.equal(path, '/api/v1/realtime');
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${token(`token-${refreshes}`)}`);
    assert.equal(path.includes('token'), false);
    streamSignal = init?.signal;
    if (++streams === 1) return Response.json({error: {code: 'AUTH_TOKEN_EXPIRED'}}, {status: 401});
    return new Response(': connected\n\n', {headers: {'Content-Type': 'text/event-stream'}});
  });
  await session.restore(true);
  const response = await session.openRealtime(new AbortController().signal);
  assert.equal(response.status, 200); assert.equal(refreshes, 2);
  session.close(); assert.equal(streamSignal?.aborted, true);
});

test('stream parser handles split UTF-8 chunks, CRLF and ignores unknown events', async () => {
  const bytes = new TextEncoder().encode(': connected\r\n\r\nevent: notification\r\ndata: {}\r\n\r\nevent: foreign\ndata: {}\n\nevent: teacher-application\ndata: {}\n\n');
  const body = new ReadableStream<Uint8Array>({start(controller) {for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); controller.close();}});
  const events: string[] = [];
  await consumeRealtime(body, event => events.push(event));
  assert.deepEqual(events, ['notification', 'teacher-application']);
});
