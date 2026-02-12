import { chatOnce, consumeLastEmptyDebug } from "../core/lmstudio.js";
function normKey(k) {
    return k
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}._-]+/gu, ".")
        .replace(/\.+/g, ".")
        .replace(/^\.+|\.+$/g, "");
}
function dedupe(items) {
    const seen = new Set();
    const out = [];
    for (const it of items) {
        const key = normKey(it.key);
        const value = String(it.value ?? "").trim();
        if (!key || !value)
            continue;
        const id = `${key}=${value}`;
        if (seen.has(id))
            continue;
        seen.add(id);
        out.push({ key, value });
    }
    return out;
}
// Heurística rápida (sin LLM) para casos típicos
function fastExtract(text) {
    const out = [];
    const t = text ?? "";
    // Mascotas / nombre
    const dog = t.match(/mi\s+perro\s+se\s+llama\s+([^\.\,\;\n]+)/i)?.[1]?.trim();
    if (dog)
        out.push({ key: "pet.dog.name", value: dog });
    const cat = t.match(/mi\s+gato\s+se\s+llama\s+([^\.\,\;\n]+)/i)?.[1]?.trim();
    if (cat)
        out.push({ key: "pet.cat.name", value: cat });
    const meLlamo = t.match(/me\s+llamo\s+([^\.\,\;\n]+)/i)?.[1]?.trim();
    if (meLlamo)
        out.push({ key: "user.name", value: meLlamo });
    const nombre = t.match(/mi\s+nombre\s+es\s+([^\.\,\;\n]+)/i)?.[1]?.trim();
    if (nombre)
        out.push({ key: "user.name", value: nombre });
    // Ubicación / trabajo / stack
    const vivoEn = t.match(/vivo\s+en\s+([^\.\,\;\n]+)/i)?.[1]?.trim();
    if (vivoEn)
        out.push({ key: "user.city", value: vivoEn });
    const trabajoEn = t.match(/trabajo\s+en\s+([^\.\,\;\n]+)/i)?.[1]?.trim();
    if (trabajoEn)
        out.push({ key: "user.workplace", value: trabajoEn });
    // “uso X” (solo casos seguros)
    if (/uso\s+lm\s+studio/i.test(t) || /utilizo\s+lm\s+studio/i.test(t)) {
        out.push({ key: "stack.llm_runtime", value: "LM Studio" });
    }
    // “recuerda que X = Y” o “recuerda que X: Y”
    const eq = t.match(/recuerda\s+que\s+([^=:\n]+)\s*(=|:)\s*([^\n]+)/i);
    if (eq) {
        const k = normKey(eq[1] ?? "");
        const v = String(eq[3] ?? "").trim();
        if (k && v)
            out.push({ key: `fact.${k}`, value: v });
    }
    return dedupe(out);
}
export const factsExtractTool = {
    name: "facts.extract",
    description: "Extrae hechos (key/value) desde texto del usuario (y opcionalmente respuesta del assistant). Devuelve items KV para guardarlos en notes.",
    schema: {
        type: "object",
        properties: {
            text: { type: "string" },
            assistant_text: { type: "string" }
        },
        required: ["text"],
        additionalProperties: false
    },
    async run(args) {
        try {
            const text = String(args?.text ?? "").trim();
            const assistant_text = String(args?.assistant_text ?? "").trim();
            if (!text)
                return { ok: false, error: "text vacío" };
            // 1) extracción rápida
            const fast = fastExtract(text);
            if (fast.length) {
                return { ok: true, data: { items: fast, source: "fast" } };
            }
            // 2) fallback con LLM (cuando no hay patrón obvio)
            // Regla: SOLO hechos explícitos. Si no, items=[]
            const prompt = "Extrae hechos explícitos del siguiente texto. Devuelve SOLO JSON válido con este formato:\n" +
                `{"items":[{"key":"...","value":"..."}]}\n` +
                "Reglas:\n" +
                "- SOLO hechos explícitos (si no hay ninguno, items=[])\n" +
                "- keys cortas tipo 'user.city', 'user.workplace', 'stack.llm_runtime', etc.\n" +
                "- NO escribas texto fuera del JSON.\n\n" +
                `TEXTO_USUARIO:\n${text}\n\n` +
                (assistant_text ? `RESPUESTA_ASSISTANT (opcional):\n${assistant_text}\n\n` : "");
            const raw = await chatOnce({
                messages: [{ role: "user", content: prompt }],
                temperature: 0.0,
                max_tokens: 220
            });
            consumeLastEmptyDebug();
            let parsed = null;
            try {
                parsed = JSON.parse(raw);
            }
            catch {
                return { ok: true, data: { items: [], source: "llm_invalid_json" } };
            }
            const items = Array.isArray(parsed?.items) ? parsed.items : [];
            const cleaned = dedupe(items.map((x) => ({
                key: String(x?.key ?? ""),
                value: String(x?.value ?? "")
            })));
            return { ok: true, data: { items: cleaned, source: "llm" } };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
