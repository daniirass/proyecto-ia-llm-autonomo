import { Router } from "express";
import { createConversation, getConversation, getMessages, listConversations } from "../memory/memory.js";
const router = Router();
// GET /api/conversations
router.get("/", (req, res) => {
    const limit = Number(req.query.limit) || 50;
    const items = listConversations(limit);
    res.json({ ok: true, items });
});
// POST /api/conversations
router.post("/", (req, res) => {
    const { title } = req.body;
    const convo = createConversation(title);
    res.json({ ok: true, conversation: convo });
});
// GET /api/conversations/:id
router.get("/:id", (req, res) => {
    const convo = getConversation(req.params.id);
    if (!convo)
        return res.status(404).json({ ok: false, error: "Not found" });
    res.json({ ok: true, conversation: convo });
});
// GET /api/conversations/:id/messages
router.get("/:id/messages", (req, res) => {
    const limit = Number(req.query.limit) || 200;
    const convo = getConversation(req.params.id);
    if (!convo)
        return res.status(404).json({ ok: false, error: "Not found" });
    const messages = getMessages(req.params.id, limit);
    res.json({ ok: true, conversation: convo, messages });
});
export default router;
