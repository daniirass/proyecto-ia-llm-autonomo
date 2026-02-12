import { createConversation, addMessage, getMessages } from "../memory/memory.js";
import { getDb } from "../memory/db.js";
function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
}
function pickConversationId(args, ctx) {
    // ✅ prioridad: ctx.conversation_id (real) > args.conversation_id (lo que “dice” el modelo)
    const fromCtx = String(ctx?.conversation_id ?? "").trim();
    if (fromCtx)
        return fromCtx;
    const fromArgs = String(args?.conversation_id ?? "").trim();
    if (fromArgs)
        return fromArgs;
    return "";
}
export const memorySaveTool = {
    name: "memory.save",
    description: "Guarda mensajes en memoria persistente (SQLite). Si no hay conversation_id, crea una conversación.",
    schema: {
        type: "object",
        properties: {
            conversation_id: { type: "string" },
            title: { type: "string" },
            messages: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        role: { type: "string", enum: ["system", "user", "assistant"] },
                        content: { type: "string" }
                    },
                    required: ["role", "content"],
                    additionalProperties: false
                }
            }
        },
        required: ["messages"],
        additionalProperties: false
    },
    async run(args, ctx) {
        try {
            const incoming = Array.isArray(args?.messages) ? args.messages : [];
            if (!incoming.length)
                return { ok: false, error: "messages vacío" };
            let conversation_id = pickConversationId(args, ctx);
            const title = typeof args?.title === "string" ? args.title : undefined;
            if (!conversation_id) {
                const c = createConversation(title);
                conversation_id = c.id;
            }
            let saved = 0;
            for (const m of incoming) {
                const role = String(m?.role ?? "user");
                const content = String(m?.content ?? "");
                if (!content.trim())
                    continue;
                addMessage(conversation_id, role, content);
                saved++;
            }
            return { ok: true, data: { conversation_id, saved } };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
export const memoryRecallTool = {
    name: "memory.recall",
    description: "Recupera los últimos mensajes guardados de una conversación (SQLite).",
    schema: {
        type: "object",
        properties: {
            conversation_id: { type: "string" },
            limit: { type: "number" }
        },
        required: ["conversation_id"],
        additionalProperties: false
    },
    async run(args, ctx) {
        try {
            const conversation_id = pickConversationId(args, ctx);
            if (!conversation_id)
                return { ok: false, error: "conversation_id requerido" };
            const limit = clamp(Number(args?.limit ?? 30), 1, 200);
            const rows = getMessages(conversation_id, limit);
            const messages = rows.map((r) => ({ role: r.role, content: r.content }));
            return { ok: true, data: { conversation_id, messages } };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
export const memorySearchTool = {
    name: "memory.search",
    description: "Busca en la memoria (SQLite) mensajes de una conversación por texto (LIKE). Devuelve matches con contexto mínimo.",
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
    async run(args, ctx) {
        try {
            const conversation_id = pickConversationId(args, ctx);
            if (!conversation_id)
                return { ok: false, error: "conversation_id requerido" };
            const query = String(args?.query ?? "").trim();
            if (!query)
                return { ok: false, error: "query requerido" };
            const limit = clamp(Number(args?.limit ?? 10), 1, 50);
            const db = getDb();
            // Buscamos por LIKE en content
            const rows = db
                .prepare(`
          SELECT id, conversation_id, role, content, created_at
          FROM messages
          WHERE conversation_id = ?
            AND content LIKE ?
          ORDER BY created_at ASC
          LIMIT ?
        `)
                .all(conversation_id, `%${query}%`, limit);
            const matches = rows.map((r) => ({
                id: r.id,
                role: r.role,
                content: r.content,
                created_at: r.created_at
            }));
            return { ok: true, data: { conversation_id, query, matches } };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
