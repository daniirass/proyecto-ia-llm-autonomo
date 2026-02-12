import fs from "node:fs";
import path from "node:path";

const BASE = process.env.LMSTUDIO_BASE_URL || "http://127.0.0.1:1234/v1";
const MODEL = process.env.LMSTUDIO_MODEL || "qwen2.5-14b-instruct-1m";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export function getLmConfig() {
  return { base: BASE, model: MODEL };
}

export async function listModels(): Promise<string[]> {
  const r = await fetch(`${BASE}/models`);
  if (!r.ok) throw new Error(await r.text());
  const data: any = await r.json();
  return data?.data?.map((m: any) => m.id) ?? [];
}

type EmptyDebug = {
  head: any;
  file: string | null;
};

let lastEmptyDebug: EmptyDebug | null = null;

export function consumeLastEmptyDebug() {
  const d = lastEmptyDebug;
  lastEmptyDebug = null;
  return d;
}

function extractText(data: any): string {
  const c0 = data?.choices?.[0];

  const msg = c0?.message?.content;
  if (typeof msg === "string") return msg;

  if (Array.isArray(msg)) {
    const joined = msg
      .map((p: any) => (typeof p === "string" ? p : p?.text ?? ""))
      .join("");
    if (joined) return joined;
  }

  if (typeof c0?.text === "string") return c0.text;

  const delta = c0?.delta?.content;
  if (typeof delta === "string") return delta;

  return "";
}

function dumpDebugFile(data: any) {
  try {
    const dir = path.join(process.cwd(), "debug");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `lm-empty-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
    return file;
  } catch {
    return null;
  }
}

export async function chatOnce(params: {
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
}): Promise<string> {
  const { messages, temperature = 0.2, max_tokens = 512 } = params;

  const r = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      temperature,
      max_tokens,
      stream: false,
      messages
    })
  });

  if (!r.ok) throw new Error(await r.text());

  const data: any = await r.json();
  const text = extractText(data);

  if (!text || !String(text).trim()) {
    const head = {
      model: data?.model,
      id: data?.id,
      choice0: data?.choices?.[0]
    };
    const file = dumpDebugFile(data);
    lastEmptyDebug = { head, file };
    console.warn("⚠️ LM returned EMPTY content (saved debug).");
    return "";
  }

  return text;
}

export async function chatStream(params: {
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
}): Promise<Response> {
  const { messages, temperature = 0.2, max_tokens = 1024 } = params;

  const r = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      temperature,
      max_tokens,
      stream: true,
      messages
    })
  });

  if (!r.ok) throw new Error(await r.text());
  return r;
}