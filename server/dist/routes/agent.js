import { Router } from "express";
import { runAgent } from "../agents/agent.js";
const router = Router();
// POST /api/agent
router.post("/", async (req, res) => {
    // Evita sockets colgados / cierres raros
    // - si el cliente aborta, no intentamos escribir en la respuesta
    // - ponemos un timeout razonable (el LLM puede tardar)
    let aborted = false;
    const markAborted = () => {
        aborted = true;
    };
    // Si el cliente corta la conexión
    req.on("aborted", markAborted);
    // Si la conexión se cierra por cualquier motivo
    res.on("close", markAborted);
    // Timeout (ms). Puedes sobreescribirlo con AGENT_ROUTE_TIMEOUT_MS
    // Nota: esto limita el tiempo de respuesta, pero NO puede cancelar runAgent internamente.
    const envTimeout = Number(process.env.AGENT_ROUTE_TIMEOUT_MS);
    const timeoutMs = Number.isFinite(envTimeout) && envTimeout > 0 ? envTimeout : 120000;
    // En Node/Express, el timeout más fiable suele ser el del response.
    // Aun así, dejamos ambos para cubrir más casos.
    req.setTimeout(timeoutMs);
    res.setTimeout(timeoutMs);
    try {
        const { messages, conversation_id } = (req.body ?? {});
        if (!messages || !Array.isArray(messages)) {
            return res.status(400).json({ ok: false, error: "messages inválido" });
        }
        // Guardrails: evita payloads absurdos
        if (messages.length > 80) {
            return res.status(400).json({ ok: false, error: "Demasiados mensajes (máx 80)" });
        }
        // Si el cliente ya abortó, cortamos pronto
        if (aborted)
            return;
        // Promise.race con timeout, asegurando clearTimeout (evita timers colgados)
        let timeoutId = null;
        const timeoutPromise = new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error("AGENT_ROUTE_TIMEOUT")), timeoutMs);
        });
        const agentPromise = runAgent({ messages, conversation_id });
        const out = await Promise.race([agentPromise, timeoutPromise]).finally(() => {
            if (timeoutId)
                clearTimeout(timeoutId);
            timeoutId = null;
        });
        // Si se cerró mientras calculábamos, no respondemos
        if (aborted)
            return;
        return res.json({
            ok: out.ok,
            text: out.text ?? "",
            conversation_id: out.conversation_id ?? null,
            debug: out.debug ?? null
        });
    }
    catch (e) {
        if (aborted)
            return;
        const msg = String(e);
        const isTimeout = msg.includes("AGENT_ROUTE_TIMEOUT") ||
            msg.includes("ETIMEDOUT") ||
            msg.toLowerCase().includes("timeout");
        if (!res.headersSent) {
            if (isTimeout) {
                return res.status(504).json({ ok: false, error: "Timeout esperando respuesta del agente" });
            }
            return res.status(500).json({ ok: false, error: msg });
        }
    }
});
export default router;
