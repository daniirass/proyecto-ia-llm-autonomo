import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ✅ Ancla el .conversation al root del repo (subiendo desde /scripts)
const ROOT = path.resolve(__dirname, "..");
const FILE = path.join(ROOT, ".conversation");

// Por defecto usa IPv4 para evitar problemas con ::1 en algunos setups.
const API = process.env.API_BASE || "http://127.0.0.1:8787";

const args = process.argv.slice(2);
const text = args.join(" ").trim();

if (!text) {
  console.log('Uso: npm run ask "tu pregunta"');
  console.log("Tip: npm run ask:new  (reinicia conversación)");
  process.exit(1);
}

let conversation_id = null;
if (fs.existsSync(FILE)) {
  const v = fs.readFileSync(FILE, "utf8").trim();
  if (v) conversation_id = v;
}

const body = {
  conversation_id: conversation_id ?? undefined,
  messages: [{ role: "user", content: text }]
};

// Timeout del cliente (ask.sh / terminal). Independiente del timeout del servidor.
const timeoutMs = Number(process.env.ASK_TIMEOUT_MS || 60000);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function doFetchOnce() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API}/api/agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

function isTransientFetchError(err) {
  const msg = String(err?.message || err);
  const code = err?.cause?.code || err?.code;

  return (
    code === "UND_ERR_SOCKET" ||
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    msg.includes("fetch failed") ||
    msg.toLowerCase().includes("socket")
  );
}

function isTransientHttpStatus(status) {
  // típicos cuando el server se está levantando o saturado
  return status === 429 || status === 502 || status === 503 || status === 504;
}

async function doFetchWithRetry(retries = 3) {
  let lastErr;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await doFetchOnce();

      // ✅ Reintenta también en HTTP transitorio
      if (isTransientHttpStatus(res.status) && attempt < retries) {
        const backoff = 600 * Math.pow(1.6, attempt);

        // Solo avisamos a partir del 2º intento real (attempt >= 1)
        if (attempt >= 1) {
          console.warn(
            `Reintentando conexión con el server... (intento ${attempt + 1}/${retries + 1}) [HTTP ${res.status}]`
          );
        }

        await sleep(backoff);
        continue;
      }

      return res;
    } catch (err) {
      lastErr = err;

      // AbortError (timeout) normalmente no merece reintento infinito, pero sí podemos reintentar.
      const name = String(err?.name || "");
      const isAbort = name === "AbortError";

      const transient = isTransientFetchError(err) || isAbort;

      if (!transient || attempt === retries) break;

      const backoff = 600 * Math.pow(1.6, attempt);

      if (attempt >= 1) {
        console.warn(`Reintentando conexión con el server... (intento ${attempt + 1}/${retries + 1})`);
      }

      await sleep(backoff);
    }
  }

  throw lastErr;
}

let r;
try {
  r = await doFetchWithRetry();
} catch (err) {
  const name = String(err?.name || "");
  if (name === "AbortError") {
    console.error(`Timeout del cliente: ASK_TIMEOUT_MS=${timeoutMs}`);
  } else {
    console.error("Error de conexión con el server:", err?.message || err);
  }
  console.error("¿Está el server en ejecución en", API, "?");
  console.error("Tip: cd server && npm run dev");
  process.exit(1);
}

if (!r.ok) {
  const t = await r.text().catch(() => "");
  console.error("HTTP ERROR:", r.status, t);
  process.exit(1);
}

const data = await r.json().catch(() => null);

if (!data) {
  console.error("Respuesta no-JSON del server.");
  process.exit(1);
}

if (data?.conversation_id) {
  fs.writeFileSync(FILE, String(data.conversation_id), "utf8");
}

// Si el server devuelve ok:false, lo mostramos de forma clara.
if (data?.ok === false) {
  console.error(data?.error || data?.text || "Error desconocido");
  process.exit(1);
}

// Si el input contiene bloque ```tool, imprime JSON crudo y termina
if (/```tool[\s\S]*?```/i.test(text)) {
  console.log(JSON.stringify(data, null, 2));
  process.exit(0);
}

console.log(data?.text ?? "");