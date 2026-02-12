export const timeTool = {
    name: "time.now",
    description: "Devuelve la fecha y hora actual en formato ISO.",
    schema: {
        type: "object",
        properties: {},
        additionalProperties: false
    },
    async run() {
        return { ok: true, data: { now: new Date().toISOString() } };
    }
};
