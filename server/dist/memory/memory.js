import { randomUUID } from "node:crypto";
import { getDb } from "./db.js";
export function createConversation(title) {
    const db = getDb();
    const id = randomUUID();
    const created_at = new Date().toISOString();
    db.prepare(`INSERT INTO conversations (id, title, created_at) VALUES (?, ?, ?)`).run(id, title ?? null, created_at);
    return { id, title: title ?? null, created_at };
}
export function listConversations(limit = 50) {
    const db = getDb();
    return db
        .prepare(`SELECT id, title, created_at
       FROM conversations
       ORDER BY created_at DESC
       LIMIT ?`)
        .all(limit);
}
export function getConversation(id) {
    const db = getDb();
    return db
        .prepare(`SELECT id, title, created_at FROM conversations WHERE id = ?`)
        .get(id);
}
export function addMessage(conversationId, role, content) {
    const db = getDb();
    const id = randomUUID();
    const created_at = new Date().toISOString();
    db.prepare(`INSERT INTO messages (id, conversation_id, role, content, created_at)
     VALUES (?, ?, ?, ?, ?)`).run(id, conversationId, role, content, created_at);
    return { id, conversation_id: conversationId, role, content, created_at };
}
export function getMessages(conversationId, limit = 200) {
    const db = getDb();
    return db
        .prepare(`SELECT id, conversation_id, role, content, created_at
       FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at ASC
       LIMIT ?`)
        .all(conversationId, limit);
}
