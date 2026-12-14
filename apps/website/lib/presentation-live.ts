export type LiveQuestion = {id: string; answers: {id: string; word: string}[]; video?: string; teacherScreen?: boolean; word?: string; correct?: string};
export type LivePosition = {position: number; hidden: boolean; quiz: boolean; version: number; question?: LiveQuestion};

export function decodeLiveQuestion(value: unknown): LiveQuestion | undefined {
  const row = value as LiveQuestion | null;
  if (!row || !/^[a-f0-9]{64}$/.test(row.id) || !Array.isArray(row.answers) || ![0, 4].includes(row.answers.length) ||
    row.answers.some(answer => !/^[a-f0-9]{64}$/.test(answer.id) || typeof answer.word !== 'string' || answer.word.length > 500) ||
    new Set(row.answers.map(answer => answer.id)).size !== row.answers.length ||
    (row.video !== undefined && !/^\/sign-media\/[a-f0-9]{64}\.mp4$/.test(row.video)) ||
    (row.teacherScreen !== undefined && typeof row.teacherScreen !== 'boolean') ||
    (row.word !== undefined && typeof row.word !== 'string') || (row.correct !== undefined && !/^[a-f0-9]{64}$/.test(row.correct))) return;
  return row;
}

export function decodePresentationSession(value: unknown) {
  const data = value as {id?: unknown} | null;
  return typeof data?.id === 'string' && /^[a-f0-9]{32}$/.test(data.id) ? data.id : undefined;
}

export function presentationEventsPath(code: string, session: string) {
  if (!/^[a-f0-9]{32}$/.test(code) || !/^[a-f0-9]{32}$/.test(session)) return undefined;
  return `/api/v1/shared-collections/${code}/presentations/${session}/events`;
}

export async function consumePresentation(body: ReadableStream<Uint8Array>, update: (state: LivePosition) => void, activity = () => {}) {
  const reader = body.getReader(), decoder = new TextDecoder();
  let buffer = '', version = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return 'disconnected';
      activity(); buffer += decoder.decode(value, {stream: true}); buffer = buffer.replace(/\r\n/g, '\n');
      if (buffer.length > 8192) throw new Error('PRESENTATION_FRAME_TOO_LARGE');
      for (;;) {
        const end = buffer.indexOf('\n\n');
        if (end < 0) break;
        const lines = buffer.slice(0, end).split('\n'); buffer = buffer.slice(end + 2);
        const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim();
        if (event === 'ended') return 'ended';
        if (event !== 'position') continue;
        try {
          const state = JSON.parse(lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n'));
          const question = decodeLiveQuestion(state.question);
          if ((!question && (!Number.isSafeInteger(state.position) || state.position < 1 || state.position > 200)) ||
              !Number.isSafeInteger(state.version) || state.version <= version || typeof state.hidden !== 'boolean' || typeof state.quiz !== 'boolean') continue;
          version = state.version;
          update({position: state.position ?? 1, hidden: state.hidden, quiz: state.quiz, version, ...(question ? {question} : {})});
        } catch { /* Malformed frames cannot change the displayed sign. */ }
      }
    }
  } finally {await reader.cancel().catch(() => undefined); reader.releaseLock();}
}
