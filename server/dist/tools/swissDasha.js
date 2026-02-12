import path from "node:path";
import fs from "node:fs";
// swisseph puede venir como default o named
import swePkg from "swisseph";
const swe = swePkg?.default || swePkg;
function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
}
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
    // Recomendado: server/ephe (o via env SWISSEPH_PATH)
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
function toJulianDayUTC(d) {
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1; // 1-12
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
function pCalcUt(jd_ut, body, flags) {
    return new Promise((resolve, reject) => {
        if (typeof swe.swe_calc_ut !== "function")
            return reject(new Error("swisseph: swe_calc_ut no disponible"));
        swe.swe_calc_ut(jd_ut, body, flags, (res) => {
            if (!res)
                return reject(new Error("swe_calc_ut devolvió vacío"));
            resolve(res);
        });
    });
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
function norm360(x) {
    let v = x % 360;
    if (v < 0)
        v += 360;
    return v;
}
const NAKSHATRA_NAMES = [
    "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha",
    "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha",
    "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"
];
const DASHA_ORDER = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];
const DASHA_YEARS = {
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
function addYears(date, years) {
    // Aproximación estándar (año tropical)
    const days = years * 365.2425;
    return new Date(date.getTime() + days * 86400000);
}
function subYears(date, years) {
    return addYears(date, -years);
}
function nakshatraFromLonSidereal(lonSid) {
    const L = 13 + 20 / 60; // 13°20'
    const P = L / 4; // 3°20'
    const lon = norm360(lonSid);
    const index0 = Math.floor(lon / L); // 0..26
    const index = index0 + 1; // 1..27
    const name = NAKSHATRA_NAMES[index0];
    const within = lon - index0 * L; // 0..L
    const pada = Math.floor(within / P) + 1; // 1..4
    const balanceFrac = clamp(1 - within / L, 0, 1);
    return {
        lon,
        index,
        name,
        pada,
        withinDeg: within,
        balanceFrac
    };
}
function lordForNakshatraIndex(nakshatraIndex1to27) {
    const i0 = (nakshatraIndex1to27 - 1) % 9;
    return DASHA_ORDER[i0];
}
function buildVimshottariTimeline(birthUtc, nakshatraIndex, balanceFrac, count = 9) {
    const startLord = lordForNakshatraIndex(nakshatraIndex);
    const startLen = DASHA_YEARS[startLord];
    const remainingYears = balanceFrac * startLen;
    const elapsedYears = startLen - remainingYears;
    // inicio teórico del mahadasha actual (antes del nacimiento)
    const mahaStart = subYears(birthUtc, elapsedYears);
    // final del mahadasha actual (después del nacimiento)
    const mahaEnd = addYears(birthUtc, remainingYears);
    const periods = [];
    periods.push({
        level: "mahadasha",
        lord: startLord,
        start_utc: mahaStart.toISOString(),
        end_utc: mahaEnd.toISOString(),
        years: startLen,
        note: "En nacimiento: queda la parte restante de este mahadasha."
    });
    // siguientes mahadashas completos
    let curEnd = mahaEnd;
    let idx = DASHA_ORDER.indexOf(startLord);
    for (let k = 1; k < count; k++) {
        idx = (idx + 1) % DASHA_ORDER.length;
        const lord = DASHA_ORDER[idx];
        const len = DASHA_YEARS[lord];
        const nextEnd = addYears(curEnd, len);
        periods.push({
            level: "mahadasha",
            lord,
            start_utc: curEnd.toISOString(),
            end_utc: nextEnd.toISOString(),
            years: len
        });
        curEnd = nextEnd;
    }
    return {
        current: {
            lord: startLord,
            remaining_years_at_birth: remainingYears,
            ends_utc: mahaEnd.toISOString()
        },
        periods
    };
}
/* =========================================================
   TOOL 1: swiss.moon_nakshatra (sideral Lahiri)
========================================================= */
export const swissMoonNakshatraTool = {
    name: "swiss.moon_nakshatra",
    description: "Calcula Luna sideral (Lahiri) + Nakshatra + Pada.",
    schema: {
        type: "object",
        properties: {
            utc_iso: { type: "string" },
            sidereal: { type: "boolean", description: "true = sideral Lahiri (recomendado Jyotish)" },
            includeSpeed: { type: "boolean" }
        },
        required: ["utc_iso"],
        additionalProperties: false
    },
    async run(args) {
        try {
            ensureEphePath();
            const utc_iso = String(args?.utc_iso ?? "").trim();
            const d = parseUtcIso(utc_iso);
            const jd_ut = toJulianDayUTC(d);
            const sidereal = args?.sidereal === undefined ? true : Boolean(args?.sidereal);
            const includeSpeed = Boolean(args?.includeSpeed);
            const SEFLG_SWIEPH = typeof swe.SEFLG_SWIEPH === "number" ? swe.SEFLG_SWIEPH : 2;
            const SEFLG_SPEED = typeof swe.SEFLG_SPEED === "number" ? swe.SEFLG_SPEED : 256;
            const SEFLG_SIDEREAL = typeof swe.SEFLG_SIDEREAL === "number" ? swe.SEFLG_SIDEREAL : 64;
            let flags = SEFLG_SWIEPH;
            if (includeSpeed)
                flags |= SEFLG_SPEED;
            if (sidereal) {
                flags |= SEFLG_SIDEREAL;
                const SE_SIDM_LAHIRI = typeof swe.SE_SIDM_LAHIRI === "number" ? swe.SE_SIDM_LAHIRI : 1;
                if (typeof swe.swe_set_sid_mode === "function") {
                    swe.swe_set_sid_mode(SE_SIDM_LAHIRI, 0, 0);
                }
                else {
                    throw new Error("swisseph: swe_set_sid_mode no disponible para sideral");
                }
            }
            const SE_MOON = typeof swe.SE_MOON === "number" ? swe.SE_MOON : 1;
            const moonRaw = await pCalcUt(jd_ut, SE_MOON, flags);
            const moon = extractLon(moonRaw);
            const lonSid = norm360(assertNumber(moon.lon, "moon.lon"));
            const nk = nakshatraFromLonSidereal(lonSid);
            return {
                ok: true,
                data: {
                    utc_iso,
                    jd_ut,
                    sidereal,
                    ayanamsa: sidereal ? "LAHIRI" : "TROPICAL",
                    moon_lon: lonSid,
                    nakshatra: {
                        index: nk.index,
                        name: nk.name,
                        pada: nk.pada,
                        within_deg: nk.withinDeg,
                        balance_frac: nk.balanceFrac
                    }
                }
            };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
/* =========================================================
   TOOL 2: swiss.dasha_vimshottari (Jyotish)
========================================================= */
export const swissVimshottariDashaTool = {
    name: "swiss.dasha_vimshottari",
    description: "Calcula Vimshottari Mahadasha (base: Nakshatra de la Luna sideral Lahiri).",
    schema: {
        type: "object",
        properties: {
            utc_iso: { type: "string" },
            count: { type: "number", description: "Cuántos mahadashas devolver (incluye el actual). Default 9" }
        },
        required: ["utc_iso"],
        additionalProperties: false
    },
    async run(args) {
        try {
            const utc_iso = String(args?.utc_iso ?? "").trim();
            const birth = parseUtcIso(utc_iso);
            const count = clamp(Number(args?.count ?? 9), 1, 18);
            // Reutilizamos la tool internamente (sin pasar por registry)
            const nkRes = await swissMoonNakshatraTool.run({ utc_iso, sidereal: true }, {});
            if (!nkRes.ok)
                return nkRes;
            const nk = nkRes.data?.nakshatra;
            const moonLon = nkRes.data?.moon_lon;
            if (!nk || typeof nk.index !== "number" || typeof nk.balance_frac !== "number") {
                throw new Error("Formato inesperado de nakshatra");
            }
            const timeline = buildVimshottariTimeline(birth, nk.index, nk.balance_frac, count);
            return {
                ok: true,
                data: {
                    utc_iso,
                    sidereal: true,
                    ayanamsa: "LAHIRI",
                    moon_lon: moonLon,
                    nakshatra: nk,
                    vimshottari: timeline
                }
            };
        }
        catch (e) {
            return { ok: false, error: String(e) };
        }
    }
};
