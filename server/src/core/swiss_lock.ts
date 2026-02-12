// Shared Swiss Ephemeris queue + timeout helpers
// Centraliza la protección contra llamadas no thread-safe a swisseph
export let _swissQueue: Promise<any> = Promise.resolve();

export function runSwissExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = _swissQueue.then(fn, fn);
  _swissQueue = run.then(() => undefined, () => undefined);
  return run;
}

export async function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let t: any;
  const timeout = new Promise<never>((_, reject) => {
    t = setTimeout(() => reject(new Error(`Timeout ${ms}ms en ${label}`)), ms);
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(t);
  }
}
