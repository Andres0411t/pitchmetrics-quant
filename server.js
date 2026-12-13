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

// Servir el frontend compilado (Vite)
const distPath = path.join(__dirname, "dist");
app.use(express.static(distPath));
app.get("*", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(PORT, () => {
  console.log(`PitchMetrics Quant AI activo en puerto ${PORT} (caché proxy 20m)`);
});
