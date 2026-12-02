export function discoveryQuery(params: URLSearchParams, changes: Partial<{search: string; sort: string; topic: string; cursor: string}> = {}) {
  const cursor = params.get('cursor') || '';
  return {
    search: (params.get('search') || '').trim().slice(0, 80),
    sort: params.get('sort') === 'popular' ? 'popular' : 'newest',
    topic: /^[a-f\d]{24}$/i.test(params.get('topic') || '') ? params.get('topic') || '' : '',
    cursor: cursor.length <= 2048 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(cursor) ? cursor : '',
    ...changes,
  };
}
