import { randomUUID } from "node:crypto";
import { getDb } from "./db.js";

export type Role = "system" | "user" | "assistant";

export type DbMessage = {
  id: string;
  conversation_id: string;
  role: Role;
  content: string;
  created_at: string;
};

export function createConversation(title?: string) {
  const db = getDb();
  const id = randomUUID();
  const created_at = new Date().toISOString();

  db.prepare(
    `INSERT INTO conversations (id, title, created_at) VALUES (?, ?, ?)`
  ).run(id, title ?? null, created_at);

  return { id, title: title ?? null, created_at };
}

export function listConversations(limit = 50) {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, title, created_at
       FROM conversations
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(limit);
}

export function getConversation(id: string) {
  const db = getDb();
  return db
    .prepare(`SELECT id, title, created_at FROM conversations WHERE id = ?`)
    .get(id);
}

export function addMessage(conversationId: string, role: Role, content: string) {
  const db = getDb();
  const id = randomUUID();
  const created_at = new Date().toISOString();

  db.prepare(
    `INSERT INTO messages (id, conversation_id, role, content, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, conversationId, role, content, created_at);

  return { id, conversation_id: conversationId, role, content, created_at };
}

export function getMessages(conversationId: string, limit = 200) {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, conversation_id, role, content, created_at
       FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at ASC
       LIMIT ?`
    )
    .all(conversationId, limit) as DbMessage[];
}