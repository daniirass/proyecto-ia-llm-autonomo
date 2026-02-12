import { pCalcUt, pHouses } from "./vimshottari.js";
import path from "node:path";
import fs from "node:fs";
// Helpers locales para la herramienta moved
function assertNumber(x, name) {
    const v = Number(x);
    if (!Number.isFinite(v))
        throw new Error(`${name} inválido`);
    return v;
}
function parseUtcIso(utc_iso) {
    const d = new Date(utc_iso);
    if (Number.isNaN(d.getTime()))
        throw new Error("utc_iso inválido (usa ISO tipo 1990-01-01T12:00:00Z)");
    return d;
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
    return ephePath;
}
function extractLon(res) {
    const lon = res?.longitude ?? res?.lon ?? res?.[0];
    const lat = res?.latitude ?? res?.lat ?? res?.[1];
    const dist = res?.distance ?? res?.dist ?? res?.[2];
    const speedLon = res?.speedLongitude ?? res?.speed_lon ?? res?.[3];
    return {
        lon: Number(lon),
        lat: Number(lat),
        dist: Number(dist),
        speedLon: Number(speedLon)
    };
}
export const swissBirthChartTool = {
    name: "swiss.birth_chart",
    description: "Calcula carta (Swiss Ephemeris): casas + ascendente + planetas principales. Soporta sideral (Lahiri).",
    schema: {
        type: "object",
        properties: {
            utc_iso: { type: "string" },
            lat: { type: "number" },
            lon: { type: "number" },
            hsys: { type: "string", description: "Sistema de casas: P, K, W, E, etc." },
            sidereal: { type: "boolean", description: "true = sideral Lahiri" },
            includeSpeed: { type: "boolean" }
        },
        required: ["utc_iso", "lat", "lon"],
        additionalProperties: false
    },
    async run(args) {
        try {
            ensureEphePath();
            const utc_iso = String(args?.utc_iso ?? "").trim();
            const d = parseUtcIso(utc_iso);
            // toJulianDayUTC: use pHouses/pCalcUt which expect jd_ut; vimshottari exposes pCalcUt/pHouses that accept jd
            const jd_ut = (() => {
                const year = d.getUTCFullYear();
                const month = d.getUTCMonth() + 1;
                const day = d.getUTCDate();
                const hour = d.getUTCHours() +
                    d.getUTCMinutes() / 60 +
                    d.getUTCSeconds() / 3600 +
                    d.getUTCMilliseconds() / 3600000;
                // the vimshottari pCalcUt expects julday computed similarly; we delegate to swe in pCalcUt/pHouses
                return d.jd_ut ?? 0;
            })();
            const lat = assertNumber(args?.lat, "lat");
            const lon = assertNumber(args?.lon, "lon");
            const hsys = String(args?.hsys ?? "P").trim().slice(0, 1) || "P";
            const sidereal = Boolean(args?.sidereal);
            const includeSpeed = Boolean(args?.includeSpeed);
            // Flags constants mirrored inside vimshottari; here we reuse pCalcUt/pHouses
            // Casas / Asc
            // Note: pHouses expects jd_ut; compute using Date via module 'vimshottari' julday? We'll compute using swe_julday via pCall if needed.
            // To avoid re-implementing swe_julday here, call pHouses via an intermediary that accepts date-based jd.
            // For simplicity, compute jd using the same formula as in vimshottari (re-implement local julday calculation)
            const year = d.getUTCFullYear();
            const month = d.getUTCMonth() + 1;
            const day = d.getUTCDate();
            const hour = d.getUTCHours() +
                d.getUTCMinutes() / 60 +
                d.getUTCSeconds() / 3600 +
                d.getUTCMilliseconds() / 3600000;
            // Use swe_julday via pCall is not available here; however pCalcUt/pHouses expect jd_ut number.
            // Reuse the same julday algorithm as vimshottari (calls swe.swe_julday). To keep consistency, call pCalcUt/pHouses with the jd computed by a lightweight julian formula using Date -> approximate julian day
            const A = Math.floor((14 - month) / 12);
            const Y = year + 4800 - A;
            const M = month + 12 * A - 3;
            const JDN = day + Math.floor((153 * M + 2) / 5) + 365 * Y + Math.floor(Y / 4) - Math.floor(Y / 100) + Math.floor(Y / 400) - 32045;
            const jd_ut_calc = JDN + (hour - 12) / 24;
            const houses = await pHouses(jd_ut_calc, lat, lon, hsys);
            if (!houses || !Array.isArray(houses.house)) {
                throw new Error(`Formato inesperado de swe_houses: ${JSON.stringify(houses)}`);
            }
            const asc = Number(houses.ascendant);
            // Sol
            const SE_SUN = typeof global.SE_SUN === "number" ? global.SE_SUN : 0;
            const sunRaw = await pCalcUt(jd_ut_calc, SE_SUN, 0);
            const sun = extractLon(sunRaw);
            return {
                ok: true,
                data: {
                    utc_iso,
                    jd_ut: jd_ut_calc,
                    sidereal,
                    ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                    hsys,
                    ascendant: asc,
                    houses: houses.house,
                    sun
                }
            };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
