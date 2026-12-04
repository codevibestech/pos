/** Share matching in-flight reads within one caller scope. Settled results are never cached. */
export function deduplicateRead<Args extends unknown[], Result>(
  keyFor: (...args: Args) => string,
  read: (...args: Args) => Promise<Result>,
): (...args: Args) => Promise<Result> {
  const pending = new Map<string, Promise<Result>>();
  return (...args) => {
    const key = keyFor(...args);
    const existing = pending.get(key);
    if (existing) return existing;

    const request = read(...args).finally(() => { pending.delete(key); });
    pending.set(key, request);
    return request;
  };
}
