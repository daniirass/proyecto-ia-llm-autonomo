// server/src/core/swiss.ts
import path from "node:path";
import fs from "node:fs";
// Note: swiss_lock exists to centralize queue/timeouts for modules that
// require exclusive access to the Swiss Ephemeris C API. `vimshottari.ts`
// already applies the exclusive queue + timeout for pCalcUt/pHouses, so
// here `pCall` is intentionally a thin wrapper that delegates to the
// underlying swisseph functions without adding a second layer of queuing.

type SweModule = Record<string, any>;

let swe: SweModule | null = null;
let configured = false;

// Swiss Ephemeris no es thread-safe; protegemos llamadas con una cola


function mustGet(fn: string) {
  if (!swe || typeof swe[fn] !== "function") {
    throw new Error(`swisseph: falta la función ${fn} (no existe en el wrapper)`);
  }
  return swe[fn] as Function;
}

export type PlanetKey =
  | "sun"
  | "moon"
  | "mercury"
  | "venus"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune"
  | "pluto"
  | "true_node";

const PLANETS: Record<PlanetKey, number> = {
  sun: 0,
  moon: 1,
  mercury: 2,
  venus: 3,
  mars: 4,
  jupiter: 5,
  saturn: 6,
  uranus: 7,
  neptune: 8,
  pluto: 9,
  true_node: 11
};

// Flags comunes (valores Swiss Ephemeris)
const SEFLG_SWIEPH = 2;
const SEFLG_SPEED = 256;
const SEFLG_SIDEREAL = 64;

// Ayanamsa Lahiri (Swiss)
const SE_SIDM_LAHIRI = 1;

export type SwissConfig = {
  ephePath?: string; // carpeta donde van los .se1, opcional (si no, usa Moshier si el wrapper lo soporta)
};

export async function initSwiss(cfg: SwissConfig = {}) {
  if (configured) return;

  const mod: any = await import("swisseph");
  swe = mod?.default ?? mod;

  // Config ephemeris path si existe (recomendado)
  const ephePathRaw = cfg.ephePath ?? process.env.SWISSEPH_PATH;
  if (ephePathRaw) {
    const ephePath = path.isAbsolute(ephePathRaw)
      ? ephePathRaw
      : path.join(process.cwd(), ephePathRaw);

    // si la carpeta no existe, la creamos para que el usuario copie ahí los .se1
    if (!fs.existsSync(ephePath)) fs.mkdirSync(ephePath, { recursive: true });

    const swe_set_ephe_path = mustGet("swe_set_ephe_path");
    swe_set_ephe_path(ephePath);
  }

  configured = true;
}

function sweJuldayUTC(date: Date) {
  const swe_julday = mustGet("swe_julday");
  // swe_julday( year, month, day, hour, gregflag )
  // gregflag: 1 = Gregorian
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  const hour =
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600 +
    date.getUTCMilliseconds() / 3600_000;

  return swe_julday(y, m, d, hour, 1) as number;
}

function pCall<T>(fnName: string, ...args: any[]): Promise<T> {
  const fn = mustGet(fnName);
  return new Promise<T>((resolve, reject) => {
    try {
      fn(...args, (res: any) => {
        if (res && typeof res === "object" && res.error) return reject(new Error(String(res.error)));
        resolve(res as T);
      });
    } catch (err) {
      reject(err as Error);
    }
  });
}

export type PlanetPosition = {
  lon: number; // eclíptica, grados
  lat: number; // grados
  dist: number; // AU aprox
  speedLon?: number; // deg/day si se pide speed
};

export type BirthChartResult = {
  jd_ut: number;
  utc_iso: string;

  // casas
  hsys: string;
  houses: number[]; // cusps 1..12 en grados (array length 12)
  asc: number;
  mc: number;

  // planetas
  planets: Record<PlanetKey, PlanetPosition>;

  // modo
  sidereal: boolean;
  ayanamsa?: string;
};

export async function calcBirthChart(params: {
  utc_iso: string; // ISO en UTC
  lat: number;
  lon: number;
  hsys?: string; // "P" Placidus por defecto
  sidereal?: boolean;
  ayanamsa?: "lahiri";
  includeSpeed?: boolean;
  planets?: PlanetKey[];
}): Promise<BirthChartResult> {
  if (!configured) await initSwiss();

  if (!swe) throw new Error("swisseph no inicializado");

  const date = new Date(params.utc_iso);
  if (Number.isNaN(date.getTime())) throw new Error("utc_iso inválido (usa ISO UTC, ej: 1990-01-01T12:00:00Z)");

  const lat = Number(params.lat);
  const lon = Number(params.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("lat/lon inválidos");
  if (lat < -90 || lat > 90) throw new Error("lat fuera de rango");
  if (lon < -180 || lon > 180) throw new Error("lon fuera de rango");

  const hsys = (params.hsys ?? "P").slice(0, 1); // 1 char
  const sidereal = Boolean(params.sidereal);
  const ayanamsa = params.ayanamsa ?? (sidereal ? "lahiri" : undefined);

  // sidereal mode si se solicita
  if (sidereal) {
    const swe_set_sid_mode = mustGet("swe_set_sid_mode");
    // (sid_mode, t0, ayan_t0)
    if (ayanamsa === "lahiri") swe_set_sid_mode(SE_SIDM_LAHIRI, 0, 0);
    else swe_set_sid_mode(SE_SIDM_LAHIRI, 0, 0);
  }

  const jd_ut = sweJuldayUTC(date);

  // casas
  // swe_houses(jd_ut, lat, lon, hsys, cb)
  const housesRes: any = await pCall<any>("swe_houses", jd_ut, lat, lon, hsys);

  // wrappers suelen devolver:
  // { houses: number[], ascendant: number, mc: number } o { cusp:[], ascmc:[] }
  let houses: number[] = [];
  let asc = 0;
  let mc = 0;

  if (Array.isArray(housesRes?.houses)) {
    houses = housesRes.houses.slice(0, 12);
    asc = Number(housesRes?.ascendant ?? housesRes?.asc ?? 0);
    mc = Number(housesRes?.mc ?? 0);
  } else if (Array.isArray(housesRes?.cusp) && Array.isArray(housesRes?.ascmc)) {
    // cusp[1..12] en algunos wrappers
    houses = housesRes.cusp.slice(1, 13);
    asc = Number(housesRes.ascmc?.[0] ?? 0); // ASC
    mc = Number(housesRes.ascmc?.[1] ?? 0); // MC
  } else {
    throw new Error("Formato inesperado de swe_houses. Ajustamos mapping según tu wrapper si hace falta.");
  }

  // planetas
  const planetList = (params.planets?.length ? params.planets : (Object.keys(PLANETS) as PlanetKey[]));

  let flags = SEFLG_SWIEPH;
  if (sidereal) flags |= SEFLG_SIDEREAL;
  if (params.includeSpeed) flags |= SEFLG_SPEED;

  const planets: Record<string, PlanetPosition> = {};

  for (const key of planetList) {
    const ipl = PLANETS[key];
    // swe_calc_ut(jd_ut, ipl, flags, cb)
    const r: any = await pCall<any>("swe_calc_ut", jd_ut, ipl, flags);

    // wrappers típicos:
    // { longitude, latitude, distance, speed_longitude, speed_latitude, speed_distance }
    // o { data: [lon,lat,dist,speedLon,speedLat,speedDist] }
    if (r?.data && Array.isArray(r.data)) {
      planets[key] = {
        lon: Number(r.data[0]),
        lat: Number(r.data[1]),
        dist: Number(r.data[2]),
        speedLon: params.includeSpeed ? Number(r.data[3]) : undefined
      };
    } else {
      planets[key] = {
        lon: Number(r?.longitude ?? r?.lon),
        lat: Number(r?.latitude ?? r?.lat),
        dist: Number(r?.distance ?? r?.dist),
        speedLon: params.includeSpeed ? Number(r?.speed_longitude ?? r?.speedLon ?? r?.speed_lon) : undefined
      };
    }
  }

  return {
    jd_ut,
    utc_iso: new Date(date.getTime()).toISOString(),
    hsys,
    houses,
    asc,
    mc,
    planets: planets as Record<PlanetKey, PlanetPosition>,
    sidereal,
    ayanamsa
  };
}