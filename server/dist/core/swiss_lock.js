// Shared Swiss Ephemeris queue + timeout helpers
// Centraliza la protección contra llamadas no thread-safe a swisseph
export let _swissQueue = Promise.resolve();
export function runSwissExclusive(fn) {
    const run = _swissQueue.then(fn, fn);
    _swissQueue = run.then(() => undefined, () => undefined);
    return run;
}
export async function withTimeout(p, ms, label) {
    let t;
    const timeout = new Promise((_, reject) => {
        t = setTimeout(() => reject(new Error(`Timeout ${ms}ms en ${label}`)), ms);
    });
    try {
        return await Promise.race([p, timeout]);
    }
    finally {
        clearTimeout(t);
    }
}
