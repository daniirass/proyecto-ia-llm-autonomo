function safeJsonParse(s) {
    try {
        return JSON.parse(s);
    }
    catch {
        return null;
    }
}
// Extrae el primer objeto JSON balanceado {...} de un texto
function extractFirstJsonObject(text) {
    const start = text.indexOf("{");
    if (start === -1)
        return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (inString) {
            if (escaped) {
                escaped = false;
            }
            else if (ch === "\\") {
                escaped = true;
            }
            else if (ch === '"') {
                inString = false;
            }
            continue;
        }
        if (ch === '"') {
            inString = true;
            continue;
        }
        if (ch === "{")
            depth++;
        if (ch === "}")
            depth--;
        if (depth === 0) {
            return text.slice(start, i + 1);
        }
    }
    return null;
}
/**
 * Detecta tool calls en 2 formatos:
 *
 * A) Formato estricto:
 * ```tool
 * {"tool":"time.now","args":{}}
 * ```
 *
 * B) Formato “libre”:
 * memory.search
 * {"conversation_id":"...","query":"perro","limit":1}
 */
export function extractToolCalls(text) {
    const calls = [];
    if (!text || !text.trim())
        return calls;
    // -------------------------
    // A) Bloques ```tool ... ```
    // -------------------------
    const fenced = /```tool\s*([\s\S]*?)```/g;
    let match;
    while ((match = fenced.exec(text))) {
        const raw = match[1]?.trim();
        if (!raw)
            continue;
        const obj = safeJsonParse(raw);
        if (obj?.tool)
            calls.push({ tool: String(obj.tool), args: obj.args ?? {} });
    }
    if (calls.length)
        return calls;
    // ---------------------------------------------
    // B) Formato libre: "tool.name\n{...json...}"
    // ---------------------------------------------
    const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    if (!lines.length)
        return calls;
    const toolName = lines[0];
    const looksLikeTool = /^[a-z0-9_]+\.[a-z0-9_]+$/i.test(toolName);
    if (!looksLikeTool)
        return calls;
    // Intentamos localizar el primer objeto JSON balanceado
    const jsonRaw = extractFirstJsonObject(text);
    if (!jsonRaw) {
        calls.push({ tool: toolName, args: {} });
        return calls;
    }
    const args = safeJsonParse(jsonRaw);
    calls.push({ tool: toolName, args: args ?? {} });
    return calls;
}
