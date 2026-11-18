const ttl = 5 * 60 * 1000;

export function cacheSitemap<T>(load: () => Promise<T>, fallback: () => T, now = Date.now) {
  let cached: { value: T; expiresAt: number } | undefined;
  let pending: Promise<T> | undefined;

  return function read() {
    if (cached && now() < cached.expiresAt) return Promise.resolve(cached.value);
    pending ??= Promise.resolve().then(load).then((value) => {
      cached = { value, expiresAt: now() + ttl };
      return value;
    }).catch(() => cached ? cached.value : fallback())
      .finally(() => { pending = undefined; });
    return pending;
  };
}
