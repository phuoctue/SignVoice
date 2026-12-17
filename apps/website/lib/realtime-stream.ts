export type RealtimeEvent = 'notification' | 'teacher-application' | 'teacher-review' | 'collection-teaching' | 'classroom' | 'appearance';
export async function consumeRealtime(body: ReadableStream<Uint8Array>, onChange: (event: RealtimeEvent) => void, onActivity = () => {}) {
  const reader = body.getReader(), decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return;
      onActivity();
      buffer += decoder.decode(value, {stream: true});
      buffer = buffer.replace(/\r\n/g, '\n');
      if (buffer.length > 65536) throw new Error('REALTIME_FRAME_TOO_LARGE');
      for (;;) {
        const end = buffer.indexOf('\n\n');
        if (end < 0) break;
        const event = buffer.slice(0, end).split('\n').find(line => line.startsWith('event:'))?.slice(6).trim();
        buffer = buffer.slice(end + 2);
        if (event === 'notification' || event === 'teacher-application' || event === 'teacher-review' || event === 'collection-teaching' || event === 'classroom' || event === 'appearance') onChange(event);
      }
    }
  } finally {await reader.cancel().catch(() => undefined); reader.releaseLock();}
}
