/** Aggregate counts only; callers must authorize every request before reading a snapshot. */
export function cacheForMinute<Args extends unknown[], T>(read: (...args: Args) => Promise<T>) {
  let cached: {value: T; until: number} | undefined;
  let pending: Promise<T> | undefined;
  return (...args: Args): Promise<T> => {
    if (cached && cached.until > Date.now()) return Promise.resolve(cached.value);
    if (pending) return pending;
    pending = Promise.resolve().then(() => read(...args)).then(value => {
      cached = {value, until: Date.now() + 60_000};
      return value;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}
