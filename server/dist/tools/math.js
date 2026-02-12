export const mathEvalTool = {
    name: "math.eval",
    description: "Evalúa una expresión matemática simple (solo números y + - * / ( ) .).",
    schema: {
        type: "object",
        properties: {
            expression: { type: "string" }
        },
        required: ["expression"],
        additionalProperties: false
    },
    async run(args) {
        const expr = String(args?.expression ?? "").trim();
        if (!expr)
            return { ok: false, error: "expression vacío" };
        // Seguridad básica: solo caracteres matemáticos
        if (!/^[0-9+\-*/().\s]+$/.test(expr)) {
            return { ok: false, error: "Expresión no permitida" };
        }
        try {
            // eslint-disable-next-line no-new-func
            const value = Function(`"use strict"; return (${expr});`)();
            return { ok: true, data: { value } };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
