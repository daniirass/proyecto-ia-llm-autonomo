import { createConversation } from "../memory/memory.js";
import { upsertNote, listNotes } from "../memory/notes.js";
function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
}
export const notesUpsertTool = {
    name: "notes.upsert",
    description: "Guarda/actualiza notas semánticas (KV) en SQLite. Si no hay conversation_id, crea una conversación.",
    schema: {
        type: "object",
        properties: {
            conversation_id: { type: "string" },
            title: { type: "string" },
            items: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        key: { type: "string" },
                        value: { type: "string" }
                    },
                    required: ["key", "value"],
                    additionalProperties: false
                }
            }
        },
        required: ["items"],
        additionalProperties: false
    },
    async run(args) {
        try {
            const items = Array.isArray(args?.items) ? args.items : [];
            if (!items.length)
                return { ok: false, error: "items vacío" };
            let conversation_id = String(args?.conversation_id ?? "").trim();
            const title = typeof args?.title === "string" ? args.title : undefined;
            if (!conversation_id) {
                const c = createConversation(title);
                conversation_id = c.id;
            }
            const saved = [];
            for (const it of items) {
                const key = String(it?.key ?? "").trim();
                const value = String(it?.value ?? "").trim();
                if (!key || !value)
                    continue;
                upsertNote(conversation_id, key, value);
                saved.push({ key, value });
            }
            return { ok: true, data: { conversation_id, saved } };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
export const notesGetTool = {
    name: "notes.get",
    description: "Devuelve notas (KV) de una conversación (SQLite).",
    schema: {
        type: "object",
        properties: {
            conversation_id: { type: "string" },
            limit: { type: "number" }
        },
        required: ["conversation_id"],
        additionalProperties: false
    },
    async run(args) {
        try {
            const conversation_id = String(args?.conversation_id ?? "").trim();
            if (!conversation_id)
                return { ok: false, error: "conversation_id requerido" };
            const limit = clamp(Number(args?.limit ?? 50), 1, 200);
            const rows = listNotes(conversation_id, limit);
            const notes = rows.map((r) => ({
                key: r.key,
                value: r.value,
                updated_at: r.updated_at
            }));
            return { ok: true, data: { conversation_id, notes } };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
/* ================================
   🔎 notes.search (NUEVA TOOL)
================================ */
export const notesSearchTool = {
    name: "notes.search",
    description: "Busca en notas (KV) por texto en key o value (LIKE). Devuelve coincidencias.",
    schema: {
        type: "object",
        properties: {
            conversation_id: { type: "string" },
            query: { type: "string" },
            limit: { type: "number" }
        },
        required: ["conversation_id", "query"],
        additionalProperties: false
    },
    async run(args) {
        try {
            const conversation_id = String(args?.conversation_id ?? "").trim();
            const query = String(args?.query ?? "").trim();
            if (!conversation_id) {
                return { ok: false, error: "conversation_id requerido" };
            }
            if (!query) {
                return { ok: false, error: "query vacío" };
            }
            const limit = clamp(Number(args?.limit ?? 20), 1, 200);
            const rows = listNotes(conversation_id, 200);
            const q = query.toLowerCase();
            const matches = rows
                .filter((r) => r.key.toLowerCase().includes(q) ||
                r.value.toLowerCase().includes(q))
                .slice(0, limit)
                .map((r) => ({
                key: r.key,
                value: r.value,
                updated_at: r.updated_at
            }));
            return {
                ok: true,
                data: { conversation_id, query, matches }
            };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
