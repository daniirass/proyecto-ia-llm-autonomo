import { Router } from "express";
import { chatOnce, chatStream } from "../core/lmstudio.js";
import { addMessage, createConversation, getMessages } from "../memory/memory.js";
const router = Router();
// POST /api/chat  (no streaming)
router.post("/", async (req, res) => {
    try {
        const { conversation_id, title, messages, temperature, max_tokens } = req.body;
        const convo = conversation_id?.trim()
            ? { id: conversation_id.trim() }
            : createConversation(title ?? "Nueva conversación");
        const inputMessages = Array.isArray(messages) && messages.length > 0
            ? messages
            : getMessages(convo.id).map((m) => ({
                role: m.role,
                content: m.content
            }));
        if (!inputMessages.length) {
            return res.status(400).json({
                ok: false,
                error: "No hay messages (ni historial) para enviar al modelo"
            });
        }
        const last = inputMessages[inputMessages.length - 1];
        if (last?.role === "user")
            addMessage(convo.id, "user", last.content);
        const text = await chatOnce({
            messages: inputMessages,
            temperature,
            max_tokens
        });
        addMessage(convo.id, "assistant", text);
        res.json({ ok: true, conversation_id: convo.id, text });
    }
    catch (e) {
        res.status(500).json({ ok: false, error: String(e) });
    }
});
// POST /api/chat/stream  (SSE)
router.post("/stream", async (req, res) => {
    try {
        const { conversation_id, title, messages, temperature, max_tokens } = req.body;
        const convo = conversation_id?.trim()
            ? { id: conversation_id.trim() }
            : createConversation(title ?? "Nueva conversación");
        const inputMessages = Array.isArray(messages) && messages.length > 0
            ? messages
            : getMessages(convo.id).map((m) => ({
                role: m.role,
                content: m.content
            }));
        if (!inputMessages.length) {
            return res.status(400).json({ ok: false, error: "No hay messages" });
        }
        const last = inputMessages[inputMessages.length - 1];
        if (last?.role === "user")
            addMessage(convo.id, "user", last.content);
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        // Enviamos el conversation_id al principio
        res.write(`event: meta\ndata: ${JSON.stringify({
            conversation_id: convo.id
        })}\n\n`);
        const upstream = await chatStream({
            messages: inputMessages,
            temperature,
            max_tokens
        });
        if (!upstream.body) {
            res.write(`event: error\ndata: ${JSON.stringify({ error: "No stream body" })}\n\n`);
            return res.end();
        }
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";
        let full = "";
        while (true) {
            const { value, done } = await reader.read();
            if (done)
                break;
            buffer += decoder.decode(value, { stream: true });
            const parts = buffer.split("\n\n");
            buffer = parts.pop() ?? "";
            for (const part of parts) {
                const line = part.trim();
                if (!line.startsWith("data:"))
                    continue;
                const dataStr = line.replace(/^data:\s*/, "");
                if (dataStr === "[DONE]") {
                    if (full.trim())
                        addMessage(convo.id, "assistant", full);
                    res.write(`event: done\ndata: {}\n\n`);
                    res.end();
                    return;
                }
                try {
                    const json = JSON.parse(dataStr);
                    const delta = json?.choices?.[0]?.delta?.content ?? "";
                    if (delta) {
                        full += delta;
                        res.write(`event: token\ndata: ${JSON.stringify({ token: delta })}\n\n`);
                    }
                }
                catch {
                    // ignore
                }
            }
        }
        if (full.trim())
            addMessage(convo.id, "assistant", full);
        res.write(`event: done\ndata: {}\n\n`);
        res.end();
    }
    catch (e) {
        res.write(`event: error\ndata: ${JSON.stringify({ error: String(e) })}\n\n`);
        res.end();
    }
});
export default router;
