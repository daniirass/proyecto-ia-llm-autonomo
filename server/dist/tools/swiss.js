// server/src/tools/swiss.ts
// Wrapper minimal para llamadas a la librería swisseph.
// No debe contener tools, protecciones ni timeouts.
export function pCall(fn, ...args) {
    return new Promise((resolve, reject) => {
        try {
            fn(...args, (res) => {
                if (!res)
                    return reject(new Error("swiss call returned empty result"));
                resolve(res);
            });
        }
        catch (e) {
            reject(e);
        }
    });
}
