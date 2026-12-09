import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createAppSession} from '../lib/app-session.ts';
import {record} from '../lib/auth-session.ts';

for (const version of [1, 2]) test(`existing web export parser downloads streamed JSON v${version}`, async () => {
  const data = {profile: {id: 'a'.repeat(24)}, settings: {}, favorites: [], conversations: [{content: 'Dữ liệu của tôi'}], searchHistory: [],
    learningHistory: [], learningProgress: [], signCollections: [], signNotes: [], personalWords: [], enrollments: [], reviews: [], practiceSessions: [], rewards: [], exportedAt: '2026-12-10T00:00:00.000Z',
    ...(version === 2 ? {exportVersion: 2, sentenceProgress: [{unitId: 'b'.repeat(24), attempts: 2}], sentenceExercises: [{submission: 'my-answer', correct: false}]} : {})};
  const bytes = new TextEncoder().encode(JSON.stringify({success: true, data}));
  const session = createAppSession(() => assert.fail('unexpected sign-out'), async input => {
    if (String(input).endsWith('/refresh')) return Response.json({success: true, data: {accessToken: 'fixture'}});
    if (String(input).endsWith('/me')) return Response.json({success: true, data: {id: 'a'.repeat(24), isGuest: false}});
    assert.equal(String(input), '/api/v1/users/data/export');
    return new Response(new ReadableStream({start(controller) {
      for (let i = 0; i < bytes.length; i += 37) controller.enqueue(bytes.slice(i, i + 37));
      controller.close();
    }}), {headers: {'Content-Type': 'application/json'}});
  });
  try {
    await session.restore(true);
    const parsed = await session.request('/api/v1/users/data/export', record);
    const file = new Blob([JSON.stringify(parsed, null, 2)], {type: 'application/json'});
    assert.deepEqual(JSON.parse(await file.text()), data);
  } finally { session.close(); }
});

test('existing web parser rejects a partial export instead of downloading it', async () => {
  const session = createAppSession(() => assert.fail(), async input => {
    if (String(input).endsWith('/refresh')) return Response.json({success: true, data: {accessToken: 'fixture'}});
    if (String(input).endsWith('/me')) return Response.json({success: true, data: {id: 'a'.repeat(24), isGuest: false}});
    return new Response('{"success":true,"data":{"conversations":[', {headers: {'Content-Type': 'application/json'}});
  });
  try {
    await session.restore(true);
    await assert.rejects(session.request('/api/v1/users/data/export', record));
  } finally { session.close(); }
});
