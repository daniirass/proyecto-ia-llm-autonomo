// server/src/tools/swiss.ts
// Wrapper minimal para llamadas a la librería swisseph.
// No debe contener tools, protecciones ni timeouts.

export function pCall<T>(fn: (...args: any[]) => void, ...args: any[]): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      fn(...args, (res: T) => {
        if (!res) return reject(new Error("swiss call returned empty result"));
        resolve(res);
      });
    } catch (e) {
      reject(e);
    }
  });
}
