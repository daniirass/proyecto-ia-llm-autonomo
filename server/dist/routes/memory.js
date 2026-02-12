import { Router } from "express";
import { createConversation, listConversations, getMessages } from "../memory/memory.js";
const router = Router();
// GET /api/memory/conversations
router.get("/conversations", (_req, res) => {
    try {
        const rows = listConversations(50);
        res.json({ ok: true, conversations: rows });
    }
    catch (e) {
        res.status(500).json({ ok: false, error: String(e) });
    }
});
// POST /api/memory/conversations  { "title": "..." }
router.post("/conversations", (req, res) => {
    try {
        const title = typeof req.body?.title === "string" ? req.body.title : undefined;
        const c = createConversation(title);
        res.json({ ok: true, conversation: c });
    }
    catch (e) {
        res.status(500).json({ ok: false, error: String(e) });
    }
});
// GET /api/memory/:id?limit=30
router.get("/:id", (req, res) => {
    try {
        const id = String(req.params.id);
        const limit = Number(req.query.limit ?? 30);
        const rows = getMessages(id, Number.isFinite(limit) ? limit : 30);
        res.json({ ok: true, conversation_id: id, messages: rows });
    }
    catch (e) {
        res.status(500).json({ ok: false, error: String(e) });
    }
});
export default router;
