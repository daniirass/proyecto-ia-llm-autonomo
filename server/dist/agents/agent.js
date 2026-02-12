// server/src/agents/agent.ts
import { chatOnce, consumeLastEmptyDebug } from "../core/lmstudio.js";
import { listTools, getTool } from "../tools/registry.js";
import { buildSystemPrompt } from "./systemPrompt.js";
import { extractToolCalls } from "./toolProtocol.js";
function lastUserText(messages) {
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i]?.role === "user")
            return messages[i].content ?? "";
    }
    return "";
}
function userForcesTool(text) {
    const t = text.toLowerCase();
    return t.includes("usa una tool") || t.includes("usando tool") || t.includes("use a tool") || t.includes("tool");
}
function userWantsToolList(text) {
    const t = text.toLowerCase();
    return (t.includes("listar tools") ||
        t.includes("lista de tools") ||
        t.includes("herramientas disponibles") ||
        t.includes("tools disponibles") ||
        t.includes("tool.list") ||
        t.includes("lista de herramientas"));
}
function userWantsTime(text) {
    const t = text.toLowerCase();
    return t.includes("qué hora") || t.includes("que hora") || t.includes("hora es") || t.includes("dime la hora") || t.includes("time.now");
}
function userWantsMath(text) {
    const t = text.toLowerCase();
    return t.includes("calcula") || t.includes("calcular") || t.includes("resolver") || t.includes("evalúa") || t.includes("evalua") || t.includes("math.eval");
}
function extractMathExpression(text) {
    // Preferencia: expresión dentro de backticks `...`
    const bt = text.match(/`([^`]+)`/)?.[1]?.trim();
    if (bt && /^[0-9+\-*/().\s]+$/.test(bt))
        return bt;
    // Fallback: primera subcadena que parezca una expresión matemática
    const m = text.match(/[0-9][0-9+\-*/().\s]+/);
    const raw = m?.[0]?.trim();
    if (raw && /^[0-9+\-*/().\s]+$/.test(raw))
        return raw;
    return null;
}
function userWantsNakshatraPositions(text) {
    const t = text.toLowerCase();
    // intención Jyotish / Nakshatra
    const hasNak = t.includes("nakshatra") || t.includes("nakshatras") || t.includes("pada") || t.includes("padas");
    const hasCore = t.includes("asc") ||
        t.includes("ascendente") ||
        t.includes("ascendant") ||
        t.includes("sol") ||
        t.includes("sun") ||
        t.includes("luna") ||
        t.includes("moon");
    // también acepta cuando el usuario pide “asc/sol/luna” sin decir nakshatra explícitamente
    const asksAscSolMoon = (t.includes("asc") || t.includes("ascendente")) && (t.includes("sol") || t.includes("sun")) && (t.includes("luna") || t.includes("moon"));
    return (hasNak && hasCore) || asksAscSolMoon;
}
function extractIsoFromText(text) {
    // ISO completo (con Z o con offset)
    const iso1 = text.match(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})\b/);
    if (iso1?.[0])
        return iso1[0];
    // ISO sin zona -> asumimos Z (UTC)
    const iso2 = text.match(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?\b/);
    if (iso2?.[0])
        return iso2[0] + "Z";
    return null;
}
function extractLatLonFromText(text) {
    // Formato: lat=.. lon=..
    const m1 = text.match(/\blat\s*[:=]\s*(-?\d+(?:\.\d+)?)\b[\s,;]+\blon\s*[:=]\s*(-?\d+(?:\.\d+)?)\b/i);
    if (m1?.[1] && m1?.[2]) {
        const lat = Number(m1[1]);
        const lon = Number(m1[2]);
        if (Number.isFinite(lat) && Number.isFinite(lon))
            return { lat, lon };
    }
    // Formato: "37.1773,-3.5986" (o con espacio)
    const m2 = text.match(/\b(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\b/);
    if (m2?.[1] && m2?.[2]) {
        const lat = Number(m2[1]);
        const lon = Number(m2[2]);
        // heurística simple: lat en [-90,90], lon en [-180,180]
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
            return { lat, lon };
    }
    // Formato: "lat 37.1" y luego "lon -3.5" en cualquier orden
    const latM = text.match(/\blat\b\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i);
    const lonM = text.match(/\blon\b\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i);
    if (latM?.[1] && lonM?.[1]) {
        const lat = Number(latM[1]);
        const lon = Number(lonM[1]);
        if (Number.isFinite(lat) && Number.isFinite(lon))
            return { lat, lon };
    }
    return null;
}
function extractHsysFromText(text) {
    const m = text.match(/\bhsys\s*[:=]\s*"?([A-Za-z])"?/i);
    return m?.[1] ? m[1].toUpperCase() : null;
}
function extractSiderealFromText(text) {
    // sidereal: true/false
    const m = text.match(/\bsidereal\s*[:=]\s*(true|false)\b/i);
    if (!m?.[1])
        return null;
    return m[1].toLowerCase() === "true";
}
// El modelo se queda mudo con role:"system" -> lo metemos como user
function buildPreludeUserMessage(systemPrompt) {
    return {
        role: "user",
        content: "INSTRUCCIONES DEL AGENTE (síguelas estrictamente):\n" +
            systemPrompt +
            "\n\n---\nA continuación está la conversación.\n"
    };
}
async function saveMemory(conversation_id, messages) {
    const tool = getTool("memory.save");
    if (!tool)
        return null;
    return tool.run({ conversation_id, messages }, { conversation_id });
}
async function forceTool(name, args, conversation_id) {
    const tool = getTool(name);
    if (!tool)
        return { ok: false, tool: name, error: `Tool ${name} no registrada` };
    try {
        const res = await tool.run(args, { conversation_id });
        // 🔒 Garantiza que siempre venga el nombre de la tool
        if (res && typeof res === "object")
            return { tool: name, ...res };
        return { tool: name, ok: true, data: res };
    }
    catch (e) {
        return { tool: name, ok: false, error: String(e) };
    }
}
/* =========================
   FORMATO JYOTISH (SÍDERAL)
========================= */
const SIGN_ES = [
    "Aries",
    "Tauro",
    "Géminis",
    "Cáncer",
    "Leo",
    "Virgo",
    "Libra",
    "Escorpio",
    "Sagitario",
    "Capricornio",
    "Acuario",
    "Piscis"
];
function toDmsInSign(deg0to360) {
    const x = ((Number(deg0to360) % 360) + 360) % 360;
    const signIndex = Math.floor(x / 30);
    const within = x - signIndex * 30;
    const deg = Math.floor(within);
    const minFloat = (within - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = Math.round((minFloat - min) * 60);
    // normaliza overflow de segundos/minutos por redondeo
    let d = deg, m = min, s = sec;
    if (s >= 60) {
        s -= 60;
        m += 1;
    }
    if (m >= 60) {
        m -= 60;
        d += 1;
    }
    if (d >= 30) {
        d -= 30;
    } // dentro del signo
    const pad2 = (n) => String(n).padStart(2, "0");
    return {
        sign: SIGN_ES[signIndex] ?? `Signo#${signIndex}`,
        deg: d,
        min: m,
        sec: s,
        text: `${d}°${pad2(m)}'${pad2(s)}"`
    };
}
function formatAscSunFromSwissBirthChart(observation) {
    const data = observation?.data ?? {};
    const asc = Number(data?.ascendant);
    const sunLon = Number(data?.sun?.lon);
    if (!Number.isFinite(asc) || !Number.isFinite(sunLon))
        return null;
    const ascFmt = toDmsInSign(asc);
    const sunFmt = toDmsInSign(sunLon);
    const mode = data?.sidereal ? "Sideral (Lahiri)" : "Tropical";
    return `Ascendente: ${ascFmt.sign} ${ascFmt.text} | Sol: ${sunFmt.sign} ${sunFmt.text} — ${mode}.`;
}
/* =========================
   NUEVO: swiss.nakshatra_positions
   - salida determinista: Asc/Sol/Luna con Nakshatra/Pada
========================= */
function fmtNP(obj) {
    // obj: { sign, dms, nakshatra:{name,pada} } (según tu tool)
    const sign = String(obj?.sign ?? "");
    const dms = String(obj?.dms ?? "");
    const nkName = String(obj?.nakshatra?.name ?? "");
    const nkPada = obj?.nakshatra?.pada;
    if (!sign || !dms)
        return null;
    if (nkName && Number.isFinite(Number(nkPada))) {
        return `${sign} ${dms} (${nkName} pada ${nkPada})`;
    }
    if (nkName)
        return `${sign} ${dms} (${nkName})`;
    return `${sign} ${dms}`;
}
function formatNakshatraPositions(observation) {
    const data = observation?.data ?? {};
    const asc = data?.asc;
    const sun = data?.sun;
    const moon = data?.moon;
    const a = fmtNP(asc);
    const s = fmtNP(sun);
    const m = fmtNP(moon);
    if (!a || !s || !m)
        return null;
    const mode = data?.sidereal ? "Sideral (Lahiri)" : "Tropical";
    return `Asc: ${a} | Sol: ${s} | Luna: ${m} — ${mode}.`;
}
/* =========================
   NUEVO: tool.list
   - salida determinista para evitar recortes del LLM
========================= */
function formatToolListFromObservation(observation) {
    const tools = observation?.data?.tools;
    if (!Array.isArray(tools))
        return null;
    const names = tools
        .map((t) => String(t?.name ?? "").trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
    if (!names.length)
        return "No hay tools registradas.";
    return names.join("\n");
}
function extractToolNameFromExistenceQuestion(userQuestion) {
    const q = String(userQuestion ?? "");
    // Prefer backticked name: `swiss.nakshatra_positions`
    const bt = q.match(/`([^`]+)`/i)?.[1]?.trim();
    if (bt && /^[a-z0-9_.-]+$/i.test(bt))
        return bt;
    // Patterns like: "¿existe la tool X?", "existe la herramienta X", "hay tool X"
    const m = q.match(/\b(?:existe|hay)\s+(?:la\s+)?(?:tool|herramienta)\s+([a-z0-9_.-]+)/i);
    if (m?.[1])
        return m[1].trim();
    // Last resort: pick the first token that looks like a tool name
    const t = q.match(/\b[a-z0-9]+(?:[._-][a-z0-9]+)+\b/i)?.[0]?.trim();
    if (t)
        return t;
    return null;
}
/**
 * Responde usando SOLO la OBSERVATION.
 * - Para swiss.birth_chart: respuesta determinista (Asc + Sol).
 * - Para swiss.nakshatra_positions: respuesta determinista (Asc+Sol+Luna Nakshatra/Pada).
 * - Para el resto: fallback LLM estable.
 */
async function answerFromObservation(observation, userQuestion) {
    if (!observation || observation.ok !== true) {
        return {
            text: `Error al ejecutar la tool: ${observation?.error ?? "desconocido"}`,
            debug: null
        };
    }
    // ✅ Determinista: math.eval (solo el resultado, sin comentarios)
    // Formatos soportados: { data: { result } } | { data: { value } } | { data: number/string }
    if (observation?.data != null) {
        const d = observation.data;
        const candidate = (d && typeof d === "object" && (d.result ?? d.value ?? d.output ?? d.answer)) ?? d;
        // Si parece un número o string simple, devolvemos SOLO eso.
        if (typeof candidate === "number" && Number.isFinite(candidate)) {
            return { text: String(candidate), debug: null };
        }
        if (typeof candidate === "string") {
            const s = candidate.trim();
            // Evita devolver JSON entero accidentalmente
            if (s && s.length <= 200 && !s.startsWith("{") && !s.startsWith("[")) {
                return { text: s, debug: null };
            }
        }
    }
    // ✅ Determinista: tool.list (evita que el LLM trunque la lista)
    if (Array.isArray(observation?.data?.tools)) {
        const askedTool = extractToolNameFromExistenceQuestion(userQuestion);
        const wantsYesNo = /\b(?:si|sí|no)\b/i.test(userQuestion) && /\b(?:existe|hay)\b/i.test(userQuestion);
        if (askedTool && wantsYesNo) {
            const names = new Set(observation.data.tools
                .map((t) => String(t?.name ?? "").trim())
                .filter(Boolean));
            const ok = names.has(askedTool);
            return { text: ok ? "SI" : "NO", debug: null };
        }
        const txt = formatToolListFromObservation(observation);
        if (txt)
            return { text: txt, debug: null };
    }
    // ✅ Determinista: cualquier tool que devuelva summary/text
    // (prioridad alta para evitar que otros formateadores “pisen” la respuesta)
    {
        const d = observation?.data ?? {};
        const txt = (typeof d?.summary === "string" && d.summary.trim()) ||
            (typeof d?.text === "string" && d.text.trim()) ||
            (typeof d?.result === "string" && d.result.trim());
        if (txt)
            return { text: txt, debug: null };
    }
    // ✅ Determinista: swiss.jyotish_summary
    // Evita que el formateador de nakshatras "pise" el summary.
    if (observation?.tool === "swiss.jyotish_summary") {
        const d = observation?.data ?? {};
        const txt = (typeof d?.text === "string" && d.text) ||
            (typeof d?.summary === "string" && d.summary) ||
            (typeof d?.result === "string" && d.result);
        if (txt)
            return { text: txt, debug: null };
        // Si la tool aún no devuelve texto, devolvemos el JSON para depurar.
        return { text: JSON.stringify({ tool: observation?.tool, data: d }, null, 2), debug: null };
    }
    // ✅ Determinista: swiss.nakshatra_positions
    // Importante: SOLO formateamos esto cuando la tool es exactamente nakshatra_positions.
    if (observation?.tool === "swiss.nakshatra_positions") {
        const line = formatNakshatraPositions(observation);
        if (line)
            return { text: line, debug: null };
    }
    // ✅ Determinista: swiss.birth_chart
    if (observation?.data?.sun && observation?.data?.ascendant != null) {
        const swissLine = formatAscSunFromSwissBirthChart(observation);
        if (swissLine)
            return { text: swissLine, debug: null };
    }
    // Fallback genérico con LLM
    const final = await chatOnce({
        messages: [
            {
                role: "user",
                content: "Tienes una OBSERVATION (resultado de una tool) y una PREGUNTA del usuario.\n" +
                    "Responde la PREGUNTA usando SOLO la OBSERVATION.\n" +
                    "Si la OBSERVATION contiene mucha info, resume y contesta lo que piden.\n" +
                    "No inventes nada.\n\n" +
                    `PREGUNTA:\n${userQuestion}\n\n` +
                    `OBSERVATION:\n${JSON.stringify(observation)}`
            }
        ],
        temperature: 0.1,
        max_tokens: 260
    });
    const emptyDbg = consumeLastEmptyDebug();
    return { text: final, debug: emptyDbg };
}
export async function runAgent(params) {
    const { messages, conversation_id, maxTurns = 6 } = params;
    const tools = listTools();
    const systemPrompt = buildSystemPrompt(tools);
    let debug = null;
    const u = lastUserText(messages);
    // ✅ FAST PATH: si el usuario manda bloques ```tool```, ejecutamos directamente.
    {
        const directCalls = extractToolCalls(u);
        if (directCalls.length) {
            let lastObs = null;
            for (const call of directCalls) {
                lastObs = await forceTool(call.tool, call.args ?? {}, conversation_id);
            }
            const out = await answerFromObservation(lastObs, u);
            const save = await saveMemory(conversation_id, [...messages, { role: "assistant", content: out.text }]);
            const newId = save?.ok ? save.data?.conversation_id : conversation_id;
            return { ok: true, text: out.text, conversation_id: newId, debug: out.debug ?? debug };
        }
    }
    // ✅ AUTO: si el usuario pide Asc/Sol/Luna (Jyotish) sin bloque ```tool```, llamamos a swiss.nakshatra_positions.
    if (userWantsNakshatraPositions(u)) {
        const utc_iso = extractIsoFromText(u);
        const ll = extractLatLonFromText(u);
        const hsys = extractHsysFromText(u) ?? "W";
        const sidereal = extractSiderealFromText(u);
        if (!utc_iso || !ll) {
            const hint = "Para calcular Asc/Sol/Luna con nakshatra/pada necesito: " +
                "`utc_iso` (UTC ISO) y coordenadas `lat`/`lon`.\n" +
                "Ejemplo:\n" +
                "Dame Asc/Sol/Luna con nakshatra y pada. utc=1990-01-01T12:00:00Z lat=37.1773 lon=-3.5986";
            const save = await saveMemory(conversation_id, [...messages, { role: "assistant", content: hint }]);
            const newId = save?.ok ? save.data?.conversation_id : conversation_id;
            return { ok: true, text: hint, conversation_id: newId, debug };
        }
        const obs = await forceTool("swiss.nakshatra_positions", {
            utc_iso,
            lat: ll.lat,
            lon: ll.lon,
            hsys,
            sidereal: sidereal ?? true
        }, conversation_id);
        const out = await answerFromObservation(obs, u);
        const save = await saveMemory(conversation_id, [...messages, { role: "assistant", content: out.text }]);
        const newId = save?.ok ? save.data?.conversation_id : conversation_id;
        return { ok: true, text: out.text, conversation_id: newId, debug: out.debug ?? debug };
    }
    // ✅ AUTO: si el usuario pide cálculo (sin forzar tools) y detectamos una expresión, usamos math.eval.
    if (userWantsMath(u)) {
        const expr = extractMathExpression(u);
        // Si no hay expresión clara, dejamos que el LLM gestione la conversación.
        if (expr) {
            const obs = await forceTool("math.eval", { expression: expr }, conversation_id);
            const out = await answerFromObservation(obs, u);
            const save = await saveMemory(conversation_id, [...messages, { role: "assistant", content: out.text }]);
            const newId = save?.ok ? save.data?.conversation_id : conversation_id;
            return { ok: true, text: out.text, conversation_id: newId, debug: out.debug ?? debug };
        }
    }
    // Contexto del LLM
    let working = [buildPreludeUserMessage(systemPrompt), ...messages];
    const forced = userForcesTool(u);
    // MINI planner para tools básicas
    if (forced) {
        if (userWantsToolList(u)) {
            const obs = await forceTool("tool.list", {}, conversation_id);
            const out = await answerFromObservation(obs, u);
            const save = await saveMemory(conversation_id, [...messages, { role: "assistant", content: out.text }]);
            const newId = save?.ok ? save.data?.conversation_id : conversation_id;
            return { ok: true, text: out.text, conversation_id: newId, debug: out.debug ?? debug };
        }
        if (userWantsTime(u)) {
            const obs = await forceTool("time.now", {}, conversation_id);
            const out = await answerFromObservation(obs, u);
            const save = await saveMemory(conversation_id, [...messages, { role: "assistant", content: out.text }]);
            const newId = save?.ok ? save.data?.conversation_id : conversation_id;
            return { ok: true, text: out.text, conversation_id: newId, debug: out.debug ?? debug };
        }
    }
    // Loop normal: el modelo pide tools con ```tool``` y nosotros ejecutamos
    for (let turn = 0; turn < maxTurns; turn++) {
        const modelText = await chatOnce({
            messages: working,
            temperature: 0.2,
            max_tokens: 700
        });
        const emptyDbg = consumeLastEmptyDebug();
        if (emptyDbg)
            debug = emptyDbg;
        const toolCalls = extractToolCalls(modelText);
        if (toolCalls.length === 0) {
            const save = await saveMemory(conversation_id, [...messages, { role: "assistant", content: modelText }]);
            const newId = save?.ok ? save.data?.conversation_id : conversation_id;
            return { ok: true, text: modelText, conversation_id: newId, debug };
        }
        for (const call of toolCalls) {
            const tool = getTool(call.tool);
            if (!tool)
                continue;
            const result = await tool.run(call.args, { conversation_id });
            working.push({
                role: "user",
                content: `OBSERVATION tool=${call.tool}\n${JSON.stringify(result)}`
            });
        }
    }
    return { ok: false, text: "He alcanzado el límite de pasos del agente.", debug };
}
