import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createAppSession} from '../lib/app-session.ts';
import {consumeRealtime} from '../lib/realtime-stream.ts';

test('authenticated streams use the in-memory token, refresh expired auth and abort with the session', async () => {
  let refreshes = 0, streams = 0;
  let streamSignal: AbortSignal | null | undefined;
  const session = createAppSession(() => assert.fail('unexpected expiry'), async (input, init) => {
    const path = String(input);
    if (path.endsWith('/refresh')) return Response.json({success: true, data: {accessToken: `token-${++refreshes}`}});
    if (path.endsWith('/me')) return Response.json({success: true, data: {id: 'a'.repeat(24), displayName: 'An', isGuest: false, permissions: []}});
    assert.equal(path, '/api/v1/realtime');
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer token-${refreshes}`);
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
