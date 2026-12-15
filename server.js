import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================================
// CACHÉ COMPARTIDO EN MEMORIA (TTL 20 min) — Protege el límite 10 req/min
// ============================================================================
const CACHE_TTL_MS = 20 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const responseCache = new Map();

function getCached(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry;
}

function setCached(key, payload) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    ...payload,
    expiresAt: Date.now() + CACHE_TTL_MS
  });
}

// Cabeceras CORS para el proxy
app.use("/proxy", (req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "X-Auth-Token, Content-Type, Accept");
  res.setHeader("Access-Control-Expose-Headers", "X-Cache");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Ruta Proxy con caché compartido para football-data.org
app.get("/proxy*", async (req, res) => {
  try {
    let targetUrl;
    const rawSubPath = req.originalUrl.replace(/^\/proxy/, "");
    let decodedSubPath = rawSubPath;
    try {
      decodedSubPath = decodeURIComponent(rawSubPath);
    } catch {
      // mantener rawSubPath si no es URI-encoded válido
    }

    if (req.query.url) {
      targetUrl = String(req.query.url);
    } else if (/^\/?https?:\/\//i.test(decodedSubPath)) {
      targetUrl = decodedSubPath.replace(/^\//, "");
    } else if (rawSubPath.startsWith("/v4/")) {
      targetUrl = `https://api.football-data.org${rawSubPath}`;
    } else {
      const normalized = rawSubPath.startsWith("/") ? rawSubPath : `/${rawSubPath}`;
      targetUrl = `https://api.football-data.org/v4${normalized}`;
    }

    const forceRefresh = req.query.nocache === "1";
    if (!forceRefresh) {
      const hit = getCached(targetUrl);
      if (hit) {
        return res
          .status(hit.status)
          .set("Content-Type", hit.contentType)
          .set("X-Cache", "HIT")
          .send(hit.body);
      }
    }

    const headers = { Accept: "application/json" };
    if (req.headers["x-auth-token"]) {
      headers["X-Auth-Token"] = req.headers["x-auth-token"];
    }

    const upstream = await fetch(targetUrl, { headers });
    const body = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "application/json";

    if (upstream.status === 200) {
      setCached(targetUrl, { status: upstream.status, contentType, body });
    }

    res
      .status(upstream.status)
      .set("Content-Type", contentType)
      .set("X-Cache", "MISS")
      .send(body);
  } catch (err) {
    res.status(502).json({ error: "Error en proxy", detail: err.message });
  }
});

// ============================================================================
// ENDPOINT GRATUITO DE CÓRNERS Y TARJETAS REALES (ESPN Public Soccer API)
// Sin API Key · Caché en memoria (2 horas por equipo, 6 horas lista de equipos)
// ============================================================================
const ESPN_LEAGUE_MAP = {
  PL: "eng.1",
  ELC: "eng.2",
  PD: "esp.1",
  BL1: "ger.1",
  BL2: "ger.2",
  SA: "ita.1",
  FL1: "fra.1",
  CL: "uefa.champions",
  PPL: "por.1",
  DED: "ned.1",
  BSA: "bra.1",
  COL: "col.1"
};

const ESPN_LEAGUE_BY_NAME = [
  { match: /premier/i, slug: "eng.1" },
  { match: /championship/i, slug: "eng.2" },
  { match: /laliga|primera divisi/i, slug: "esp.1" },
  { match: /2\.?\s*bundesliga/i, slug: "ger.2" },
  { match: /bundesliga/i, slug: "ger.1" },
  { match: /serie a/i, slug: "ita.1" },
  { match: /ligue 1/i, slug: "fra.1" },
  { match: /champions/i, slug: "uefa.champions" },
  { match: /primeira/i, slug: "por.1" },
  { match: /eredivisie/i, slug: "ned.1" },
  { match: /brasil|serie a.*br/i, slug: "bra.1" },
  { match: /betplay|colombia/i, slug: "col.1" }
];

const espnTeamsCache = new Map();
const espnTeamStatsCache = new Map();

function normEspnTeam(name) {
  return String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|sc|afc|ac|as|ss|sv|bv|rb|rc|ud|cd|ca|de|la|el|club|sporting|atletico|real|inter|hotspur|albion|wanderers|rovers)\b/g, " ")
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchEspnTeam(teams, queryName) {
  const qNorm = normEspnTeam(queryName);
  const qRaw = String(queryName || "").toLowerCase().trim();
  if (!qNorm && !qRaw) return null;

  // 1. Coincidencia exacta o inclusión directa
  for (const t of teams) {
    const candidates = [t.displayName, t.shortDisplayName, t.name, t.abbreviation].filter(Boolean);
    for (const c of candidates) {
      const cRaw = c.toLowerCase().trim();
      const cNorm = normEspnTeam(c);
      if (cRaw === qRaw || (qNorm && cNorm && (cNorm === qNorm || cNorm.includes(qNorm) || qNorm.includes(cNorm)))) {
        return t;
      }
    }
  }
  // 2. Coincidencia por tokens >= 3 letras
  const qTokens = qNorm.split(" ").filter((x) => x.length >= 3);
  for (const t of teams) {
    const cNorm = normEspnTeam(t.displayName || t.name);
    const cTokens = cNorm.split(" ").filter((x) => x.length >= 3);
    if (qTokens.some((tok) => cTokens.includes(tok))) return t;
  }
  return null;
}

async function fetchEspnLeagueTeams(slug) {
  const cached = espnTeamsCache.get(slug);
  if (cached && Date.now() < cached.expiresAt) return cached.teams;

  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams?limit=60`;
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (!r.ok) return [];
  const data = await r.json();
  const teams = (data?.sports?.[0]?.leagues?.[0]?.teams || []).map((x) => x.team).filter(Boolean);
  espnTeamsCache.set(slug, { teams, expiresAt: Date.now() + 6 * 60 * 60 * 1000 });
  return teams;
}

async function fetchEspnTeamCornersCards(slug, team) {
  const cacheKey = `${slug}:${team.id}`;
  const cached = espnTeamStatsCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const schedUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams/${team.id}/schedule`;
  const r = await fetch(schedUrl, { headers: { Accept: "application/json" } });
  if (!r.ok) return null;
  const sched = await r.json();
  const completed = (sched?.events || [])
    .filter((e) => e.competitions?.[0]?.status?.type?.completed)
    .slice(-6);

  if (completed.length === 0) return null;

  const summaries = await Promise.allSettled(
    completed.map((ev) =>
      fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${ev.id}`, {
        headers: { Accept: "application/json" }
      }).then((res) => (res.ok ? res.json() : null))
    )
  );

  let validMatches = 0;
  let cornersFor = 0;
  let cornersAgainst = 0;
  let yellows = 0;
  let reds = 0;
  let matchTotalCards = 0;

  const getStat = (statsArr, name) => {
    const found = (statsArr || []).find((s) => s.name === name);
    const val = Number(found?.displayValue ?? found?.value);
    return Number.isFinite(val) ? val : null;
  };

  for (const res of summaries) {
    if (res.status !== "fulfilled" || !res.value?.boxscore?.teams) continue;
    const teamsBox = res.value.boxscore.teams;
    if (teamsBox.length < 2) continue;

    const myBox = teamsBox.find((b) => String(b.team?.id) === String(team.id));
    const oppBox = teamsBox.find((b) => String(b.team?.id) !== String(team.id));
    if (!myBox || !oppBox) continue;

    const myCorners = getStat(myBox.statistics, "wonCorners");
    const oppCorners = getStat(oppBox.statistics, "wonCorners");
    const myY = getStat(myBox.statistics, "yellowCards") ?? 0;
    const myR = getStat(myBox.statistics, "redCards") ?? 0;
    const oppY = getStat(oppBox.statistics, "yellowCards") ?? 0;
    const oppR = getStat(oppBox.statistics, "redCards") ?? 0;

    if (myCorners == null || oppCorners == null) continue;
    validMatches += 1;
    cornersFor += myCorners;
    cornersAgainst += oppCorners;
    yellows += myY;
    reds += myR;
    matchTotalCards += myY + myR + oppY + oppR;
  }

  if (validMatches === 0) return null;

  const result = {
    id: team.id,
    name: team.displayName || team.name,
    matches: validMatches,
    cornersFor: Number((cornersFor / validMatches).toFixed(2)),
    cornersAgainst: Number((cornersAgainst / validMatches).toFixed(2)),
    cardsAvg: Number(((yellows + reds) / validMatches).toFixed(2)),
    yellowsAvg: Number((yellows / validMatches).toFixed(2)),
    redsAvg: Number((reds / validMatches).toFixed(2)),
    matchTotalCardsAvg: Number((matchTotalCards / validMatches).toFixed(2))
  };

  espnTeamStatsCache.set(cacheKey, { data: result, expiresAt: Date.now() + 2 * 60 * 60 * 1000 });
  return result;
}

app.get("/api/espn-stats", async (req, res) => {
  try {
    const comp = String(req.query.comp || "").toUpperCase();
    const league = String(req.query.league || "");
    const homeQuery = String(req.query.home || "").trim();
    const awayQuery = String(req.query.away || "").trim();

    if (!homeQuery || !awayQuery) {
      return res.status(400).json({ ok: false, reason: "Faltan parámetros home y away." });
    }

    let slug = ESPN_LEAGUE_MAP[comp] || null;
    if (!slug && league) {
      const hit = ESPN_LEAGUE_BY_NAME.find((x) => x.match.test(league));
      if (hit) slug = hit.slug;
    }

    if (!slug) {
      return res.json({ ok: false, reason: `Liga no mapeada en ESPN (${comp || league}).` });
    }

    const teams = await fetchEspnLeagueTeams(slug);
    const homeTeam = matchEspnTeam(teams, homeQuery);
    const awayTeam = matchEspnTeam(teams, awayQuery);

    if (!homeTeam || !awayTeam) {
      return res.json({
        ok: false,
        espnLeague: slug,
        reason: `No se encontró coincidencia en ESPN para ${!homeTeam ? homeQuery : awayQuery}.`
      });
    }

    const [homeStats, awayStats] = await Promise.all([
      fetchEspnTeamCornersCards(slug, homeTeam),
      fetchEspnTeamCornersCards(slug, awayTeam)
    ]);

    if (!homeStats || !awayStats) {
      return res.json({
        ok: false,
        espnLeague: slug,
        reason: "Sin boxscores recientes con córners/tarjetas en ESPN."
      });
    }

    const matchCardsTempo = Number(
      (((homeStats.matchTotalCardsAvg || 4.5) + (awayStats.matchTotalCardsAvg || 4.5)) / 2).toFixed(2)
    );

    res.json({
      ok: true,
      source: `ESPN Real (${homeStats.matches}/${awayStats.matches} PJ)`,
      espnLeague: slug,
      home: homeStats,
      away: awayStats,
      matchCardsTempo
    });
  } catch (err) {
    res.status(502).json({ ok: false, reason: err.message });
  }
});

// Servir el frontend compilado (Vite)
const distPath = path.join(__dirname, "dist");
app.use(express.static(distPath));
app.get("*", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(PORT, () => {
  console.log(`PitchMetrics Quant AI activo en puerto ${PORT} (caché proxy 20m)`);
});
