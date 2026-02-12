import path from "node:path";
import fs from "node:fs";
import swePkg from "swisseph";
const swe = swePkg?.default || swePkg;
const NAK_LEN = 13 + 1 / 3; // 13.3333333333...
const DAYS_PER_YEAR = 365.2425;
const LORD_SEQ = [
    "Ketu",
    "Venus",
    "Sun",
    "Moon",
    "Mars",
    "Rahu",
    "Jupiter",
    "Saturn",
    "Mercury"
];
const LORD_YEARS = {
    Ketu: 7,
    Venus: 20,
    Sun: 6,
    Moon: 10,
    Mars: 7,
    Rahu: 18,
    Jupiter: 16,
    Saturn: 19,
    Mercury: 17
};
const NAKSHATRA_NAMES = [
    "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha",
    "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha",
    "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"
];
const SIGN_ES = [
    "Aries", "Tauro", "Géminis", "Cáncer", "Leo", "Virgo", "Libra", "Escorpio", "Sagitario", "Capricornio", "Acuario", "Piscis"
];
// ======================================================
// Swiss Ephemeris NO es thread-safe -> cola + timeouts
// ======================================================
import { runSwissExclusive, withTimeout } from "../core/swiss_lock.js";
function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
}
function ensureEphePath() {
    const envPath = process.env.SWISSEPH_PATH?.trim();
    const ephePath = envPath
        ? path.isAbsolute(envPath)
            ? envPath
            : path.join(process.cwd(), envPath)
        : path.join(process.cwd(), "ephe");
    if (!fs.existsSync(ephePath))
        fs.mkdirSync(ephePath, { recursive: true });
    if (typeof swe.swe_set_ephe_path === "function") {
        swe.swe_set_ephe_path(ephePath);
    }
    return ephePath;
}
function assertIso(s, name) {
    const v = String(s ?? "").trim();
    if (!v)
        throw new Error(`${name} requerido`);
    const d = new Date(v);
    if (Number.isNaN(d.getTime()))
        throw new Error(`${name} inválido (ISO tipo 1990-01-01T12:00:00Z)`);
    return d;
}
function assertNumber(x, name) {
    const v = Number(x);
    if (!Number.isFinite(v))
        throw new Error(`${name} inválido`);
    return v;
}
function toJulianDayUTC(d) {
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const hour = d.getUTCHours() +
        d.getUTCMinutes() / 60 +
        d.getUTCSeconds() / 3600 +
        d.getUTCMilliseconds() / 3600000;
    const greg = typeof swe.SE_GREG_CAL === "number" ? swe.SE_GREG_CAL : 1;
    if (typeof swe.swe_julday !== "function")
        throw new Error("swisseph: swe_julday no disponible");
    return swe.swe_julday(year, month, day, hour, greg);
}
function norm360(x) {
    return ((x % 360) + 360) % 360;
}
function addDays(date, days) {
    return new Date(date.getTime() + days * 86400000);
}
function yearsToDays(y) {
    return y * DAYS_PER_YEAR;
}
function idxOfLord(l) {
    const i = LORD_SEQ.indexOf(l);
    if (i < 0)
        throw new Error(`Lord desconocido: ${l}`);
    return i;
}
function rotateFromLord(start) {
    const i = idxOfLord(start);
    return [...LORD_SEQ.slice(i), ...LORD_SEQ.slice(0, i)];
}
function sweFlagsSidereal(sidereal, includeSpeed = false) {
    const SEFLG_SWIEPH = typeof swe.SEFLG_SWIEPH === "number" ? swe.SEFLG_SWIEPH : 2;
    const SEFLG_SPEED = typeof swe.SEFLG_SPEED === "number" ? swe.SEFLG_SPEED : 256;
    const SEFLG_SIDEREAL = typeof swe.SEFLG_SIDEREAL === "number" ? swe.SEFLG_SIDEREAL : 64;
    let flags = SEFLG_SWIEPH;
    if (includeSpeed)
        flags |= SEFLG_SPEED;
    if (sidereal) {
        flags |= SEFLG_SIDEREAL;
        const SE_SIDM_LAHIRI = typeof swe.SE_SIDM_LAHIRI === "number" ? swe.SE_SIDM_LAHIRI : 1;
        if (typeof swe.swe_set_sid_mode !== "function") {
            throw new Error("swisseph: swe_set_sid_mode no disponible para sideral");
        }
        swe.swe_set_sid_mode(SE_SIDM_LAHIRI, 0, 0);
    }
    return flags;
}
export function pCalcUt(jd_ut, body, flags) {
    // Swiss Ephemeris puede colgarse: protegemos con cola + timeout
    return runSwissExclusive(() => withTimeout(new Promise((resolve, reject) => {
        if (typeof swe.swe_calc_ut !== "function")
            return reject(new Error("swisseph: swe_calc_ut no disponible"));
        let done = false;
        swe.swe_calc_ut(jd_ut, body, flags, (res) => {
            if (done)
                return;
            done = true;
            if (!res)
                return reject(new Error("swe_calc_ut devolvió vacío"));
            resolve(res);
        });
    }), 20000, `swe_calc_ut body=${body}`));
}
export function pHouses(jd_ut, lat, lon, hsys) {
    // Swiss Ephemeris puede colgarse: protegemos con cola + timeout
    return runSwissExclusive(() => withTimeout(new Promise((resolve, reject) => {
        if (typeof swe.swe_houses !== "function")
            return reject(new Error("swisseph: swe_houses no disponible"));
        let done = false;
        swe.swe_houses(jd_ut, lat, lon, hsys, (res) => {
            if (done)
                return;
            done = true;
            if (!res)
                return reject(new Error("swe_houses devolvió vacío"));
            resolve(res);
        });
    }), 20000, `swe_houses hsys=${hsys}`));
}
function extractLon(res) {
    const lon = res?.longitude ?? res?.lon ?? res?.[0];
    return Number(lon);
}
function toDmsInSign(deg0to360) {
    const x = norm360(Number(deg0to360));
    const signIndex = Math.floor(x / 30);
    const within = x - signIndex * 30;
    const deg = Math.floor(within);
    const minFloat = (within - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = Math.round((minFloat - min) * 60);
    // normaliza overflow por redondeo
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
    }
    const pad2 = (n) => String(n).padStart(2, "0");
    return {
        sign: SIGN_ES[signIndex] ?? `Signo#${signIndex}`,
        deg: d,
        min: m,
        sec: s,
        text: `${d}°${pad2(m)}'${pad2(s)}"`
    };
}
function nakshatraFromLon(lon) {
    const x = norm360(lon);
    const nakIndex0 = Math.floor(x / NAK_LEN); // 0..26
    const within = x - nakIndex0 * NAK_LEN;
    const pada = clamp(Math.floor(within / (NAK_LEN / 4)) + 1, 1, 4);
    const lord = LORD_SEQ[nakIndex0 % 9];
    const name = NAKSHATRA_NAMES[nakIndex0] ?? `Nakshatra#${nakIndex0 + 1}`;
    return {
        index: nakIndex0 + 1, // 1..27
        index0: nakIndex0, // 0..26
        name,
        pada,
        lord,
        within_deg: within,
        balance_frac: clamp(1 - within / NAK_LEN, 0, 1)
    };
}
function rashiFromLon(lon0to360) {
    const x = norm360(lon0to360);
    const idx = Math.floor(x / 30);
    const within = x - idx * 30;
    return {
        index: idx + 1,
        name: SIGN_ES[idx] ?? `Rashi#${idx + 1}`,
        within_deg: within
    };
}
async function moonLonSidereal(utc, sidereal) {
    const jd = toJulianDayUTC(utc);
    const flags = sweFlagsSidereal(sidereal, false);
    const SE_MOON = typeof swe.SE_MOON === "number" ? swe.SE_MOON : 1;
    const raw = await pCalcUt(jd, SE_MOON, flags);
    const lon = norm360(extractLon(raw));
    return { jd_ut: jd, moon_lon: lon, flags };
}
function computeMahadashas(birthUtc, sidereal) {
    return moonLonSidereal(birthUtc, sidereal).then(({ jd_ut, moon_lon }) => {
        const nk = nakshatraFromLon(moon_lon);
        const lordYears = LORD_YEARS[nk.lord];
        const fracPassed = nk.within_deg / NAK_LEN;
        const remainingYears = (1 - fracPassed) * lordYears;
        const elapsedYears = lordYears - remainingYears;
        const mdStart = addDays(birthUtc, -yearsToDays(elapsedYears));
        const mahadashas = [];
        let cursor = mdStart;
        const order = rotateFromLord(nk.lord);
        for (const L of order) {
            const yrs = LORD_YEARS[L];
            const start = cursor;
            const end = addDays(start, yearsToDays(yrs));
            mahadashas.push({
                lord: L,
                start_iso: start.toISOString(),
                end_iso: end.toISOString(),
                years: yrs
            });
            cursor = end;
        }
        return {
            jd_ut,
            moon_lon,
            nak_index0: nk.index0,
            nak_index: nk.index,
            nak_name: nk.name,
            nak_pada: nk.pada,
            nak_lord: nk.lord,
            balance_years_at_birth: remainingYears,
            mahadashas
        };
    });
}
function findCurrentPeriod(list, at) {
    const t = at.getTime();
    for (let i = 0; i < list.length; i++) {
        const s = new Date(list[i].start_iso).getTime();
        const e = new Date(list[i].end_iso).getTime();
        if (t >= s && t < e)
            return { index: i, item: list[i] };
    }
    return null;
}
function computeAntardashasForMahadasha(mdLord, mdStart, mdYears) {
    const order = rotateFromLord(mdLord);
    const out = [];
    let cursor = mdStart;
    for (const sub of order) {
        const subYears = (mdYears * LORD_YEARS[sub]) / 120;
        const start = cursor;
        const end = addDays(start, yearsToDays(subYears));
        out.push({
            lord: sub,
            start_iso: start.toISOString(),
            end_iso: end.toISOString(),
            years: subYears
        });
        cursor = end;
    }
    // Ajuste final para evitar drift
    const mdEnd = addDays(mdStart, yearsToDays(mdYears));
    if (out.length)
        out[out.length - 1] = { ...out[out.length - 1], end_iso: mdEnd.toISOString() };
    return out;
}
/* ================================
   TOOL: swiss.dasha_vimshottari
================================ */
export const swissDashaVimshottariTool = {
    name: "swiss.dasha_vimshottari",
    description: "Vimshottari Mahadashas (Sideral Lahiri si sidereal=true). Devuelve secuencia desde el Mahadasha en el que cae el nacimiento.",
    schema: {
        type: "object",
        properties: {
            utc_iso: { type: "string" },
            sidereal: { type: "boolean" },
            count: { type: "number", description: "cuántos mahadashas devolver (1..9)" }
        },
        required: ["utc_iso"],
        additionalProperties: false
    },
    async run(args) {
        try {
            ensureEphePath();
            const birth = assertIso(args?.utc_iso, "utc_iso");
            const sidereal = Boolean(args?.sidereal ?? true);
            const count = clamp(Number(args?.count ?? 9), 1, 9);
            const base = await computeMahadashas(birth, sidereal);
            const mahadashas = base.mahadashas.slice(0, count);
            const currentAtBirth = findCurrentPeriod(base.mahadashas, birth);
            return {
                ok: true,
                data: {
                    utc_iso: birth.toISOString(),
                    sidereal,
                    ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                    moon_lon: base.moon_lon,
                    nakshatra: {
                        index: base.nak_index,
                        name: base.nak_name,
                        pada: base.nak_pada,
                        lord: base.nak_lord,
                        balance_frac: nakshatraFromLon(base.moon_lon).balance_frac
                    },
                    balance_years_at_birth: base.balance_years_at_birth,
                    current_mahadasha_at_birth: currentAtBirth
                        ? { index: currentAtBirth.index, ...currentAtBirth.item }
                        : null,
                    mahadashas
                }
            };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
/* ===========================================
   TOOL: swiss.antardasha_current  (C.1)
   - Devuelve SOLO las antardashas del MD activo
   - Acepta utc_iso o birth_utc_iso (alias)
=========================================== */
export const swissAntardashaCurrentTool = {
    name: "swiss.antardasha_current",
    description: "Devuelve SOLO Antardashas del Mahadasha activo en 'at_iso' (por defecto: ahora). Sideral Lahiri por defecto.",
    schema: {
        type: "object",
        properties: {
            utc_iso: { type: "string", description: "Nacimiento (UTC ISO)" },
            birth_utc_iso: { type: "string", description: "Alias de utc_iso (Nacimiento UTC ISO)" },
            sidereal: { type: "boolean" },
            at_iso: { type: "string", description: "Momento a evaluar (UTC ISO). Si no, ahora." },
            only_current: { type: "boolean", description: "Si true: devuelve SOLO current_mahadasha + current_antardasha (sin lista completa)." }
        },
        anyOf: [{ required: ["utc_iso"] }, { required: ["birth_utc_iso"] }],
        additionalProperties: false
    },
    async run(args) {
        try {
            ensureEphePath();
            const utcIso = String(args?.utc_iso ?? args?.birth_utc_iso ?? "").trim();
            const birth = assertIso(utcIso, "utc_iso");
            const sidereal = Boolean(args?.sidereal ?? true);
            const at = args?.at_iso ? assertIso(args?.at_iso, "at_iso") : new Date();
            const onlyCurrent = Boolean(args?.only_current ?? false);
            const base = await computeMahadashas(birth, sidereal);
            let mahadashas = base.mahadashas.map((x) => ({ ...x }));
            const atMs = at.getTime();
            // Extiende ciclos hasta cubrir 'at'
            while (new Date(mahadashas[mahadashas.length - 1].end_iso).getTime() <= atMs) {
                const lastEnd = new Date(mahadashas[mahadashas.length - 1].end_iso);
                const cycleStartLord = mahadashas[0].lord;
                const order = rotateFromLord(cycleStartLord);
                let cursor = lastEnd;
                for (const L of order) {
                    const yrs = LORD_YEARS[L];
                    const start = cursor;
                    const end = addDays(start, yearsToDays(yrs));
                    mahadashas.push({ lord: L, start_iso: start.toISOString(), end_iso: end.toISOString(), years: yrs });
                    cursor = end;
                }
                // safety
                if (mahadashas.length > 9 * 40)
                    break;
            }
            const cur = findCurrentPeriod(mahadashas, at);
            if (!cur) {
                return {
                    ok: true,
                    data: {
                        utc_iso: birth.toISOString(),
                        sidereal,
                        at_iso: at.toISOString(),
                        current_mahadasha: null,
                        current_antardasha: null,
                        antardashas: []
                    }
                };
            }
            const md = cur.item;
            const mdStart = new Date(md.start_iso);
            const antardashas = computeAntardashasForMahadasha(md.lord, mdStart, md.years);
            const curAd = findCurrentPeriod(antardashas, at);
            if (onlyCurrent) {
                return {
                    ok: true,
                    data: {
                        utc_iso: birth.toISOString(),
                        sidereal,
                        ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                        at_iso: at.toISOString(),
                        current_mahadasha: { index: cur.index, ...md },
                        current_antardasha: curAd ? { index: curAd.index, ...curAd.item } : null
                    }
                };
            }
            return {
                ok: true,
                data: {
                    utc_iso: birth.toISOString(),
                    sidereal,
                    ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                    at_iso: at.toISOString(),
                    current_mahadasha: { index: cur.index, ...md },
                    current_antardasha: curAd ? { index: curAd.index, ...curAd.item } : null,
                    antardashas
                }
            };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
/* ===========================================
   TOOL: swiss.nakshatra_positions
   - Asc + Sol + Luna (sidereal Lahiri)
=========================================== */
export const swissNakshatraPositionsTool = {
    name: "swiss.nakshatra_positions",
    description: "Ascendente + Sol + Luna en sideral Lahiri. Devuelve rashi + DMS + nakshatra + pada (Jyotish).",
    schema: {
        type: "object",
        properties: {
            utc_iso: { type: "string" },
            lat: { type: "number" },
            lon: { type: "number" },
            hsys: { type: "string", description: "Sistema casas: W (whole sign), P (placidus), etc." },
            sidereal: { type: "boolean", description: "Default true (Lahiri)" }
        },
        required: ["utc_iso", "lat", "lon"],
        additionalProperties: false
    },
    async run(args) {
        try {
            ensureEphePath();
            const utc_iso = String(args?.utc_iso ?? "").trim();
            const birth = assertIso(utc_iso, "utc_iso");
            const lat = assertNumber(args?.lat, "lat");
            const lon = assertNumber(args?.lon, "lon");
            const hsys = String(args?.hsys ?? "W").trim().slice(0, 1) || "W";
            const sidereal = args?.sidereal === undefined ? true : Boolean(args?.sidereal);
            const jd_ut = toJulianDayUTC(birth);
            const flags = sweFlagsSidereal(sidereal, false);
            // Ascendente
            const houses = await pHouses(jd_ut, lat, lon, hsys);
            const ascLon = norm360(Number(houses?.ascendant));
            if (!Number.isFinite(ascLon))
                throw new Error("No pude obtener ascendant desde swe_houses");
            // Sol y Luna
            const SE_SUN = typeof swe.SE_SUN === "number" ? swe.SE_SUN : 0;
            const SE_MOON = typeof swe.SE_MOON === "number" ? swe.SE_MOON : 1;
            const sunRaw = await pCalcUt(jd_ut, SE_SUN, flags);
            const moonRaw = await pCalcUt(jd_ut, SE_MOON, flags);
            const sunLon = norm360(extractLon(sunRaw));
            const moonLon = norm360(extractLon(moonRaw));
            const pack = (lon0) => {
                const dms = toDmsInSign(lon0);
                const nk = nakshatraFromLon(lon0);
                return {
                    lon: lon0,
                    sign: dms.sign,
                    dms: dms.text,
                    rashi: rashiFromLon(lon0),
                    nakshatra: { index: nk.index, name: nk.name, pada: nk.pada, lord: nk.lord }
                };
            };
            return {
                ok: true,
                data: {
                    utc_iso: birth.toISOString(),
                    jd_ut,
                    sidereal,
                    ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                    hsys,
                    asc: pack(ascLon),
                    sun: pack(sunLon),
                    moon: pack(moonLon)
                }
            };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
/* ===========================================
   TOOL: swiss.jyotish_summary
   - Resumen alto nivel (sideral Lahiri)
   - Asc + Sol + Luna con DMS + Nakshatra/Pada/Lord
   - Opcional: salida en texto o JSON
=========================================== */
function formatJyotishLine(label, packed) {
    const sign = String(packed?.sign ?? "");
    const dms = String(packed?.dms ?? "");
    const nkName = String(packed?.nakshatra?.name ?? "");
    const nkPada = packed?.nakshatra?.pada;
    const nkLord = String(packed?.nakshatra?.lord ?? "");
    const parts = [];
    if (sign && dms)
        parts.push(`${sign} ${dms}`);
    if (nkName) {
        const p = Number.isFinite(Number(nkPada)) ? `pada ${nkPada}` : "";
        const l = nkLord ? `Lord: ${nkLord}` : "";
        const mid = [p, l].filter(Boolean).join(" — ");
        parts.push(mid ? `${nkName} (${mid})` : nkName);
    }
    const core = parts.filter(Boolean).join(" — ");
    return core ? `${label}: ${core}` : null;
}
export const swissJyotishSummaryTool = {
    name: "swiss.jyotish_summary",
    description: "Resumen Jyotish (sideral Lahiri por defecto): Asc + Sol + Luna con DMS + Nakshatra/Pada/Lord. Devuelve texto o JSON.",
    schema: {
        type: "object",
        properties: {
            utc_iso: { type: "string" },
            lat: { type: "number" },
            lon: { type: "number" },
            hsys: { type: "string", description: "Sistema casas: W (whole sign), P (placidus), etc." },
            sidereal: { type: "boolean", description: "Default true (Lahiri)" },
            format: { type: "string", description: "'text' (default) o 'json'" }
        },
        required: ["utc_iso", "lat", "lon"],
        additionalProperties: false
    },
    async run(args) {
        try {
            ensureEphePath();
            const utc_iso = String(args?.utc_iso ?? "").trim();
            const dt = assertIso(utc_iso, "utc_iso");
            const lat = assertNumber(args?.lat, "lat");
            const lon = assertNumber(args?.lon, "lon");
            const hsys = String(args?.hsys ?? "W").trim().slice(0, 1) || "W";
            const sidereal = args?.sidereal === undefined ? true : Boolean(args?.sidereal);
            const format = String(args?.format ?? "text").trim().toLowerCase();
            const jd_ut = toJulianDayUTC(dt);
            const flags = sweFlagsSidereal(sidereal, false);
            // Ascendente
            const houses = await pHouses(jd_ut, lat, lon, hsys);
            const ascLon = norm360(Number(houses?.ascendant));
            if (!Number.isFinite(ascLon))
                throw new Error("No pude obtener ascendente (swe_houses)");
            // Sol y Luna
            const SE_SUN = typeof swe.SE_SUN === "number" ? swe.SE_SUN : 0;
            const SE_MOON = typeof swe.SE_MOON === "number" ? swe.SE_MOON : 1;
            const sunRaw = await pCalcUt(jd_ut, SE_SUN, flags);
            const moonRaw = await pCalcUt(jd_ut, SE_MOON, flags);
            const sunLon = norm360(extractLon(sunRaw));
            const moonLon = norm360(extractLon(moonRaw));
            const pack = (lon0) => {
                const dms = toDmsInSign(lon0);
                const nk = nakshatraFromLon(lon0);
                return {
                    lon: lon0,
                    sign: dms.sign,
                    dms: dms.text,
                    rashi: rashiFromLon(lon0),
                    nakshatra: { index: nk.index, name: nk.name, pada: nk.pada, lord: nk.lord }
                };
            };
            const asc = pack(ascLon);
            const sun = pack(sunLon);
            const moon = pack(moonLon);
            const mode = sidereal ? "Sideral (Lahiri)" : "Tropical";
            if (format === "json") {
                return {
                    ok: true,
                    data: {
                        utc_iso: dt.toISOString(),
                        jd_ut,
                        sidereal,
                        ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                        hsys,
                        asc,
                        sun,
                        moon
                    }
                };
            }
            const lines = [
                formatJyotishLine("Asc", asc),
                formatJyotishLine("Sol", sun),
                formatJyotishLine("Luna", moon)
            ].filter(Boolean);
            return {
                ok: true,
                data: {
                    utc_iso: dt.toISOString(),
                    sidereal,
                    ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                    hsys,
                    text: `${lines.join(" | ")} — ${mode}.`,
                    asc,
                    sun,
                    moon
                }
            };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
/* ===========================================
   TOOL: swiss.navamsa_d9
   - Navamsa D9 (sideral Lahiri)
   - Asc + Sol/Luna/Ma/Me/Ju/Ve/Sa + Rahu/Ketu
============================================ */
const NAVAMSA_PART = 30 / 9; // 3°20' = 3.333333...
function isMovableSign(signIndex0) {
    // Aries, Cáncer, Libra, Capricornio
    return signIndex0 === 0 || signIndex0 === 3 || signIndex0 === 6 || signIndex0 === 9;
}
function isFixedSign(signIndex0) {
    // Tauro, Leo, Escorpio, Acuario
    return signIndex0 === 1 || signIndex0 === 4 || signIndex0 === 7 || signIndex0 === 10;
}
function navamsaFromLon(lon0to360) {
    const lon = norm360(lon0to360);
    const signIndex0 = Math.floor(lon / 30); // 0..11
    const withinSign = lon - signIndex0 * 30; // 0..30
    const partIndex0 = clamp(Math.floor(withinSign / NAVAMSA_PART), 0, 8); // 0..8
    // Inicio de Navamsa según modalidad:
    // Movible: desde el mismo signo
    // Fijo: desde el 9º (signo + 8)
    // Dual: desde el 5º (signo + 4)
    let startSign0 = signIndex0;
    if (isFixedSign(signIndex0))
        startSign0 = (signIndex0 + 8) % 12;
    else if (!isMovableSign(signIndex0))
        startSign0 = (signIndex0 + 4) % 12; // dual
    const d9Sign0 = (startSign0 + partIndex0) % 12;
    // Grado dentro del signo D9 (útil): resto del segmento * 9
    const withinPart = withinSign - partIndex0 * NAVAMSA_PART; // 0..NAVAMSA_PART
    const d9WithinSign = withinPart * 9; // 0..30
    return {
        d1_sign_index0: signIndex0,
        d1_within_sign_deg: withinSign,
        navamsa_pada_1to9: partIndex0 + 1,
        d9_sign_index0: d9Sign0,
        d9_within_sign_deg: d9WithinSign
    };
}
function toDmsInSpecificSign(signIndex0, within0to30) {
    const within = clamp(Number(within0to30), 0, 30);
    const deg = Math.floor(within);
    const minFloat = (within - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = Math.round((minFloat - min) * 60);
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
    }
    const pad2 = (n) => String(n).padStart(2, "0");
    return {
        sign: SIGN_ES[signIndex0] ?? `Signo#${signIndex0 + 1}`,
        deg: d,
        min: m,
        sec: s,
        text: `${d}°${pad2(m)}'${pad2(s)}"`
    };
}
async function getBodyLon(jd_ut, body, flags) {
    const raw = await pCalcUt(jd_ut, body, flags);
    return norm360(extractLon(raw));
}
export const swissNavamsaD9Tool = {
    name: "swiss.navamsa_d9",
    description: "Navamsa D9 (sideral Lahiri): Asc + Sol/Luna/Ma/Me/Ju/Ve/Sa + Rahu/Ketu con signo y DMS en D1 y D9.",
    schema: {
        type: "object",
        properties: {
            utc_iso: { type: "string" },
            lat: { type: "number" },
            lon: { type: "number" },
            hsys: { type: "string", description: "Sistema de casas para Asc (P, W, etc). Default W" },
            sidereal: { type: "boolean", description: "Default true (Lahiri)" },
            format: { type: "string", description: "'json' (default) o 'text'" }
        },
        required: ["utc_iso", "lat", "lon"],
        additionalProperties: false
    },
    async run(args) {
        try {
            ensureEphePath();
            const utc_iso = String(args?.utc_iso ?? "").trim();
            const dt = assertIso(utc_iso, "utc_iso");
            const lat = assertNumber(args?.lat, "lat");
            const lon = assertNumber(args?.lon, "lon");
            const hsys = String(args?.hsys ?? "W").trim().slice(0, 1) || "W";
            const sidereal = args?.sidereal === undefined ? true : Boolean(args?.sidereal);
            const jd_ut = toJulianDayUTC(dt);
            const flags = sweFlagsSidereal(sidereal, false);
            const format = String(args?.format ?? "json").trim().toLowerCase(); // 'json' | 'text'
            // Ascendente D1
            const houses = await pHouses(jd_ut, lat, lon, hsys);
            const ascLon = norm360(Number(houses?.ascendant));
            if (!Number.isFinite(ascLon))
                throw new Error("No pude obtener ascendente (swe_houses)");
            // Planetas
            const SE_SUN = typeof swe.SE_SUN === "number" ? swe.SE_SUN : 0;
            const SE_MOON = typeof swe.SE_MOON === "number" ? swe.SE_MOON : 1;
            const SE_MARS = typeof swe.SE_MARS === "number" ? swe.SE_MARS : 4;
            const SE_MERCURY = typeof swe.SE_MERCURY === "number" ? swe.SE_MERCURY : 2;
            const SE_JUPITER = typeof swe.SE_JUPITER === "number" ? swe.SE_JUPITER : 5;
            const SE_VENUS = typeof swe.SE_VENUS === "number" ? swe.SE_VENUS : 3;
            const SE_SATURN = typeof swe.SE_SATURN === "number" ? swe.SE_SATURN : 6;
            // Nodo: usamos Mean Node (más estable en algunos wrappers)
            const SE_MEAN_NODE = typeof swe.SE_MEAN_NODE === "number" ? swe.SE_MEAN_NODE : 10;
            const NODE = SE_MEAN_NODE;
            // Helper por cuerpo (timeout/cola ya incluido en pCalcUt)
            const getLonSafe = async (body) => {
                const raw = await pCalcUt(jd_ut, body, flags);
                return norm360(extractLon(raw));
            };
            const sunLon = await getLonSafe(SE_SUN);
            const moonLon = await getLonSafe(SE_MOON);
            const marsLon = await getLonSafe(SE_MARS);
            const mercLon = await getLonSafe(SE_MERCURY);
            const jupLon = await getLonSafe(SE_JUPITER);
            const venLon = await getLonSafe(SE_VENUS);
            const satLon = await getLonSafe(SE_SATURN);
            const rahuLon = await getLonSafe(NODE);
            const ketuLon = norm360(rahuLon + 180);
            const pack = (label, lon0) => {
                const d1 = toDmsInSign(lon0);
                const nav = navamsaFromLon(lon0);
                const d9 = toDmsInSpecificSign(nav.d9_sign_index0, nav.d9_within_sign_deg);
                return {
                    key: label,
                    d1: { lon: lon0, sign: d1.sign, dms: d1.text },
                    d9: { sign: d9.sign, dms: d9.text, navamsa_pada: nav.navamsa_pada_1to9 }
                };
            };
            const bodies = {
                asc: pack("Asc", ascLon),
                sun: pack("Sun", sunLon),
                moon: pack("Moon", moonLon),
                mars: pack("Mars", marsLon),
                mercury: pack("Mercury", mercLon),
                jupiter: pack("Jupiter", jupLon),
                venus: pack("Venus", venLon),
                saturn: pack("Saturn", satLon),
                rahu: pack("Rahu", rahuLon),
                ketu: pack("Ketu", ketuLon)
            };
            const baseData = {
                utc_iso: dt.toISOString(),
                jd_ut,
                sidereal,
                ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                hsys,
                bodies
            };
            if (format === "text") {
                // construir texto narrado (opcional)
                const lines = [];
                const ascLine = `Ascendente D1: ${bodies.asc.d1.sign} ${bodies.asc.d1.dms} — D9: ${bodies.asc.d9.sign} ${bodies.asc.d9.dms} (padá ${bodies.asc.d9.navamsa_pada})`;
                lines.push(ascLine);
                for (const k of ["sun", "moon", "mars", "mercury", "jupiter", "venus", "saturn", "rahu", "ketu"]) {
                    const b = bodies[k];
                    if (!b)
                        continue;
                    lines.push(`${k.charAt(0).toUpperCase() + k.slice(1)}: D1 ${b.d1.sign} ${b.d1.dms} — D9 ${b.d9.sign} ${b.d9.dms} (padá ${b.d9.navamsa_pada})`);
                }
                return { ok: true, data: { ...baseData, text: lines.join(" | ") } };
            }
            // Por defecto: SOLO JSON estructurado, sin campo text
            return { ok: true, data: baseData };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
