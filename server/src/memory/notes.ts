import { randomUUID } from "node:crypto";
import { getDb } from "./db.js";

export type NoteRow = {
  id: string;
  conversation_id: string;
  key: string;
  value: string;
  updated_at: string;
};

export function upsertNote(conversation_id: string, key: string, value: string) {
  const db = getDb();
  const now = new Date().toISOString();

  // SQLite UPSERT por UNIQUE(conversation_id, key)
  const id = randomUUID();
  db.prepare(
    `
    INSERT INTO notes (id, conversation_id, key, value, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(conversation_id, key)
    DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `
  ).run(id, conversation_id, key, value, now);

  return { conversation_id, key, value, updated_at: now };
}

export function listNotes(conversation_id: string, limit = 100) {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT id, conversation_id, key, value, updated_at
      FROM notes
      WHERE conversation_id = ?
      ORDER BY updated_at DESC
      LIMIT ?
    `
    )
    .all(conversation_id, limit) as NoteRow[];
}

export function getNote(conversation_id: string, key: string) {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT id, conversation_id, key, value, updated_at
      FROM notes
      WHERE conversation_id = ? AND key = ?
      LIMIT 1
    `
    )
    .get(conversation_id, key) as NoteRow | undefined;
}