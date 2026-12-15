import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  Database,
  Filter,
  Flag,
  Globe,
  Key,
  Layers,
  Loader2,
  Lock,
  Mountain,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Sliders,
  Target,
  Trash2,
  TrendingUp,
  Unlock,
  UserCheck,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
  X,
  XCircle
} from 'lucide-react';
import {
  RISK_PROFILES,
  computeTimeDecayedStats,
  extractBestLineShopping,
  buildDerivedDixonColesMarkets,
  computeRiskMetrics,
  classifyMarketByProfile,
  allocateDailyBudget,
  getMostProbableScenario
} from './quant/portfolioOptimizer';
import ParlayOptimizerTab from './components/ParlayOptimizerTab';

// ============================================================================
// CONSTANTES DE CONFIGURACIÓN, APIS DUALES (2026) Y CACHÉ
// ============================================================================
const FOOTBALL_DATA_BASE = 'https://api.football-data.org/v4';
const THE_ODDS_API_BASE = 'https://api.the-odds-api.com/v4';
const API_FOOTBALL_BASE = 'https://v3.football.api-sports.io';

const CACHE_TTL_MS = 30 * 60 * 1000;
const STORAGE_KEY_CONFIG = 'pmqai_dual_config_v1';
const STORAGE_KEY_CACHE_ENABLED = 'pmqai_cache_enabled';
const STORAGE_KEY_CACHE_PREFIX = 'pmqai_cache_v5_';
const STORAGE_KEY_TRACKER = 'pmqai_bet_tracker_v2';

const CLOUDFLARE_PROXY_SNIPPET = `export default {
  async fetch(request) {
    const url = new URL(request.url).searchParams.get("url");
    if (!url) return new Response("Falta ?url=", { status: 400 });
    const headers = new Headers();
    const token = request.headers.get("X-Auth-Token");
    if (token) headers.set("X-Auth-Token", token);
    const resp = await fetch(url, { headers });
    const out = new Response(resp.body, resp);
    out.headers.set("Access-Control-Allow-Origin", "*");
    out.headers.set("Access-Control-Allow-Headers", "X-Auth-Token, Content-Type");
    return out;
  }
};`;

const LEAGUES = [
  { id: 'all', code: 'ALL', name: 'Todas' },
  { id: 239, code: 'COL', name: 'Liga BetPlay' },
  { id: 39, code: 'PL', name: 'Premier League' },
  { id: 140, code: 'PD', name: 'LaLiga' },
  { id: 78, code: 'BL1', name: 'Bundesliga' },
  { id: 135, code: 'SA', name: 'Serie A' },
  { id: 61, code: 'FL1', name: 'Ligue 1' },
  { id: 2, code: 'CL', name: 'Champions League' }
];

const COMPETITION_TO_ODDS_SPORT = {
  PL: 'soccer_epl',
  ELC: 'soccer_efl_champ',
  PD: 'soccer_spain_la_liga',
  BL1: 'soccer_germany_bundesliga',
  BL2: 'soccer_germany_bundesliga2',
  SA: 'soccer_italy_serie_a',
  FL1: 'soccer_france_ligue_one',
  CL: 'soccer_uefa_champs_league',
  PPL: 'soccer_portugal_primeira_liga',
  DED: 'soccer_netherlands_eredivisie',
  BSA: 'soccer_brazil_campeonato'
};

// ============================================================================
// PERFILES EMPÍRICOS DE CALIBRACIÓN POR LIGA
// ============================================================================
const LEAGUE_PROFILES = {
  'Liga BetPlay': {
    id: 239,
    code: 'COL',
    homeAdvantage: 1.16,
    rho: -0.14,
    leagueAvgGoals: 2.28,
    leagueAvgCorners: 9.2,
    leagueAvgCards: 5.6,
    r_corners: 11.0,
    r_cards: 7.5,
    altitudeSensitivity: 1.0
  },
  'Premier League': {
    id: 39,
    code: 'PL',
    homeAdvantage: 1.09,
    rho: -0.09,
    leagueAvgGoals: 2.94,
    leagueAvgCorners: 10.6,
    leagueAvgCards: 4.1,
    r_corners: 14.0,
    r_cards: 9.5,
    altitudeSensitivity: 0.1
  },
  'LaLiga': {
    id: 140,
    code: 'PD',
    homeAdvantage: 1.12,
    rho: -0.12,
    leagueAvgGoals: 2.58,
    leagueAvgCorners: 9.5,
    leagueAvgCards: 5.1,
    r_corners: 12.5,
    r_cards: 8.0,
    altitudeSensitivity: 0.2
  },
  'Bundesliga': {
    id: 78,
    code: 'BL1',
    homeAdvantage: 1.11,
    rho: -0.08,
    leagueAvgGoals: 3.12,
    leagueAvgCorners: 10.1,
    leagueAvgCards: 4.2,
    r_corners: 13.5,
    r_cards: 9.0,
    altitudeSensitivity: 0.1
  },
  'Serie A': {
    id: 135,
    code: 'SA',
    homeAdvantage: 1.10,
    rho: -0.11,
    leagueAvgGoals: 2.64,
    leagueAvgCorners: 9.7,
    leagueAvgCards: 4.6,
    r_corners: 13.0,
    r_cards: 8.5,
    altitudeSensitivity: 0.15
  },
  'Ligue 1': {
    id: 61,
    code: 'FL1',
    homeAdvantage: 1.10,
    rho: -0.10,
    leagueAvgGoals: 2.74,
    leagueAvgCorners: 9.6,
    leagueAvgCards: 4.0,
    r_corners: 13.0,
    r_cards: 8.8,
    altitudeSensitivity: 0.1
  },
  'Champions League': {
    id: 2,
    code: 'CL',
    homeAdvantage: 1.13,
    rho: -0.10,
    leagueAvgGoals: 2.98,
    leagueAvgCorners: 9.9,
    leagueAvgCards: 4.3,
    r_corners: 13.0,
    r_cards: 8.8,
    altitudeSensitivity: 0.25
  },
  'Personalizado': {
    id: 0,
    code: 'CUSTOM',
    homeAdvantage: 1.10,
    rho: -0.11,
    leagueAvgGoals: 2.65,
    leagueAvgCorners: 9.6,
    leagueAvgCards: 4.7,
    r_corners: 12.0,
    r_cards: 8.5,
    altitudeSensitivity: 0.5
  }
};

function resolveProfileName(leagueName, leagueId, competitionCode) {
  if (LEAGUE_PROFILES[leagueName]) return leagueName;
  if (competitionCode) {
    const byCode = Object.entries(LEAGUE_PROFILES).find(([, p]) => p.code === competitionCode);
    if (byCode) return byCode[0];
  }
  const byId = Object.entries(LEAGUE_PROFILES).find(([, p]) => p.id === Number(leagueId));
  if (byId) return byId[0];
  const lower = String(leagueName || '').toLowerCase();
  if (lower.includes('betplay') || lower.includes('colombia')) return 'Liga BetPlay';
  if (lower.includes('premier')) return 'Premier League';
  if (lower.includes('laliga') || lower.includes('primera')) return 'LaLiga';
  if (lower.includes('serie a')) return 'Serie A';
  if (lower.includes('bundesliga')) return 'Bundesliga';
  if (lower.includes('ligue 1')) return 'Ligue 1';
  if (lower.includes('champions')) return 'Champions League';
  return 'Personalizado';
}

// ============================================================================
// UTILIDADES DE FECHA, CACHÉ Y NORMALIZACIÓN DE NOMBRES
// ============================================================================
function getFormattedDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDaysToIsoDate(isoDate, days = 1) {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getCache(key) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.timestamp > CACHE_TTL_MS) {
      localStorage.removeItem(STORAGE_KEY_CACHE_PREFIX + key);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function setCache(key, data) {
  try {
    localStorage.setItem(
      STORAGE_KEY_CACHE_PREFIX + key,
      JSON.stringify({ timestamp: Date.now(), data })
    );
  } catch {
    // Ignorar error de cuota
  }
}

function clearAllCache() {
  try {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_KEY_CACHE_PREFIX)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
    return toRemove.length;
  } catch {
    return 0;
  }
}

function normalizeTeamName(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|sc|afc|ac|as|ss|sv|bv|rb|rc|ud|cd|ca|de|la|el|club|united|city|sporting|atletico)\b/g, ' ')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fuzzyTeamMatch(nameA, nameB) {
  const a = normalizeTeamName(nameA);
  const b = normalizeTeamName(nameB);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const tokensA = a.split(' ').filter((t) => t.length >= 3);
  const tokensB = b.split(' ').filter((t) => t.length >= 3);
  return tokensA.some((t) => tokensB.includes(t));
}

function loadSavedConfig() {
  const defaults = {
    apiMode: 'dual', // 'dual' | 'apifootball'
    footballDataToken: '',
    corsProxyUrl: '',
    oddsProvider: 'theodds', // 'theodds' | 'propline'
    proplineBaseUrl: 'https://api.propline.io/v4',
    oddsApiKey: '',
    preferredBookmaker: 'pinnacle', // 'pinnacle' | 'bet365' | 'bwin' | 'average'
    apiFootballKey: ''
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

// ============================================================================
// MOTOR MATEMÁTICO: POISSON, DIXON-COLES, BINOMIAL NEGATIVA, DE-VIG, KELLY
// ============================================================================
function lgamma(z) {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  }
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (z + i);
  }
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function poissonProb(lambda, k) {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return Math.exp(k * Math.log(lambda) - lambda - lgamma(k + 1));
}

function poissonOverProb(line, lambda) {
  let under = 0;
  const maxK = Math.floor(line);
  for (let k = 0; k <= maxK; k++) under += poissonProb(lambda, k);
  return Math.min(96, Math.max(4, (1 - under) * 100));
}

function negBinomPMF(k, mu, r) {
  if (mu <= 0) return k === 0 ? 1 : 0;
  const safeR = Math.max(0.5, r);
  const p = safeR / (safeR + mu);
  const logCoeff = lgamma(k + safeR) - lgamma(k + 1) - lgamma(safeR);
  const logProb = logCoeff + safeR * Math.log(p) + k * Math.log(1 - p);
  return Math.exp(logProb);
}

function negBinomOverProb(line, mu, r) {
  let under = 0;
  const maxK = Math.floor(line);
  for (let k = 0; k <= maxK; k++) under += negBinomPMF(k, mu, r);
  return Math.min(96, Math.max(4, (1 - under) * 100));
}

function dixonColesTau(h, a, lambdaH, lambdaA, rho) {
  if (h === 0 && a === 0) return 1 - lambdaH * lambdaA * rho;
  if (h === 0 && a === 1) return 1 + lambdaH * rho;
  if (h === 1 && a === 0) return 1 + lambdaA * rho;
  if (h === 1 && a === 1) return 1 - rho;
  return 1;
}

function buildDixonColesMatrix(lambdaH, lambdaA, rho = -0.11) {
  const matrix = [];
  let sum = 0;
  for (let h = 0; h <= 6; h++) {
    const row = [];
    for (let a = 0; a <= 6; a++) {
      const tau = rho !== 0 ? dixonColesTau(h, a, lambdaH, lambdaA, rho) : 1;
      const p = Math.max(0, poissonProb(lambdaH, h) * poissonProb(lambdaA, a) * tau);
      sum += p;
      row.push({ h, a, raw: p, probPct: 0 });
    }
    matrix.push(row);
  }
  for (let h = 0; h <= 6; h++) {
    for (let a = 0; a <= 6; a++) {
      matrix[h][a].probPct = (matrix[h][a].raw / (sum || 1)) * 100;
    }
  }
  return matrix;
}

function devigOdds(oddsArray) {
  const implied = oddsArray.map((o) => 1 / Math.max(1.01, Number(o) || 1.01));
  const sumImplied = implied.reduce((a, b) => a + b, 0);
  const vigPct = (sumImplied - 1) * 100;
  const fairProbs = implied.map((p) => (p / sumImplied) * 100);
  return {
    vigPct: Number(vigPct.toFixed(2)),
    impliedPcts: implied.map((p) => Number((p * 100).toFixed(1))),
    fairPcts: fairProbs.map((p) => Number(p.toFixed(1)))
  };
}

function computeEVAndKelly(modelProbPct, decimalOdd, kellyFraction = 0.25, maxStakeCapPct = 4.0) {
  const p = Math.max(0.001, Math.min(0.999, modelProbPct / 100));
  const odd = Math.max(1.01, Number(decimalOdd) || 1.01);
  const impliedPct = (1 / odd) * 100;
  const evPct = (p * odd - 1) * 100;
  const edgePct = modelProbPct - impliedPct;

  let stakePct = 0;
  if (evPct > 0 && odd > 1) {
    const fullKelly = (p * odd - 1) / (odd - 1);
    stakePct = Math.min(maxStakeCapPct, Math.max(0, fullKelly * kellyFraction * 100));
  }

  return {
    impliedPct: Number(impliedPct.toFixed(1)),
    evPct: Number(evPct.toFixed(2)),
    edgePct: Number(edgePct.toFixed(1)),
    stakePct: Number(stakePct.toFixed(2))
  };
}

function clampProb(p) {
  return Math.max(0.01, Math.min(0.99, p));
}

function logit(p) {
  const c = clampProb(p);
  return Math.log(c / (1 - c));
}

function sigmoid(x) {
  const clamped = Math.max(-20, Math.min(20, x));
  return 1 / (1 + Math.exp(-clamped));
}

// ============================================================================
// CAPA HÍBRIDA DE MACHINE LEARNING EN EL NAVEGADOR (200 PARTIDOS + ONLINE LEARNING)
// ============================================================================
const ML_FEATURE_NAMES = [
  'Logit Modelo Base (Dixon-Coles)',
  'Logit Mercado Limpio (De-Vig)',
  'Diferencial Elo Normalizado',
  'Choque Fisiológico de Altura',
  'Delta Rotación XI Titular',
  'Momentum Reciente (Últ. 5)',
  'Índice Rigor Arbitral'
];

function generateHistoricalDataset200() {
  const leagues = ['Liga BetPlay', 'Premier League', 'LaLiga', 'Bundesliga', 'Serie A'];
  const rows = [];
  let seed = 88421;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 200; i++) {
    const league = leagues[i % leagues.length];
    const profile = LEAGUE_PROFILES[league];
    const eloDiff = (rand() - 0.42) * 340;
    const eloDiffNorm = eloDiff / 200;
    const altitudeDelta = league === 'Liga BetPlay' && i % 3 === 0 ? 0.85 : rand() * 0.1;
    const lineupRotationDelta = (rand() - 0.5) * 0.6;
    const formDelta = (rand() - 0.48) * 0.8;
    const refStrictnessNorm = (rand() - 0.5) * 0.6;

    const lamH = Math.max(0.45, (profile.leagueAvgGoals / 2) * profile.homeAdvantage * Math.pow(10, eloDiff / 1400));
    const lamA = Math.max(0.35, (profile.leagueAvgGoals / 2) / Math.pow(10, eloDiff / 1400));
    const mat = buildDixonColesMatrix(lamH, lamA, profile.rho);
    let pBase = 0;
    for (let h = 0; h <= 6; h++) {
      for (let a = 0; a <= 6; a++) {
        if (h > a) pBase += mat[h][a].probPct / 100;
      }
    }
    pBase = clampProb(pBase);

    const marketNoise = (rand() - 0.5) * 0.08;
    const pMarketFair = clampProb(pBase + marketNoise + lineupRotationDelta * 0.04);
    const bookOdd = Number(Math.max(1.15, 1 / (pMarketFair * 1.055)).toFixed(2));

    const trueLogit =
      0.62 * logit(pBase) +
      0.34 * logit(pMarketFair) +
      0.16 * eloDiffNorm +
      0.24 * altitudeDelta +
      0.22 * lineupRotationDelta +
      0.12 * formDelta -
      0.04 * refStrictnessNorm;

    const pTrue = sigmoid(trueLogit);
    const y = rand() < pTrue ? 1 : 0;

    rows.push({
      id: i + 1,
      league,
      pBase,
      pMarketFair,
      bookOdd,
      y,
      features: [
        logit(pBase),
        logit(pMarketFair),
        eloDiffNorm,
        altitudeDelta,
        lineupRotationDelta,
        formDelta,
        refStrictnessNorm
      ]
    });
  }
  return rows;
}

const HISTORICAL_DATASET_200 = generateHistoricalDataset200();

function trainMLCalibrator(baseDataset, userSettledBets = [], l2Lambda = 0.05, epochs = 140) {
  const userSamples = userSettledBets
    .filter((b) => b.status === 'won' || b.status === 'lost')
    .map((b) => {
      const pBase = clampProb((b.modelProb || 50) / 100);
      const pMkt = clampProb(1 / Math.max(1.05, b.closingOdd || b.odd || 2.0));
      return {
        league: b.league || 'Personalizado',
        pBase,
        pMarketFair: pMkt,
        bookOdd: b.odd || 2.0,
        y: b.status === 'won' ? 1 : 0,
        features: b.features || [logit(pBase), logit(pMkt), 0, 0, 0, 0, 0]
      };
    });

  const data = [...baseDataset, ...userSamples];
  const n = data.length || 1;
  const numFeatures = 7;

  const weights = [0.7, 0.25, 0.05, 0.05, 0.05, 0.05, 0.0];
  let bias = 0.0;
  const lr = 0.08;

  for (let ep = 0; ep < epochs; ep++) {
    const gradW = new Array(numFeatures).fill(0);
    let gradB = 0;

    for (let i = 0; i < n; i++) {
      const row = data[i];
      let z = bias;
      for (let j = 0; j < numFeatures; j++) z += weights[j] * row.features[j];
      const pred = sigmoid(z);
      const err = pred - row.y;
      gradB += err;
      for (let j = 0; j < numFeatures; j++) {
        gradW[j] += err * row.features[j];
      }
    }

    bias -= (lr * gradB) / n;
    for (let j = 0; j < numFeatures; j++) {
      weights[j] -= lr * (gradW[j] / n + l2Lambda * weights[j]);
    }
  }

  const evalMetric = (getProb) => {
    let brier = 0;
    let logLoss = 0;
    let correct = 0;
    let betsCount = 0;
    let profit = 0;
    const equity = [100];
    const bins = [
      { label: '0-20%', min: 0, max: 0.2, predSum: 0, obsSum: 0, n: 0 },
      { label: '20-40%', min: 0.2, max: 0.4, predSum: 0, obsSum: 0, n: 0 },
      { label: '40-60%', min: 0.4, max: 0.6, predSum: 0, obsSum: 0, n: 0 },
      { label: '60-80%', min: 0.6, max: 0.8, predSum: 0, obsSum: 0, n: 0 },
      { label: '80-100%', min: 0.8, max: 1.01, predSum: 0, obsSum: 0, n: 0 }
    ];

    data.forEach((row) => {
      const p = clampProb(getProb(row));
      brier += Math.pow(p - row.y, 2);
      logLoss += -(row.y * Math.log(p) + (1 - row.y) * Math.log(1 - p));
      if ((p >= 0.5 && row.y === 1) || (p < 0.5 && row.y === 0)) correct += 1;

      const bin = bins.find((b) => p >= b.min && p < b.max);
      if (bin) {
        bin.predSum += p;
        bin.obsSum += row.y;
        bin.n += 1;
      }

      if (p * row.bookOdd - 1 >= 0.03) {
        betsCount += 1;
        profit += row.y === 1 ? row.bookOdd - 1 : -1;
        equity.push(Number((100 + profit).toFixed(2)));
      }
    });

    return {
      brier: (brier / n).toFixed(4),
      logLoss: (logLoss / n).toFixed(4),
      accuracy: ((correct / n) * 100).toFixed(1),
      betsCount,
      yieldPct: betsCount ? ((profit / betsCount) * 100).toFixed(2) : '0.00',
      profitUnits: profit.toFixed(1),
      equity,
      bins: bins.map((b) => ({
        label: b.label,
        pred: b.n ? Number(((b.predSum / b.n) * 100).toFixed(1)) : 0,
        obs: b.n ? Number(((b.obsSum / b.n) * 100).toFixed(1)) : 0,
        n: b.n
      }))
    };
  };

  const predictML = (features) => {
    let z = bias;
    for (let j = 0; j < numFeatures; j++) z += weights[j] * (features[j] || 0);
    return clampProb(sigmoid(z));
  };

  return {
    weights,
    bias,
    totalSamples: n,
    userSamplesCount: userSamples.length,
    predictML,
    metrics: {
      base: evalMetric((r) => r.pBase),
      ml: evalMetric((r) => predictML(r.features)),
      market: evalMetric((r) => r.pMarketFair)
    }
  };
}

// ============================================================================
// 4 PARTIDOS DEMO REALISTAS
// ============================================================================
const DEMO_MATCHES = [
  {
    id: 'demo-mil-jun',
    isDemo: true,
    dataProvenance: {
      statsStatus: 'demo',
      statsLabel: 'Demo',
      oddsStatus: 'demo',
      oddsLabel: 'Demo',
      statsError: '',
      unlockOverride: false
    },
    leagueId: 239,
    competitionCode: 'COL',
    leagueName: 'Liga BetPlay',
    season: 2026,
    date: getFormattedDate(0),
    kickoff: '20:10',
    status: 'NS',
    homeTeam: { id: 1125, name: 'Millonarios', logo: '' },
    awayTeam: { id: 1132, name: 'Junior', logo: '' },
    quant: {
      recencyWeight: 45,
      homeElo: 1590,
      awayElo: 1540,
      homeSoS: 1.04,
      awaySoS: 1.01,
      stadiumAltitude: 2640,
      awayHomeAltitude: 18,
      homeRestDays: 5,
      awayRestDays: 3,
      homeMidweekCup: false,
      awayMidweekCup: true
    },
    step1: {
      homePJ: 9, homePG: 6, homePE: 2, homePP: 1, homeGF: 1.78, homeGA: 0.67,
      homeRecentGF: 2.00, homeRecentGA: 0.60,
      awayPJ: 9, awayPG: 2, awayPE: 3, awayPP: 4, awayGF: 0.89, awayGA: 1.33,
      awayRecentGF: 0.80, awayRecentGA: 1.40
    },
    step2: {
      homeXGF: 1.72, homeXGA: 0.78, homeGKPrevented: 1.4,
      awayXGF: 0.96, awayXGA: 1.38, awayGKPrevented: -0.8
    },
    step3: {
      absences: [
        { id: 'mj-1', team: 'away', player: 'Carlos Bacca', position: 'Delantero', reason: 'Dosificación altura', impactAtk: 14, impactDef: 0 },
        { id: 'mj-2', team: 'away', player: 'Didier Moreno', position: 'Mediocentro', reason: 'Acumulación amarillas', impactAtk: 4, impactDef: 10 }
      ],
      lineups: {
        confirmed: true,
        homeFormation: '4-2-3-1',
        awayFormation: '4-5-1',
        homeStarterStrength: 96,
        awayStarterStrength: 82,
        homeRotated: 1,
        awayRotated: 3,
        homeKeyGK: true,
        homeKeyCB: true,
        homeKeyPlaymaker: true,
        awayKeyGK: true,
        awayKeyCB: true,
        awayKeyPlaymaker: false
      }
    },
    step4: {
      homeCornersFor: 6.4, homeCornersAgainst: 3.3,
      awayCornersFor: 3.8, awayCornersAgainst: 5.7,
      matchPace: 1.02
    },
    step5: {
      refereeName: 'Wilmar Roldán',
      refereeYellowsAvg: 5.4,
      refereeRedsAvg: 0.32,
      homeCardsAvg: 2.3,
      awayCardsAvg: 2.9,
      rivalryMultiplier: 1.15
    },
    step6: {
      filters: [
        { id: 'f-rot', label: 'Rotación por Libertadores / Copa', desc: 'Visitante jugó entre semana y reserva titulares.', active: true, affects: ['awayWin', 'bttsYes'], multHome: 1.03, multAway: 0.90 },
        { id: 'f-lowblock', label: 'Bloque bajo visitante en altura', desc: 'Junior repliega en 4-5-1 para dosificar oxígeno en El Campín.', active: false, affects: ['over25', 'bttsYes'], multHome: 0.88, multAway: 0.84 },
        { id: 'f-rain', label: 'Lluvia / campo pesado', desc: 'Césped lento reduce precisión en último tercio.', active: false, affects: ['over25', 'over95Corners'], multHome: 0.91, multAway: 0.91 }
      ]
    },
    odds: {
      homeWin: 1.72, draw: 3.55, awayWin: 5.20,
      over25: 2.10, under25: 1.74,
      bttsYes: 2.15, bttsNo: 1.68,
      over95Corners: 1.90, under95Corners: 1.88,
      over45Cards: 1.62, under45Cards: 2.20
    }
  },
  {
    id: 'demo-rma-fcb',
    isDemo: true,
    dataProvenance: {
      statsStatus: 'demo',
      statsLabel: 'Demo',
      oddsStatus: 'demo',
      oddsLabel: 'Demo',
      statsError: '',
      unlockOverride: false
    },
    leagueId: 140,
    competitionCode: 'PD',
    leagueName: 'LaLiga',
    season: 2026,
    date: getFormattedDate(0),
    kickoff: '15:00',
    status: 'NS',
    homeTeam: { id: 541, name: 'Real Madrid', logo: '' },
    awayTeam: { id: 529, name: 'FC Barcelona', logo: '' },
    quant: {
      recencyWeight: 50,
      homeElo: 1975,
      awayElo: 1940,
      homeSoS: 1.08,
      awaySoS: 1.07,
      stadiumAltitude: 667,
      awayHomeAltitude: 12,
      homeRestDays: 5,
      awayRestDays: 4,
      homeMidweekCup: true,
      awayMidweekCup: true
    },
    step1: {
      homePJ: 10, homePG: 8, homePE: 2, homePP: 0, homeGF: 2.30, homeGA: 0.80,
      homeRecentGF: 2.20, homeRecentGA: 0.90,
      awayPJ: 10, awayPG: 7, awayPE: 2, awayPP: 1, awayGF: 2.10, awayGA: 1.10,
      awayRecentGF: 2.00, awayRecentGA: 1.00
    },
    step2: {
      homeXGF: 2.15, homeXGA: 0.92, homeGKPrevented: 1.6,
      awayXGF: 1.98, awayXGA: 1.08, awayGKPrevented: 0.9
    },
    step3: {
      absences: [
        { id: 'rb-1', team: 'home', player: 'Lateral Derecho Titular', position: 'Defensa', reason: 'Lesión muscular', impactAtk: 4, impactDef: 8 }
      ],
      lineups: {
        confirmed: true,
        homeFormation: '4-3-3',
        awayFormation: '4-2-3-1',
        homeStarterStrength: 95,
        awayStarterStrength: 93,
        homeRotated: 1,
        awayRotated: 1,
        homeKeyGK: true,
        homeKeyCB: true,
        homeKeyPlaymaker: true,
        awayKeyGK: true,
        awayKeyCB: true,
        awayKeyPlaymaker: true
      }
    },
    step4: {
      homeCornersFor: 6.6, homeCornersAgainst: 3.9,
      awayCornersFor: 6.2, awayCornersAgainst: 4.1,
      matchPace: 1.08
    },
    step5: {
      refereeName: 'Sánchez Martínez',
      refereeYellowsAvg: 5.3,
      refereeRedsAvg: 0.28,
      homeCardsAvg: 2.2,
      awayCardsAvg: 2.5,
      rivalryMultiplier: 1.25
    },
    step6: {
      filters: [
        { id: 'f-clasico', label: 'Clásico de alta intensidad', desc: 'Transiciones rápidas y presión alta generan ocasiones y tarjetas.', active: false, affects: ['under25'], multHome: 1.05, multAway: 1.05 },
        { id: 'f-rot', label: 'Desgaste Champions League', desc: 'Ambos jugaron entre semana.', active: false, affects: ['over25'], multHome: 0.94, multAway: 0.94 }
      ]
    },
    odds: {
      homeWin: 2.05, draw: 3.70, awayWin: 3.40,
      over25: 1.58, under25: 2.38,
      bttsYes: 1.52, bttsNo: 2.45,
      over95Corners: 1.82, under95Corners: 1.96,
      over45Cards: 1.55, under45Cards: 2.35
    }
  },
  {
    id: 'demo-ars-liv',
    isDemo: true,
    dataProvenance: {
      statsStatus: 'demo',
      statsLabel: 'Demo',
      oddsStatus: 'demo',
      oddsLabel: 'Demo',
      statsError: '',
      unlockOverride: false
    },
    leagueId: 39,
    competitionCode: 'PL',
    leagueName: 'Premier League',
    season: 2026,
    date: getFormattedDate(0),
    kickoff: '11:30',
    status: 'NS',
    homeTeam: { id: 42, name: 'Arsenal', logo: '' },
    awayTeam: { id: 40, name: 'Liverpool', logo: '' },
    quant: {
      recencyWeight: 45,
      homeElo: 1965,
      awayElo: 1955,
      homeSoS: 1.09,
      awaySoS: 1.08,
      stadiumAltitude: 35,
      awayHomeAltitude: 40,
      homeRestDays: 6,
      awayRestDays: 6,
      homeMidweekCup: false,
      awayMidweekCup: false
    },
    step1: {
      homePJ: 10, homePG: 7, homePE: 2, homePP: 1, homeGF: 1.90, homeGA: 0.70,
      homeRecentGF: 1.80, homeRecentGA: 0.60,
      awayPJ: 10, awayPG: 7, awayPE: 2, awayPP: 1, awayGF: 2.05, awayGA: 0.95,
      awayRecentGF: 2.00, awayRecentGA: 0.85
    },
    step2: {
      homeXGF: 1.82, homeXGA: 0.76, homeGKPrevented: 1.3,
      awayXGF: 1.92, awayXGA: 0.88, awayGKPrevented: 0.9
    },
    step3: {
      absences: [],
      lineups: {
        confirmed: true,
        homeFormation: '4-3-3',
        awayFormation: '4-2-3-1',
        homeStarterStrength: 98,
        awayStarterStrength: 96,
        homeRotated: 0,
        awayRotated: 0,
        homeKeyGK: true,
        homeKeyCB: true,
        homeKeyPlaymaker: true,
        awayKeyGK: true,
        awayKeyCB: true,
        awayKeyPlaymaker: true
      }
    },
    step4: {
      homeCornersFor: 7.4, homeCornersAgainst: 3.2,
      awayCornersFor: 6.6, awayCornersAgainst: 3.5,
      matchPace: 1.04
    },
    step5: {
      refereeName: 'Michael Oliver',
      refereeYellowsAvg: 4.3,
      refereeRedsAvg: 0.16,
      homeCardsAvg: 1.8,
      awayCardsAvg: 1.9,
      rivalryMultiplier: 1.15
    },
    step6: {
      filters: [
        { id: 'f-chess', label: 'Ajedrez táctico (bajo riesgo)', desc: 'Duelos recientes priorizan control posicional sin conceder espacios.', active: true, affects: ['over25'], multHome: 0.88, multAway: 0.88 }
      ]
    },
    odds: {
      homeWin: 2.35, draw: 3.35, awayWin: 3.05,
      over25: 1.92, under25: 1.90,
      bttsYes: 1.74, bttsNo: 2.06,
      over95Corners: 1.70, under95Corners: 2.10,
      over45Cards: 1.98, under45Cards: 1.80
    }
  },
  {
    id: 'demo-elc-sev',
    isDemo: true,
    dataProvenance: {
      statsStatus: 'demo',
      statsLabel: 'Demo',
      oddsStatus: 'demo',
      oddsLabel: 'Demo',
      statsError: '',
      unlockOverride: false
    },
    leagueId: 140,
    competitionCode: 'PD',
    leagueName: 'LaLiga',
    season: 2026,
    date: getFormattedDate(0),
    kickoff: '14:00',
    status: 'NS',
    homeTeam: { id: 797, name: 'Elche', logo: '' },
    awayTeam: { id: 536, name: 'Sevilla', logo: '' },
    quant: {
      recencyWeight: 45,
      homeElo: 1460,
      awayElo: 1625,
      homeSoS: 0.98,
      awaySoS: 1.03,
      stadiumAltitude: 86,
      awayHomeAltitude: 11,
      homeRestDays: 6,
      awayRestDays: 6,
      homeMidweekCup: false,
      awayMidweekCup: false
    },
    step1: {
      homePJ: 7, homePG: 0, homePE: 1, homePP: 6, homeGF: 0.57, homeGA: 1.86,
      homeRecentGF: 0.60, homeRecentGA: 1.80,
      awayPJ: 7, awayPG: 3, awayPE: 2, awayPP: 2, awayGF: 1.43, awayGA: 1.14,
      awayRecentGF: 1.40, awayRecentGA: 1.00
    },
    step2: {
      homeXGF: 0.89, homeXGA: 1.79, homeGKPrevented: -1.9,
      awayXGF: 1.38, awayXGA: 1.12, awayGKPrevented: 0.6
    },
    step3: {
      absences: [
        { id: 'es-1', team: 'home', player: 'Facundo Buonanotte', position: 'Mediapunta', reason: 'Suspendido (2do en xG/90)', impactAtk: 18, impactDef: 0 }
      ],
      lineups: {
        confirmed: true,
        homeFormation: '4-4-2',
        awayFormation: '4-2-3-1',
        homeStarterStrength: 86,
        awayStarterStrength: 94,
        homeRotated: 2,
        awayRotated: 1,
        homeKeyGK: true,
        homeKeyCB: true,
        homeKeyPlaymaker: false,
        awayKeyGK: true,
        awayKeyCB: true,
        awayKeyPlaymaker: true
      }
    },
    step4: {
      homeCornersFor: 5.4, homeCornersAgainst: 3.1,
      awayCornersFor: 2.6, awayCornersAgainst: 4.2,
      matchPace: 0.92
    },
    step5: {
      refereeName: 'Árbitro LaLiga (Estricto)',
      refereeYellowsAvg: 5.17,
      refereeRedsAvg: 0.28,
      homeCardsAvg: 3.0,
      awayCardsAvg: 3.4,
      rivalryMultiplier: 1.05
    },
    step6: {
      filters: [
        { id: 'f-h2h-elc', label: 'Elche vs rivales media tabla (0-0, 0-1, 0-2)', desc: 'Contra equipos que no son top, Elche cierra partidos.', active: true, affects: ['over25'], multHome: 0.88, multAway: 0.90 }
      ]
    },
    odds: {
      homeWin: 4.60, draw: 3.50, awayWin: 1.85,
      over25: 2.02, under25: 1.82,
      bttsYes: 1.98, bttsNo: 1.82,
      over95Corners: 2.15, under95Corners: 1.68,
      over45Cards: 1.64, under45Cards: 2.18
    }
  }
];

// ============================================================================
// COMPONENTE PRINCIPAL
// ============================================================================
export default function App() {
  // Navegación principal
  const [mainTab, setMainTab] = useState('engine'); // 'engine' | 'ml' | 'tracker'
  const [useHybridML, setUseHybridML] = useState(true);

  // Configuración Dual API + Legado
  const [apiConfig, setApiConfig] = useState(() => loadSavedConfig());
  const [draftConfig, setDraftConfig] = useState(() => loadSavedConfig());
  const [cacheEnabled, setCacheEnabled] = useState(() => {
    const v = localStorage.getItem(STORAGE_KEY_CACHE_ENABLED);
    return v === null ? true : v === 'true';
  });

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [showProxySnippet, setShowProxySnippet] = useState(false);
  const [copiedProxy, setCopiedProxy] = useState(false);

  const [apiTestLoading, setApiTestLoading] = useState(false);
  const [apiTestMessage, setApiTestMessage] = useState(null);
  const [cacheMessage, setCacheMessage] = useState('');

  // Formulario Partido Manual
  const [manualForm, setManualForm] = useState({
    homeName: 'Atlético Nacional',
    awayName: 'América de Cali',
    leagueName: 'Liga BetPlay',
    stadiumAltitude: 1495,
    awayHomeAltitude: 1018
  });

  // Filtros de calendario
  const [selectedDate, setSelectedDate] = useState(getFormattedDate(0));
  const [dateRangeDays, setDateRangeDays] = useState(1);
  const [selectedLeague, setSelectedLeague] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Partidos y partido activo
  const [fixtures, setFixtures] = useState(DEMO_MATCHES);
  const [loadingFixtures, setLoadingFixtures] = useState(false);
  const [fixturesError, setFixturesError] = useState(null);

  const [activeMatch, setActiveMatch] = useState(DEMO_MATCHES[0]);
  const [loadingMatchDetails, setLoadingMatchDetails] = useState(false);
  const [matchDetailsNotice, setMatchDetailsNotice] = useState('');

  // Perfil de calibración por liga
  const [selectedProfileKey, setSelectedProfileKey] = useState('Liga BetPlay');
  const [profileParams, setProfileParams] = useState(() => ({ ...LEAGUE_PROFILES['Liga BetPlay'] }));
  const [showCalibrationPanel, setShowCalibrationPanel] = useState(false);

  // Pasos del pipeline (1..6)
  const [activeStep, setActiveStep] = useState(1);

  // Bankroll, Perfil de Riesgo y Kelly
  const [bankroll, setBankroll] = useState(1000000);
  const [currency, setCurrency] = useState('COP');
  const [riskProfileKey, setRiskProfileKey] = useState('balanced');
  const [customProfileOverrides, setCustomProfileOverrides] = useState({});
  const [showAdvancedProfile, setShowAdvancedProfile] = useState(false);
  const [showLongshots, setShowLongshots] = useState(false);
  const [kellyFraction, setKellyFraction] = useState(RISK_PROFILES.balanced.kellyFraction);
  const [maxStakeCap, setMaxStakeCap] = useState(RISK_PROFILES.balanced.maxStakePct);

  // Pool de partidos analizados para el Optimizador Combinatorio de Parlays
  const [parlayPool, setParlayPool] = useState([]);
  const [selectedParlayMatchIds, setSelectedParlayMatchIds] = useState([]);
  const [scanState, setScanState] = useState({ running: false, done: 0, total: 0, message: '' });
  const [settlingBets, setSettlingBets] = useState(false);

  const activeProfile = useMemo(() => {
    const base = RISK_PROFILES[riskProfileKey] || RISK_PROFILES.balanced;
    return {
      ...base,
      ...customProfileOverrides,
      kellyFraction,
      maxStakePct: maxStakeCap
    };
  }, [riskProfileKey, customProfileOverrides, kellyFraction, maxStakeCap]);

  const handleSelectRiskProfile = useCallback((profileId) => {
    const prof = RISK_PROFILES[profileId] || RISK_PROFILES.balanced;
    setRiskProfileKey(prof.id);
    setCustomProfileOverrides({});
    setKellyFraction(prof.kellyFraction);
    setMaxStakeCap(prof.maxStakePct);
  }, []);

  // Formularios inline
  const [newAbsence, setNewAbsence] = useState({
    team: 'home',
    player: '',
    position: 'Delantero',
    reason: '',
    impactAtk: 10,
    impactDef: 0
  });
  const [newCounterText, setNewCounterText] = useState('');

  // Bitácora (localStorage) + Online Learning
  const [bets, setBets] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_TRACKER);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [savedToast, setSavedToast] = useState('');

  // Controles de entrenamiento ML en navegador
  const [l2Lambda, setL2Lambda] = useState(0.05);
  const [mlEpochs, setMlEpochs] = useState(140);
  const [mlTrainVersion, setMlTrainVersion] = useState(0);
  const [isRetraining, setIsRetraining] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_TRACKER, JSON.stringify(bets));
    } catch {
      // Ignorar
    }
  }, [bets]);

  useEffect(() => {
    const key = resolveProfileName(activeMatch.leagueName, activeMatch.leagueId, activeMatch.competitionCode);
    setSelectedProfileKey(key);
    setProfileParams({ ...LEAGUE_PROFILES[key] });
  }, [activeMatch.id, activeMatch.leagueName, activeMatch.leagueId, activeMatch.competitionCode]);

  const isDualLive = apiConfig.apiMode === 'dual' && Boolean(apiConfig.footballDataToken.trim());
  const isApiFootballLive = apiConfig.apiMode === 'apifootball' && Boolean(apiConfig.apiFootballKey.trim());
  const isLiveMode = isDualLive || isApiFootballLive;

  // Entrenamiento del Calibrador ML en navegador
  const mlModel = useMemo(() => {
    return trainMLCalibrator(HISTORICAL_DATASET_200, bets, l2Lambda, mlEpochs);
  }, [bets, l2Lambda, mlEpochs, mlTrainVersion]);

  const handleRetrainML = () => {
    setIsRetraining(true);
    setTimeout(() => {
      setMlTrainVersion((v) => v + 1);
      setIsRetraining(false);
    }, 300);
  };

  // ==========================================================================
  // CLIENTES HTTP: FOOTBALL-DATA.ORG V4, THE ODDS API / PROPLINE, API-FOOTBALL
  // ==========================================================================
  const fetchFootballData = useCallback(
    async (path, cacheKey, overrideCfg = null) => {
      const cfg = overrideCfg || apiConfig;
      const token = cfg.footballDataToken?.trim();
      if (!token) throw new Error('Falta el token de football-data.org.');

      if (cacheEnabled && cacheKey && !overrideCfg) {
        const cached = getCache(cacheKey);
        if (cached) return { data: cached, fromCache: true };
      }

      const rawUrl = `${FOOTBALL_DATA_BASE}${path}`;
      const rawProxy = (cfg.corsProxyUrl || '').trim();
      const effectiveProxy =
        rawProxy || (typeof window !== 'undefined' && window.location?.origin ? `${window.location.origin}/proxy?url=` : '');
      const buildProxyUrl = (p, target) => {
        if (!p) return target;
        if (/[=?]$/.test(p)) return `${p}${encodeURIComponent(target)}`;
        const clean = p.replace(/\/+$/, '');
        return `${clean}?url=${encodeURIComponent(target)}`;
      };
      const targetUrl = buildProxyUrl(effectiveProxy, rawUrl);

      let res;
      try {
        res = await fetch(targetUrl, {
          method: 'GET',
          headers: { 'X-Auth-Token': token }
        });
      } catch {
        throw new Error(
          effectiveProxy
            ? 'Error de red al conectar con el Proxy CORS. Verifica la URL del proxy.'
            : 'Bloqueo CORS del navegador en football-data.org. Configura una URL de Proxy CORS en Ajustes API.'
        );
      }

      if (!res.ok) {
        if (res.status === 403) throw new Error('Token inválido o competición restringida en football-data.org (403).');
        if (res.status === 429) throw new Error('Límite de 10 req/min alcanzado en football-data.org (429).');
        throw new Error(`Error HTTP ${res.status} en football-data.org.`);
      }

      const json = await res.json();
      if (cacheEnabled && cacheKey && !overrideCfg) setCache(cacheKey, json);
      return { data: json, fromCache: false };
    },
    [apiConfig, cacheEnabled]
  );

  const fetchOddsApi = useCallback(
    async (sportKey, cacheKey, overrideCfg = null) => {
      const cfg = overrideCfg || apiConfig;
      const key = cfg.oddsApiKey?.trim();
      if (!key) return null;

      if (cacheEnabled && cacheKey && !overrideCfg) {
        const cached = getCache(cacheKey);
        if (cached) return { data: cached, fromCache: true };
      }

      const base =
        cfg.oddsProvider === 'propline'
          ? (cfg.proplineBaseUrl || THE_ODDS_API_BASE).replace(/\/+$/, '')
          : THE_ODDS_API_BASE;

      const makeUrl = (marketsParam) =>
        `${base}/sports/${sportKey}/odds/?apiKey=${encodeURIComponent(
          key
        )}&regions=eu,uk&markets=${marketsParam}&oddsFormat=decimal`;

      let res = await fetch(makeUrl('h2h,totals,btts'), { method: 'GET' });
      if (res.status === 422) {
        res = await fetch(makeUrl('h2h,totals'), { method: 'GET' });
      }
      if (!res.ok) {
        throw new Error(`Error HTTP ${res.status} al consultar cuotas.`);
      }
      const json = await res.json();
      if (cacheEnabled && cacheKey && !overrideCfg) setCache(cacheKey, json);
      return { data: json, fromCache: false };
    },
    [apiConfig, cacheEnabled]
  );

  const fetchApiFootball = useCallback(
    async (endpoint, cacheKey, overrideCfg = null) => {
      const cfg = overrideCfg || apiConfig;
      const key = cfg.apiFootballKey?.trim();
      if (!key) throw new Error('No hay API Key de API-Football configurada.');

      if (cacheEnabled && cacheKey && !overrideCfg) {
        const cached = getCache(cacheKey);
        if (cached) return { data: cached, fromCache: true };
      }

      const res = await fetch(`${API_FOOTBALL_BASE}${endpoint}`, {
        method: 'GET',
        headers: { 'x-apisports-key': key }
      });
      if (!res.ok) throw new Error(`Error HTTP ${res.status} en API-Football.`);
      const json = await res.json();
      if (json.errors && Object.keys(json.errors).length > 0) {
        throw new Error(Object.values(json.errors).join(' • '));
      }
      if (cacheEnabled && cacheKey && !overrideCfg) setCache(cacheKey, json.response);
      return { data: json.response, fromCache: false };
    },
    [apiConfig, cacheEnabled]
  );

  const handleSaveAndTestConfig = async () => {
    setApiTestLoading(true);
    setApiTestMessage(null);

    const cleaned = {
      ...draftConfig,
      footballDataToken: draftConfig.footballDataToken.trim(),
      corsProxyUrl: draftConfig.corsProxyUrl.trim(),
      oddsApiKey: draftConfig.oddsApiKey.trim(),
      proplineBaseUrl: draftConfig.proplineBaseUrl.trim() || 'https://api.propline.io/v4',
      apiFootballKey: draftConfig.apiFootballKey.trim()
    };

    try {
      localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(cleaned));
      setApiConfig(cleaned);

      if (cleaned.apiMode === 'dual') {
        if (!cleaned.footballDataToken && !cleaned.oddsApiKey) {
          setFixtures(DEMO_MATCHES);
          setActiveMatch(DEMO_MATCHES[0]);
          setApiTestMessage({ type: 'info', text: 'Sin claves configuradas. Modo Demo activo.' });
          return;
        }
        const notes = [];
        if (cleaned.footballDataToken) {
          const { data } = await fetchFootballData('/competitions/PL', null, cleaned);
          notes.push(`football-data.org OK (${data?.name || 'v4'})`);
        }
        if (cleaned.oddsApiKey) {
          const base =
            cleaned.oddsProvider === 'propline'
              ? cleaned.proplineBaseUrl.replace(/\/+$/, '')
              : THE_ODDS_API_BASE;
          const r = await fetch(`${base}/sports/?apiKey=${encodeURIComponent(cleaned.oddsApiKey)}`);
          if (!r.ok) throw new Error(`Error HTTP ${r.status} en proveedor de cuotas.`);
          notes.push(`${cleaned.oddsProvider === 'propline' ? 'PropLine' : 'The Odds API'} OK`);
        }
        setApiTestMessage({ type: 'success', text: notes.join(' • ') });
      } else {
        if (!cleaned.apiFootballKey) {
          setFixtures(DEMO_MATCHES);
          setActiveMatch(DEMO_MATCHES[0]);
          setApiTestMessage({ type: 'info', text: 'Clave API-Football eliminada. Modo Demo activo.' });
          return;
        }
        const res = await fetch(`${API_FOOTBALL_BASE}/status`, {
          headers: { 'x-apisports-key': cleaned.apiFootballKey }
        });
        const json = await res.json();
        if (!res.ok || (json.errors && Object.keys(json.errors).length > 0)) {
          throw new Error(json.errors ? Object.values(json.errors).join(' • ') : 'Clave inválida.');
        }
        const reqInfo = json.response?.requests || { current: 0, limit_day: 100 };
        setApiTestMessage({
          type: 'success',
          text: `API-Football conectado (${json.response?.subscription?.plan || 'Free'}). Uso hoy: ${reqInfo.current}/${reqInfo.limit_day}.`
        });
      }
    } catch (err) {
      setApiTestMessage({ type: 'error', text: err.message || 'Error al probar conexión.' });
    } finally {
      setApiTestLoading(false);
    }
  };

  // ==========================================================================
  // CARGA DE CALENDARIO POR FECHA
  // ==========================================================================
  const loadFixturesForDate = useCallback(async () => {
    if (!isLiveMode) {
      setFixtures(DEMO_MATCHES);
      setFixturesError(null);
      return;
    }

    setLoadingFixtures(true);
    setFixturesError(null);

    try {
      if (isDualLive) {
        // En football-data.org v4, dateTo es EXCLUSIVO: dateFrom === dateTo devuelve 0 partidos.
        const effectiveRange = Math.max(1, Number(dateRangeDays) || 1);
        const dateTo = addDaysToIsoDate(selectedDate, effectiveRange);
        const { data } = await fetchFootballData(
          `/matches?dateFrom=${selectedDate}&dateTo=${dateTo}`,
          `fd_matches_v2_${selectedDate}_${effectiveRange}`
        );
        const mapped = (data?.matches || []).map((m) => {
          const dt = new Date(m.utcDate);
          const matchDate = m.utcDate ? m.utcDate.slice(0, 10) : selectedDate;
          const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const kickoffLabel =
            effectiveRange > 1
              ? `${dt.toLocaleDateString([], { day: '2-digit', month: '2-digit' })} ${timeStr}`
              : timeStr;
          return {
            id: `fd-${m.id}`,
            source: 'football-data',
            fixtureId: m.id,
            isDemo: false,
            leagueId: m.competition?.id || 0,
            competitionCode: m.competition?.code || '',
            leagueName: m.competition?.name || 'Competición',
            season: m.season?.startDate ? Number(m.season.startDate.slice(0, 4)) : 2026,
            date: matchDate,
            kickoff: kickoffLabel,
            status: m.status,
            homeTeam: { id: m.homeTeam?.id, name: m.homeTeam?.shortName || m.homeTeam?.name || 'Local', fullName: m.homeTeam?.name || '', logo: m.homeTeam?.crest || '' },
            awayTeam: { id: m.awayTeam?.id, name: m.awayTeam?.shortName || m.awayTeam?.name || 'Visita', fullName: m.awayTeam?.name || '', logo: m.awayTeam?.crest || '' }
          };
        });
        setFixtures(mapped);
      } else if (isApiFootballLive) {
        const { data } = await fetchApiFootball(
          `/fixtures?date=${selectedDate}`,
          `af_fixtures_${selectedDate}`
        );
        const priorityIds = new Set(LEAGUES.map((l) => l.id).filter((id) => id !== 'all'));
        const mapped = (data || [])
          .map((item) => {
            const dt = new Date(item.fixture.date);
            return {
              id: `af-${item.fixture.id}`,
              source: 'api-football',
              fixtureId: item.fixture.id,
              isDemo: false,
              leagueId: item.league.id,
              competitionCode: '',
              leagueName: item.league.name,
              season: item.league.season,
              date: selectedDate,
              kickoff: dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              status: item.fixture.status.short,
              homeTeam: { id: item.teams.home.id, name: item.teams.home.name, fullName: item.teams.home.name, logo: item.teams.home.logo },
              awayTeam: { id: item.teams.away.id, name: item.teams.away.name, fullName: item.teams.away.name, logo: item.teams.away.logo }
            };
          })
          .sort((a, b) => {
            const ap = priorityIds.has(a.leagueId) ? 0 : 1;
            const bp = priorityIds.has(b.leagueId) ? 0 : 1;
            if (ap !== bp) return ap - bp;
            return a.kickoff.localeCompare(b.kickoff);
          });
        setFixtures(mapped);
      }
    } catch (err) {
      setFixturesError(err.message || 'Error descargando calendario.');
    } finally {
      setLoadingFixtures(false);
    }
  }, [isLiveMode, isDualLive, isApiFootballLive, selectedDate, dateRangeDays, fetchFootballData, fetchApiFootball]);

  useEffect(() => {
    loadFixturesForDate();
  }, [loadFixturesForDate]);

  // ==========================================================================
  // SELECCIÓN DE ENCUENTRO + FUSIÓN DE ESTADÍSTICAS Y CUOTAS REALES
  // ==========================================================================
  const handleSelectFixture = async (fixture) => {
    if (fixture.isDemo) {
      setActiveMatch(JSON.parse(JSON.stringify(fixture)));
      setMatchDetailsNotice('');
      return;
    }

    setLoadingMatchDetails(true);
    setMatchDetailsNotice('Sincronizando splits Local/Visita, últimos 5 partidos y cuotas reales...');

    const baseMatch = {
      ...fixture,
      dataProvenance: {
        statsStatus: 'api_fallback',
        statsLabel: 'Estimadas / Respaldo',
        oddsStatus: 'fallback',
        oddsLabel: 'Estimadas',
        statsError: '',
        unlockOverride: false,
        oddsSources: {
          h2h: false,
          totals: false,
          btts: false,
          corners: false,
          cards: false
        },
        cornersDataReal: false,
        cardsDataReal: false
      },
      quant: {
        recencyWeight: 45,
        homeElo: 1550,
        awayElo: 1520,
        homeSoS: 1.0,
        awaySoS: 1.0,
        stadiumAltitude: 100,
        awayHomeAltitude: 100,
        homeRestDays: 5,
        awayRestDays: 5,
        homeMidweekCup: false,
        awayMidweekCup: false
      },
      step1: {
        homePJ: 6, homePG: 3, homePE: 2, homePP: 1, homeGF: 1.45, homeGA: 1.05,
        homeRecentGF: 1.45, homeRecentGA: 1.05,
        awayPJ: 6, awayPG: 2, awayPE: 2, awayPP: 2, awayGF: 1.05, awayGA: 1.35,
        awayRecentGF: 1.05, awayRecentGA: 1.35
      },
      step2: {
        homeXGF: 1.42, homeXGA: 1.04, homeGKPrevented: 0,
        awayXGF: 1.04, awayXGA: 1.32, awayGKPrevented: 0
      },
      step3: {
        absences: [],
        lineups: {
          confirmed: false,
          homeFormation: '4-3-3',
          awayFormation: '4-2-3-1',
          homeStarterStrength: 95,
          awayStarterStrength: 95,
          homeRotated: 0,
          awayRotated: 0,
          homeKeyGK: true,
          homeKeyCB: true,
          homeKeyPlaymaker: true,
          awayKeyGK: true,
          awayKeyCB: true,
          awayKeyPlaymaker: true
        }
      },
      step4: {
        homeCornersFor: 5.3, homeCornersAgainst: 4.3,
        awayCornersFor: 4.2, awayCornersAgainst: 5.2,
        matchPace: 1.0
      },
      step5: {
        refereeName: 'Árbitro Designado',
        refereeYellowsAvg: 4.6,
        refereeRedsAvg: 0.22,
        homeCardsAvg: 2.1,
        awayCardsAvg: 2.4,
        rivalryMultiplier: 1.0
      },
      step6: {
        filters: [
          { id: 'f-rot', label: 'Rotación por calendario / copa', desc: 'Compromiso continental o rotación de titulares.', active: false, affects: ['homeWin', 'over25'], multHome: 0.90, multAway: 0.95 },
          { id: 'f-lowblock', label: 'Bloque bajo visitante', desc: 'Repliegue defensivo que reduce ocasiones claras.', active: false, affects: ['over25', 'bttsYes'], multHome: 0.88, multAway: 0.86 },
          { id: 'f-rain', label: 'Lluvia / campo pesado', desc: 'Condiciones climáticas adversas.', active: false, affects: ['over25'], multHome: 0.91, multAway: 0.91 }
        ]
      },
      odds: {
        homeWin: 2.05, draw: 3.35, awayWin: 3.60,
        over25: 1.95, under25: 1.85,
        bttsYes: 1.88, bttsNo: 1.88,
        over95Corners: 1.85, under95Corners: 1.90,
        over45Cards: 1.82, under45Cards: 1.92
      }
    };

    try {
      // RAMA A: MODO DUAL GRATIS (football-data.org v4 + The Odds API / PropLine)
      if (fixture.source === 'football-data') {
        const compCode = fixture.competitionCode;
        const oddsSportKey = COMPETITION_TO_ODDS_SPORT[compCode];

        const espnStatsUrl =
          typeof window !== 'undefined' && window.location?.origin
            ? `${window.location.origin}/api/espn-stats?comp=${encodeURIComponent(compCode || '')}&league=${encodeURIComponent(
                fixture.leagueName || ''
              )}&home=${encodeURIComponent(fixture.homeTeam.fullName || fixture.homeTeam.name || '')}&away=${encodeURIComponent(
                fixture.awayTeam.fullName || fixture.awayTeam.name || ''
              )}&date=${encodeURIComponent(fixture.date || '')}`
            : null;

        const [standRes, homeRecRes, awayRecRes, oddsRes, espnRes] = await Promise.allSettled([
          compCode
            ? fetchFootballData(`/competitions/${compCode}/standings`, `fd_stand_${compCode}`)
            : Promise.reject(new Error('Sin código de competición.')),
          fetchFootballData(
            `/teams/${fixture.homeTeam.id}/matches?status=FINISHED&limit=20`,
            `fd_last20_${fixture.homeTeam.id}`
          ),
          fetchFootballData(
            `/teams/${fixture.awayTeam.id}/matches?status=FINISHED&limit=20`,
            `fd_last20_${fixture.awayTeam.id}`
          ),
          oddsSportKey && apiConfig.oddsApiKey
            ? fetchOddsApi(oddsSportKey, `odds_${apiConfig.oddsProvider}_${oddsSportKey}`)
            : Promise.resolve(null),
          espnStatsUrl
            ? fetch(espnStatsUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null)
            : Promise.resolve(null)
        ]);

        let homeValid = false;
        let awayValid = false;
        let statsSourceNote = 'football-data.org';
        const errors = [];

        // Decaimiento exponencial temporal Dixon-Coles phi(t)=exp(-xi*t) + Shrinkage Bayesiano
        const hHistory =
          homeRecRes.status === 'fulfilled'
            ? computeTimeDecayedStats(
                homeRecRes.value?.data?.matches,
                fixture.homeTeam.id,
                'HOME',
                compCode,
                fixture.date,
                1.45,
                1.15
              )
            : null;
        const aHistory =
          awayRecRes.status === 'fulfilled'
            ? computeTimeDecayedStats(
                awayRecRes.value?.data?.matches,
                fixture.awayTeam.id,
                'AWAY',
                compCode,
                fixture.date,
                1.15,
                1.45
              )
            : null;

        let hTot = null;
        let aTot = null;

        if (standRes.status === 'fulfilled' && standRes.value?.data?.standings) {
          const standings = standRes.value.data.standings;
          const homeTable = standings.find((s) => s.type === 'HOME')?.table || [];
          const awayTable = standings.find((s) => s.type === 'AWAY')?.table || [];
          const totalTable = standings.find((s) => s.type === 'TOTAL')?.table || [];

          const hRow = homeTable.find((r) => r.team?.id === fixture.homeTeam.id);
          const aRow = awayTable.find((r) => r.team?.id === fixture.awayTeam.id);
          hTot = totalTable.find((r) => r.team?.id === fixture.homeTeam.id) || null;
          aTot = totalTable.find((r) => r.team?.id === fixture.awayTeam.id) || null;

          // Prioridad 1: Tabla HOME/AWAY si el plan de API la incluye
          if (hRow && hRow.playedGames > 0) {
            homeValid = true;
            const gf = hRow.goalsFor / hRow.playedGames;
            const ga = hRow.goalsAgainst / hRow.playedGames;
            baseMatch.step1.homePJ = hRow.playedGames;
            baseMatch.step1.homePG = hRow.won;
            baseMatch.step1.homePE = hRow.draw;
            baseMatch.step1.homePP = hRow.lost;
            baseMatch.step1.homeGF = Number(gf.toFixed(2));
            baseMatch.step1.homeGA = Number(ga.toFixed(2));
            baseMatch.step1.homeRecentGF = Number(gf.toFixed(2));
            baseMatch.step1.homeRecentGA = Number(ga.toFixed(2));
            baseMatch.step2.homeXGF = Number((gf * 0.96).toFixed(2));
            baseMatch.step2.homeXGA = Number((ga * 0.98).toFixed(2));
          }

          if (aRow && aRow.playedGames > 0) {
            awayValid = true;
            const gf = aRow.goalsFor / aRow.playedGames;
            const ga = aRow.goalsAgainst / aRow.playedGames;
            baseMatch.step1.awayPJ = aRow.playedGames;
            baseMatch.step1.awayPG = aRow.won;
            baseMatch.step1.awayPE = aRow.draw;
            baseMatch.step1.awayPP = aRow.lost;
            baseMatch.step1.awayGF = Number(gf.toFixed(2));
            baseMatch.step1.awayGA = Number(ga.toFixed(2));
            baseMatch.step1.awayRecentGF = Number(gf.toFixed(2));
            baseMatch.step1.awayRecentGA = Number(ga.toFixed(2));
            baseMatch.step2.awayXGF = Number((gf * 0.96).toFixed(2));
            baseMatch.step2.awayXGA = Number((ga * 0.98).toFixed(2));
          }

          // Derivar Elo dinámico desde PPG y diferencia de goles (tabla TOTAL real)
          if (hTot && hTot.playedGames > 0) {
            const ppg = hTot.points / hTot.playedGames;
            const gdPg = hTot.goalDifference / hTot.playedGames;
            baseMatch.quant.homeElo = Math.round(1400 + ppg * 135 + gdPg * 45);
          }
          if (aTot && aTot.playedGames > 0) {
            const ppg = aTot.points / aTot.playedGames;
            const gdPg = aTot.goalDifference / aTot.playedGames;
            baseMatch.quant.awayElo = Math.round(1400 + ppg * 135 + gdPg * 45);
          }
        } else if (standRes.status === 'rejected') {
          errors.push(standRes.reason?.message || 'Error al obtener tabla de football-data.org.');
        }

        // Prioridad 2 (Plan Gratis football-data.org): splits HOME/AWAY reales desde últimos 20 partidos
        if (!homeValid && hHistory && hHistory.venuePJ >= 2) {
          homeValid = true;
          statsSourceNote = 'football-data.org (Historial Local/Visita)';
          baseMatch.step1.homePJ = hHistory.venuePJ;
          baseMatch.step1.homePG = hHistory.venuePG;
          baseMatch.step1.homePE = hHistory.venuePE;
          baseMatch.step1.homePP = hHistory.venuePP;
          baseMatch.step1.homeGF = hHistory.venueGF;
          baseMatch.step1.homeGA = hHistory.venueGA;
          baseMatch.step2.homeXGF = Number((hHistory.venueGF * 0.96).toFixed(2));
          baseMatch.step2.homeXGA = Number((hHistory.venueGA * 0.98).toFixed(2));
        } else if (!homeValid && hTot && hTot.playedGames > 0) {
          // Prioridad 3: Tabla TOTAL real cuando hay pocos partidos en historial
          homeValid = true;
          statsSourceNote = 'football-data.org (Tabla Total)';
          const gf = hTot.goalsFor / hTot.playedGames;
          const ga = hTot.goalsAgainst / hTot.playedGames;
          baseMatch.step1.homePJ = hTot.playedGames;
          baseMatch.step1.homePG = hTot.won;
          baseMatch.step1.homePE = hTot.draw;
          baseMatch.step1.homePP = hTot.lost;
          baseMatch.step1.homeGF = Number(gf.toFixed(2));
          baseMatch.step1.homeGA = Number(ga.toFixed(2));
          baseMatch.step2.homeXGF = Number((gf * 0.96).toFixed(2));
          baseMatch.step2.homeXGA = Number((ga * 0.98).toFixed(2));
        } else if (!homeValid) {
          errors.push(`Sin estadísticas reales para ${fixture.homeTeam.name}.`);
        }

        if (!awayValid && aHistory && aHistory.venuePJ >= 2) {
          awayValid = true;
          statsSourceNote = 'football-data.org (Historial Local/Visita)';
          baseMatch.step1.awayPJ = aHistory.venuePJ;
          baseMatch.step1.awayPG = aHistory.venuePG;
          baseMatch.step1.awayPE = aHistory.venuePE;
          baseMatch.step1.awayPP = aHistory.venuePP;
          baseMatch.step1.awayGF = aHistory.venueGF;
          baseMatch.step1.awayGA = aHistory.venueGA;
          baseMatch.step2.awayXGF = Number((aHistory.venueGF * 0.96).toFixed(2));
          baseMatch.step2.awayXGA = Number((aHistory.venueGA * 0.98).toFixed(2));
        } else if (!awayValid && aTot && aTot.playedGames > 0) {
          awayValid = true;
          statsSourceNote = 'football-data.org (Tabla Total)';
          const gf = aTot.goalsFor / aTot.playedGames;
          const ga = aTot.goalsAgainst / aTot.playedGames;
          baseMatch.step1.awayPJ = aTot.playedGames;
          baseMatch.step1.awayPG = aTot.won;
          baseMatch.step1.awayPE = aTot.draw;
          baseMatch.step1.awayPP = aTot.lost;
          baseMatch.step1.awayGF = Number(gf.toFixed(2));
          baseMatch.step1.awayGA = Number(ga.toFixed(2));
          baseMatch.step2.awayXGF = Number((gf * 0.96).toFixed(2));
          baseMatch.step2.awayXGA = Number((ga * 0.98).toFixed(2));
        } else if (!awayValid) {
          errors.push(`Sin estadísticas reales para ${fixture.awayTeam.name}.`);
        }

        // Forma reciente (últimos 5 partidos reales) y días de descanso reales
        if (hHistory) {
          baseMatch.step1.homeRecentGF = hHistory.last5GF;
          baseMatch.step1.homeRecentGA = hHistory.last5GA;
          if (hHistory.restDays != null) baseMatch.quant.homeRestDays = hHistory.restDays;
        }
        if (aHistory) {
          baseMatch.step1.awayRecentGF = aHistory.last5GF;
          baseMatch.step1.awayRecentGA = aHistory.last5GA;
          if (aHistory.restDays != null) baseMatch.quant.awayRestDays = aHistory.restDays;
        }

        if (homeValid && awayValid) {
          baseMatch.dataProvenance.statsStatus = 'api_real';
          baseMatch.dataProvenance.statsLabel = statsSourceNote;
          baseMatch.dataProvenance.statsError = '';
        } else {
          baseMatch.dataProvenance.statsStatus = 'api_fallback';
          baseMatch.dataProvenance.statsLabel = 'Estimadas / Respaldo';
          baseMatch.dataProvenance.statsError = errors.join(' • ') || 'No se encontraron estadísticas reales.';
        }

        // Cuotas reales + Line Shopping multi-casa desde The Odds API / PropLine
        if (oddsRes.status === 'fulfilled' && Array.isArray(oddsRes.value?.data)) {
          const events = oddsRes.value.data;
          const matchedEvent = events.find(
            (ev) =>
              (fuzzyTeamMatch(ev.home_team, fixture.homeTeam.name) ||
                fuzzyTeamMatch(ev.home_team, fixture.homeTeam.fullName)) &&
              (fuzzyTeamMatch(ev.away_team, fixture.awayTeam.name) ||
                fuzzyTeamMatch(ev.away_team, fixture.awayTeam.fullName))
          );

          const shopping = extractBestLineShopping(
            matchedEvent,
            apiConfig.preferredBookmaker,
            fuzzyTeamMatch
          );

          if (shopping) {
            const { chosenOdds, bestLines, sourceName, bookmakersCount } = shopping;
            if (chosenOdds.homeWin && chosenOdds.draw && chosenOdds.awayWin) {
              baseMatch.odds.homeWin = chosenOdds.homeWin;
              baseMatch.odds.draw = chosenOdds.draw;
              baseMatch.odds.awayWin = chosenOdds.awayWin;
              baseMatch.dataProvenance.oddsSources.h2h = true;
            }
            if (chosenOdds.over25 && chosenOdds.under25) {
              baseMatch.odds.over25 = chosenOdds.over25;
              baseMatch.odds.under25 = chosenOdds.under25;
              baseMatch.dataProvenance.oddsSources.totals = true;
            }
            if (chosenOdds.bttsYes && chosenOdds.bttsNo) {
              baseMatch.odds.bttsYes = chosenOdds.bttsYes;
              baseMatch.odds.bttsNo = chosenOdds.bttsNo;
              baseMatch.dataProvenance.oddsSources.btts = true;
            }
            baseMatch.dataProvenance.bestLines = bestLines;
            baseMatch.dataProvenance.bookmakersCount = bookmakersCount;
            const providerPrefix = apiConfig.oddsProvider === 'propline' ? 'PropLine' : 'The Odds API';
            baseMatch.dataProvenance.oddsStatus = 'api_real';
            baseMatch.dataProvenance.oddsLabel = `${providerPrefix} • ${sourceName} (${bookmakersCount} casas)`;
          }
        }

        // Córners y Tarjetas reales desde ESPN Public API (100% gratis, últimos 6 partidos reales)
        if (espnRes.status === 'fulfilled' && espnRes.value?.ok && espnRes.value.home && espnRes.value.away) {
          const eh = espnRes.value.home;
          const ea = espnRes.value.away;
          baseMatch.step4.homeCornersFor = eh.cornersFor;
          baseMatch.step4.homeCornersAgainst = eh.cornersAgainst;
          baseMatch.step4.awayCornersFor = ea.cornersFor;
          baseMatch.step4.awayCornersAgainst = ea.cornersAgainst;

          baseMatch.step5.homeCardsAvg = eh.cardsAvg;
          baseMatch.step5.awayCardsAvg = ea.cardsAvg;
          baseMatch.step5.refereeYellowsAvg = espnRes.value.matchCardsTempo || baseMatch.step5.refereeYellowsAvg;
          baseMatch.step5.refereeRedsAvg = Number((((eh.redsAvg || 0) + (ea.redsAvg || 0)) / 2).toFixed(2));
          if (espnRes.value.refereeName) {
            baseMatch.step5.refereeName = espnRes.value.refereeName;
            baseMatch.dataProvenance.refereeName = espnRes.value.refereeName;
          }

          baseMatch.dataProvenance.cornersDataReal = true;
          baseMatch.dataProvenance.cardsDataReal = true;
          baseMatch.dataProvenance.espnLabel = espnRes.value.source || 'ESPN Real';
        }
      } else {
        // RAMA B: LEGADO API-FOOTBALL V3
        const [hRes, aRes, injRes, oddRes] = await Promise.allSettled([
          fetchApiFootball(
            `/teams/statistics?league=${fixture.leagueId}&season=${fixture.season}&team=${fixture.homeTeam.id}`,
            `af_stats_${fixture.leagueId}_${fixture.season}_${fixture.homeTeam.id}`
          ),
          fetchApiFootball(
            `/teams/statistics?league=${fixture.leagueId}&season=${fixture.season}&team=${fixture.awayTeam.id}`,
            `af_stats_${fixture.leagueId}_${fixture.season}_${fixture.awayTeam.id}`
          ),
          fetchApiFootball(`/injuries?fixture=${fixture.fixtureId}`, `af_inj_${fixture.fixtureId}`),
          fetchApiFootball(`/odds?fixture=${fixture.fixtureId}`, `af_odds_${fixture.fixtureId}`)
        ]);

        let homeValid = false;
        let awayValid = false;
        const errors = [];

        if (hRes.status === 'fulfilled' && hRes.value.data?.fixtures?.played?.home > 0) {
          homeValid = true;
          const hs = hRes.value.data;
          const gf = parseFloat(hs.goals?.for?.average?.home) || 1.4;
          const ga = parseFloat(hs.goals?.against?.average?.home) || 1.05;
          baseMatch.step1.homePJ = hs.fixtures.played.home;
          baseMatch.step1.homePG = hs.fixtures.wins?.home || 0;
          baseMatch.step1.homePE = hs.fixtures.draws?.home || 0;
          baseMatch.step1.homePP = hs.fixtures.loses?.home || 0;
          baseMatch.step1.homeGF = Number(gf.toFixed(2));
          baseMatch.step1.homeGA = Number(ga.toFixed(2));
          baseMatch.step1.homeRecentGF = Number(gf.toFixed(2));
          baseMatch.step1.homeRecentGA = Number(ga.toFixed(2));
          baseMatch.step2.homeXGF = Number((gf * 0.97).toFixed(2));
          baseMatch.step2.homeXGA = Number((ga * 0.98).toFixed(2));
        } else {
          errors.push('API-Football no devolvió estadísticas del local (el plan gratuito solo cubre 2022-2024).');
        }

        if (aRes.status === 'fulfilled' && aRes.value.data?.fixtures?.played?.away > 0) {
          awayValid = true;
          const as = aRes.value.data;
          const gf = parseFloat(as.goals?.for?.average?.away) || 1.05;
          const ga = parseFloat(as.goals?.against?.average?.away) || 1.35;
          baseMatch.step1.awayPJ = as.fixtures.played.away;
          baseMatch.step1.awayPG = as.fixtures.wins?.away || 0;
          baseMatch.step1.awayPE = as.fixtures.draws?.away || 0;
          baseMatch.step1.awayPP = as.fixtures.loses?.away || 0;
          baseMatch.step1.awayGF = Number(gf.toFixed(2));
          baseMatch.step1.awayGA = Number(ga.toFixed(2));
          baseMatch.step1.awayRecentGF = Number(gf.toFixed(2));
          baseMatch.step1.awayRecentGA = Number(ga.toFixed(2));
          baseMatch.step2.awayXGF = Number((gf * 0.97).toFixed(2));
          baseMatch.step2.awayXGA = Number((ga * 0.98).toFixed(2));
        } else {
          errors.push('API-Football no devolvió estadísticas del visitante.');
        }

        if (homeValid && awayValid) {
          baseMatch.dataProvenance.statsStatus = 'api_real';
          baseMatch.dataProvenance.statsLabel = 'API-Football';
        } else {
          baseMatch.dataProvenance.statsStatus = 'api_fallback';
          baseMatch.dataProvenance.statsLabel = 'Estimadas / Respaldo';
          baseMatch.dataProvenance.statsError = Array.from(new Set(errors)).join(' • ');
        }

        if (injRes.status === 'fulfilled' && Array.isArray(injRes.value.data)) {
          const seen = new Set();
          baseMatch.step3.absences = injRes.value.data
            .filter((inj) => {
              const n = inj.player?.name;
              if (!n || seen.has(n)) return false;
              seen.add(n);
              return true;
            })
            .slice(0, 8)
            .map((inj, i) => ({
              id: `inj-${i}`,
              team: inj.team?.id === fixture.homeTeam.id ? 'home' : 'away',
              player: inj.player.name,
              position: 'Titular',
              reason: inj.player.reason || 'Lesión',
              impactAtk: 6,
              impactDef: 4
            }));
        }

        if (oddRes.status === 'fulfilled' && Array.isArray(oddRes.value.data) && oddRes.value.data.length > 0) {
          const bks = oddRes.value.data[0]?.bookmakers || [];
          const b = bks.find((x) => x.name.includes('Pinnacle') || x.name.includes('Bet365')) || bks[0];
          if (b?.bets) {
            let loaded = false;
            const mw = b.bets.find((x) => x.id === 1 || x.name === 'Match Winner');
            if (mw?.values) {
              const h = mw.values.find((v) => v.value === 'Home')?.odd;
              const d = mw.values.find((v) => v.value === 'Draw')?.odd;
              const a = mw.values.find((v) => v.value === 'Away')?.odd;
              if (h) { baseMatch.odds.homeWin = parseFloat(h); loaded = true; }
              if (d) { baseMatch.odds.draw = parseFloat(d); loaded = true; }
              if (a) { baseMatch.odds.awayWin = parseFloat(a); loaded = true; }
            }
            const ou = b.bets.find((x) => x.id === 5 || x.name === 'Goals Over/Under');
            if (ou?.values) {
              const o25 = ou.values.find((v) => v.value === 'Over 2.5')?.odd;
              const u25 = ou.values.find((v) => v.value === 'Under 2.5')?.odd;
              if (o25) { baseMatch.odds.over25 = parseFloat(o25); loaded = true; }
              if (u25) { baseMatch.odds.under25 = parseFloat(u25); loaded = true; }
            }
            if (loaded) {
              baseMatch.dataProvenance.oddsStatus = 'api_real';
              baseMatch.dataProvenance.oddsLabel = `API-Football • ${b.name}`;
            }
          }
        }
      }

      setActiveMatch(baseMatch);
      setMatchDetailsNotice(
        baseMatch.dataProvenance.statsStatus === 'api_real'
          ? `API Real: Paso 1 (${baseMatch.dataProvenance.statsLabel})${
              baseMatch.dataProvenance.espnLabel
                ? ` • Córners y Tarjetas reales (${baseMatch.dataProvenance.espnLabel})`
                : ' • Córners/Tarjetas en base de liga'
            }${
              baseMatch.dataProvenance.refereeName
                ? ` • Árbitro: ${baseMatch.dataProvenance.refereeName}`
                : ''
            }${
              baseMatch.dataProvenance.oddsStatus === 'api_real'
                ? ` • Cuotas (${baseMatch.dataProvenance.oddsLabel})`
                : ' • Cuotas estimadas'
            }.`
          : 'Alerta: sin estadísticas reales de API. Recomendaciones bloqueadas en Modo Seguro.'
      );
    } catch (err) {
      baseMatch.dataProvenance.statsStatus = 'api_fallback';
      baseMatch.dataProvenance.statsLabel = 'Estimadas / Respaldo';
      baseMatch.dataProvenance.statsError = err?.message || 'Error al sincronizar el encuentro.';
      setActiveMatch(baseMatch);
      setMatchDetailsNotice('Error parcial en sincronización. Modo Seguro activado.');
    } finally {
      setLoadingMatchDetails(false);
    }
  };

  const handleSubmitManualMatch = (e) => {
    e.preventDefault();
    const blank = JSON.parse(JSON.stringify(DEMO_MATCHES[0]));
    blank.id = `manual-${Date.now()}`;
    blank.isDemo = false;
    blank.dataProvenance = {
      statsStatus: 'manual',
      statsLabel: 'Manual',
      oddsStatus: 'manual',
      oddsLabel: 'Manual',
      statsError: '',
      unlockOverride: false
    };
    blank.leagueName = manualForm.leagueName;
    blank.competitionCode = LEAGUE_PROFILES[manualForm.leagueName]?.code || 'CUSTOM';
    blank.date = selectedDate;
    blank.kickoff = '19:00';
    blank.homeTeam = { id: Date.now(), name: manualForm.homeName.trim() || 'Local', logo: '' };
    blank.awayTeam = { id: Date.now() + 1, name: manualForm.awayName.trim() || 'Visitante', logo: '' };
    blank.quant.stadiumAltitude = Number(manualForm.stadiumAltitude) || 0;
    blank.quant.awayHomeAltitude = Number(manualForm.awayHomeAltitude) || 0;
    setFixtures((prev) => [blank, ...prev]);
    setActiveMatch(blank);
    setMatchDetailsNotice('Partido manual creado. Ajusta las estadísticas y cuotas en el panel.');
    setShowManualModal(false);
  };

  // Helpers de edición y Data Provenance
  const updateNested = (section, field, value) => {
    setActiveMatch((prev) => {
      const prevProv = prev.dataProvenance || {
        statsStatus: prev.isDemo ? 'demo' : 'manual',
        statsLabel: prev.isDemo ? 'Demo' : 'Manual',
        oddsStatus: prev.isDemo ? 'demo' : 'manual',
        oddsLabel: prev.isDemo ? 'Demo' : 'Manual',
        statsError: '',
        unlockOverride: false
      };
      const nextProv = {
        ...prevProv,
        oddsSources: {
          h2h: prevProv.oddsSources?.h2h ?? Boolean(prev.isDemo),
          totals: prevProv.oddsSources?.totals ?? Boolean(prev.isDemo),
          btts: prevProv.oddsSources?.btts ?? Boolean(prev.isDemo),
          corners: prevProv.oddsSources?.corners ?? Boolean(prev.isDemo),
          cards: prevProv.oddsSources?.cards ?? Boolean(prev.isDemo)
        }
      };
      if (section === 'step1' || section === 'step2') {
        nextProv.statsStatus = 'manual';
        nextProv.statsLabel = 'Manual';
        nextProv.statsError = '';
        nextProv.unlockOverride = false;
      } else if (section === 'step4') {
        nextProv.cornersDataReal = true;
      } else if (section === 'step5') {
        nextProv.cardsDataReal = true;
      } else if (section === 'odds') {
        nextProv.oddsStatus = 'manual';
        nextProv.oddsLabel = 'Manual';
        if (['homeWin', 'draw', 'awayWin'].includes(field)) nextProv.oddsSources.h2h = true;
        if (['over25', 'under25'].includes(field)) nextProv.oddsSources.totals = true;
        if (['bttsYes', 'bttsNo'].includes(field)) nextProv.oddsSources.btts = true;
        if (['over95Corners', 'under95Corners'].includes(field)) nextProv.oddsSources.corners = true;
        if (['over45Cards', 'under45Cards'].includes(field)) nextProv.oddsSources.cards = true;
      }
      return {
        ...prev,
        dataProvenance: nextProv,
        [section]: { ...prev[section], [field]: value }
      };
    });
  };

  const handleMarkStatsVerified = () => {
    setActiveMatch((prev) => ({
      ...prev,
      dataProvenance: {
        ...(prev.dataProvenance || {}),
        statsStatus: 'manual',
        statsLabel: 'Manual (Verificado)',
        statsError: '',
        unlockOverride: false
      }
    }));
  };

  const handleUnlockUnderRisk = () => {
    setActiveMatch((prev) => ({
      ...prev,
      dataProvenance: {
        ...(prev.dataProvenance || {}),
        unlockOverride: true
      }
    }));
  };

  const provenance = activeMatch.dataProvenance || {
    statsStatus: activeMatch.isDemo ? 'demo' : 'manual',
    statsLabel: activeMatch.isDemo ? 'Demo' : 'Manual',
    oddsStatus: activeMatch.isDemo ? 'demo' : 'manual',
    oddsLabel: activeMatch.isDemo ? 'Demo' : 'Manual',
    statsError: '',
    unlockOverride: false
  };
  const isFallbackStats = provenance.statsStatus === 'api_fallback';
  const isSafeModeLocked = isFallbackStats && !provenance.unlockOverride;

  const updateLineup = (field, value) => {
    setActiveMatch((prev) => ({
      ...prev,
      step3: {
        ...prev.step3,
        lineups: { ...prev.step3.lineups, [field]: value }
      }
    }));
  };

  const handleAddAbsence = (e) => {
    e.preventDefault();
    if (!newAbsence.player.trim()) return;
    setActiveMatch((prev) => ({
      ...prev,
      step3: {
        ...prev.step3,
        absences: [
          ...prev.step3.absences,
          { ...newAbsence, id: `abs-${Date.now()}`, player: newAbsence.player.trim() }
        ]
      }
    }));
    setNewAbsence({ team: 'home', player: '', position: 'Delantero', reason: '', impactAtk: 10, impactDef: 0 });
  };

  const removeAbsence = (id) => {
    setActiveMatch((prev) => ({
      ...prev,
      step3: { ...prev.step3, absences: prev.step3.absences.filter((a) => a.id !== id) }
    }));
  };

  const toggleCounterFilter = (id) => {
    setActiveMatch((prev) => ({
      ...prev,
      step6: {
        ...prev.step6,
        filters: prev.step6.filters.map((f) => (f.id === id ? { ...f, active: !f.active } : f))
      }
    }));
  };

  const handleAddCustomCounter = (e) => {
    e.preventDefault();
    if (!newCounterText.trim()) return;
    setActiveMatch((prev) => ({
      ...prev,
      step6: {
        ...prev.step6,
        filters: [
          ...prev.step6.filters,
          {
            id: `cf-${Date.now()}`,
            label: newCounterText.trim(),
            desc: 'Bandera roja táctica añadida por el analista.',
            active: true,
            affects: ['over25', 'homeWin'],
            multHome: 0.90,
            multAway: 0.92
          }
        ]
      }
    }));
    setNewCounterText('');
  };

  // ==========================================================================
  // MOTOR CUANTITATIVO INTEGRAL
  // ==========================================================================
  const engine = useMemo(() => {
    const { quant, step1, step2, step3, step4, step5, step6, odds } = activeMatch;
    const lp = profileParams;

    const wRec = Math.max(0, Math.min(1, quant.recencyWeight / 100));
    const homePPG = step1.homePJ > 0 ? (step1.homePG * 3 + step1.homePE) / step1.homePJ : 0;
    const awayPPG = step1.awayPJ > 0 ? (step1.awayPG * 3 + step1.awayPE) / step1.awayPJ : 0;
    const homeWinPct = step1.homePJ > 0 ? (step1.homePG / step1.homePJ) * 100 : 0;
    const awayWinPct = step1.awayPJ > 0 ? (step1.awayPG / step1.awayPJ) * 100 : 0;

    const blendedHomeAtk = (step2.homeXGF * 0.65 + step1.homeGF * 0.35) * (1 - wRec) + step1.homeRecentGF * wRec;
    const blendedHomeDef = (step2.homeXGA * 0.65 + step1.homeGA * 0.35) * (1 - wRec) + step1.homeRecentGA * wRec;
    const blendedAwayAtk = (step2.awayXGF * 0.65 + step1.awayGF * 0.35) * (1 - wRec) + step1.awayRecentGF * wRec;
    const blendedAwayDef = (step2.awayXGA * 0.65 + step1.awayGA * 0.35) * (1 - wRec) + step1.awayRecentGA * wRec;

    let lambdaH = ((blendedHomeAtk + blendedAwayDef) / 2) * (lp.homeAdvantage / 1.1);
    let lambdaA = ((blendedAwayAtk + blendedHomeDef) / 2) / (lp.homeAdvantage / 1.1);

    const eloDiff = quant.homeElo - quant.awayElo;
    const eloMult = Math.pow(10, eloDiff / 1400);
    lambdaH *= eloMult * quant.homeSoS;
    lambdaA *= (1 / eloMult) * quant.awaySoS;

    lambdaA *= Math.max(0.86, Math.min(1.14, 1 - step2.homeGKPrevented * 0.025));
    lambdaH *= Math.max(0.86, Math.min(1.14, 1 - step2.awayGKPrevented * 0.025));

    const deltaAltitude = Math.max(0, quant.stadiumAltitude - quant.awayHomeAltitude);
    const highAltitudeShock = quant.stadiumAltitude >= 2200 && quant.awayHomeAltitude <= 1000;
    let altBoostH = 1.0;
    let altPenA = 1.0;
    let altCornerMod = 1.0;
    let altCardMod = 1.0;

    if (highAltitudeShock) {
      const severity = Math.min(1, deltaAltitude / 2600) * lp.altitudeSensitivity;
      altBoostH = 1 + 0.11 * severity;
      altPenA = 1 - 0.14 * severity;
      altCornerMod = 1 + 0.06 * severity;
      altCardMod = 1 + 0.08 * severity;
    }

    const restDiff = quant.homeRestDays - quant.awayRestDays;
    const restMultH = restDiff >= 2 ? 1.04 : restDiff <= -2 ? 0.96 : 1.0;
    const restMultA = restDiff <= -2 ? 1.04 : restDiff >= 2 ? 0.96 : 1.0;
    const cupMultH = quant.homeMidweekCup ? 0.95 : 1.0;
    const cupMultA = quant.awayMidweekCup ? 0.94 : 1.0;

    lambdaH *= altBoostH * restMultH * cupMultH;
    lambdaA *= altPenA * restMultA * cupMultA;

    const homeAtkPen = Math.min(40, step3.absences.filter((a) => a.team === 'home').reduce((s, a) => s + Number(a.impactAtk || 0), 0));
    const homeDefPen = Math.min(35, step3.absences.filter((a) => a.team === 'home').reduce((s, a) => s + Number(a.impactDef || 0), 0));
    const awayAtkPen = Math.min(40, step3.absences.filter((a) => a.team === 'away').reduce((s, a) => s + Number(a.impactAtk || 0), 0));
    const awayDefPen = Math.min(35, step3.absences.filter((a) => a.team === 'away').reduce((s, a) => s + Number(a.impactDef || 0), 0));

    lambdaH *= (1 - homeAtkPen / 100) * (1 + awayDefPen / 100);
    lambdaA *= (1 - awayAtkPen / 100) * (1 + homeDefPen / 100);

    const lu = step3.lineups;
    const homeLineupAtkMult =
      (0.75 + (lu.homeStarterStrength / 100) * 0.25) *
      (1 - lu.homeRotated * 0.018) *
      (lu.homeKeyPlaymaker ? 1.0 : 0.90);
    const homeLineupDefPenalty = (lu.homeKeyGK ? 1.0 : 1.09) * (lu.homeKeyCB ? 1.0 : 1.07);

    const awayLineupAtkMult =
      (0.75 + (lu.awayStarterStrength / 100) * 0.25) *
      (1 - lu.awayRotated * 0.018) *
      (lu.awayKeyPlaymaker ? 1.0 : 0.90);
    const awayLineupDefPenalty = (lu.awayKeyGK ? 1.0 : 1.09) * (lu.awayKeyCB ? 1.0 : 1.07);

    lambdaH *= homeLineupAtkMult * awayLineupDefPenalty;
    lambdaA *= awayLineupAtkMult * homeLineupDefPenalty;

    const contradicted = new Map();
    step6.filters
      .filter((f) => f.active)
      .forEach((f) => {
        lambdaH *= f.multHome;
        lambdaA *= f.multAway;
        (f.affects || []).forEach((mk) => contradicted.set(mk, f.label));
      });

    lambdaH = Math.max(0.22, Number(lambdaH.toFixed(2)));
    lambdaA = Math.max(0.22, Number(lambdaA.toFixed(2)));

    const matrix = buildDixonColesMatrix(lambdaH, lambdaA, lp.rho);
    let pH = 0, pD = 0, pA = 0, pO25 = 0, pBTTS = 0;

    for (let h = 0; h <= 6; h++) {
      for (let a = 0; a <= 6; a++) {
        const p = matrix[h][a].probPct;
        if (h > a) pH += p;
        else if (h === a) pD += p;
        else pA += p;
        if (h + a >= 3) pO25 += p;
        if (h >= 1 && a >= 1) pBTTS += p;
      }
    }

    const expCorners =
      (((step4.homeCornersFor + step4.awayCornersAgainst) / 2) +
        ((step4.awayCornersFor + step4.homeCornersAgainst) / 2)) *
      step4.matchPace *
      altCornerMod;
    const varCorners = expCorners + (expCorners * expCorners) / lp.r_corners;
    const overdispCorners = varCorners / (expCorners || 1);

    const cornerLines = [8.5, 9.5, 10.5].map((line) => ({
      line,
      nbOver: Number(negBinomOverProb(line, expCorners, lp.r_corners).toFixed(1)),
      poisOver: Number(poissonOverProb(line, expCorners).toFixed(1))
    }));
    const pO95C = cornerLines[1].nbOver;

    const expCards =
      (step5.refereeYellowsAvg * 0.52 + (step5.homeCardsAvg + step5.awayCardsAvg) * 0.48) *
      step5.rivalryMultiplier *
      altCardMod;
    const varCards = expCards + (expCards * expCards) / lp.r_cards;
    const overdispCards = varCards / (expCards || 1);

    const cardLines = [3.5, 4.5, 5.5].map((line) => ({
      line,
      nbOver: Number(negBinomOverProb(line, expCards, lp.r_cards).toFixed(1)),
      poisOver: Number(poissonOverProb(line, expCards).toFixed(1))
    }));
    const pO45K = cardLines[1].nbOver;

    const dv1X2 = devigOdds([odds.homeWin, odds.draw, odds.awayWin]);
    const dvOU25 = devigOdds([odds.over25, odds.under25]);
    const dvBTTS = devigOdds([odds.bttsYes, odds.bttsNo]);
    const dvCorners = devigOdds([odds.over95Corners, odds.under95Corners]);
    const dvCards = devigOdds([odds.over45Cards, odds.under45Cards]);

    const eloDiffNorm = eloDiff / 200;
    const altitudeFeature = highAltitudeShock ? Math.min(1, deltaAltitude / 2600) : 0;
    const lineupRotFeature = ((lu.homeStarterStrength - lu.awayStarterStrength) / 100) + ((lu.awayRotated - lu.homeRotated) * 0.04);
    const formFeature = (step1.homeRecentGF - step1.homeRecentGA) - (step1.awayRecentGF - step1.awayRecentGA);
    const refFeature = (step5.refereeYellowsAvg - lp.leagueAvgCards) / 3;

    const applyML = (baseProbPct, fairMarketPct, directionSign = 1) => {
      const features = [
        logit(baseProbPct / 100),
        logit(fairMarketPct / 100),
        eloDiffNorm * directionSign,
        altitudeFeature * directionSign,
        lineupRotFeature * directionSign,
        (formFeature / 3) * directionSign,
        refFeature
      ];
      const mlProbPct = Number((mlModel.predictML(features) * 100).toFixed(1));
      return { mlProbPct, features };
    };

    const prov = activeMatch.dataProvenance || {};
    const isDemoOrManual = Boolean(activeMatch.isDemo) || prov.statsStatus === 'manual';
    const oddsSources = prov.oddsSources || {
      h2h: isDemoOrManual || prov.oddsStatus === 'api_real' || prov.oddsStatus === 'manual',
      totals: isDemoOrManual || prov.oddsStatus === 'api_real' || prov.oddsStatus === 'manual',
      btts: isDemoOrManual,
      corners: isDemoOrManual,
      cards: isDemoOrManual
    };
    const cornersDataReal = isDemoOrManual || Boolean(prov.cornersDataReal);
    const cardsDataReal = isDemoOrManual || Boolean(prov.cardsDataReal);

    const rawMarkets = [
      { key: 'homeWin', label: `Victoria ${activeMatch.homeTeam.name} (1)`, group: '1X2', oddsGroup: 'h2h', baseProb: pH, odd: odds.homeWin, fairMarket: dv1X2.fairPcts[0], vig: dv1X2.vigPct, sign: 1 },
      { key: 'draw', label: 'Empate (X)', group: '1X2', oddsGroup: 'h2h', baseProb: pD, odd: odds.draw, fairMarket: dv1X2.fairPcts[1], vig: dv1X2.vigPct, sign: 0 },
      { key: 'awayWin', label: `Victoria ${activeMatch.awayTeam.name} (2)`, group: '1X2', oddsGroup: 'h2h', baseProb: pA, odd: odds.awayWin, fairMarket: dv1X2.fairPcts[2], vig: dv1X2.vigPct, sign: -1 },
      { key: 'over25', label: 'Más de 2.5 Goles', group: 'Goles', oddsGroup: 'totals', baseProb: pO25, odd: odds.over25, fairMarket: dvOU25.fairPcts[0], vig: dvOU25.vigPct, sign: 0.2 },
      { key: 'under25', label: 'Menos de 2.5 Goles', group: 'Goles', oddsGroup: 'totals', baseProb: 100 - pO25, odd: odds.under25, fairMarket: dvOU25.fairPcts[1], vig: dvOU25.vigPct, sign: -0.2 },
      { key: 'bttsYes', label: 'Ambos Marcan (Sí)', group: 'Goles', oddsGroup: 'btts', baseProb: pBTTS, odd: odds.bttsYes, fairMarket: dvBTTS.fairPcts[0], vig: dvBTTS.vigPct, sign: 0.1 },
      { key: 'bttsNo', label: 'Ambos Marcan (No)', group: 'Goles', oddsGroup: 'btts', baseProb: 100 - pBTTS, odd: odds.bttsNo, fairMarket: dvBTTS.fairPcts[1], vig: dvBTTS.vigPct, sign: -0.1 },
      { key: 'over95Corners', label: 'Más de 9.5 Córners (NB)', group: 'Córners', oddsGroup: 'corners', baseProb: pO95C, odd: odds.over95Corners, fairMarket: dvCorners.fairPcts[0], vig: dvCorners.vigPct, sign: 0.1 },
      { key: 'under95Corners', label: 'Menos de 9.5 Córners (NB)', group: 'Córners', oddsGroup: 'corners', baseProb: 100 - pO95C, odd: odds.under95Corners, fairMarket: dvCorners.fairPcts[1], vig: dvCorners.vigPct, sign: -0.1 },
      { key: 'over45Cards', label: 'Más de 4.5 Tarjetas (NB)', group: 'Tarjetas', oddsGroup: 'cards', baseProb: pO45K, odd: odds.over45Cards, fairMarket: dvCards.fairPcts[0], vig: dvCards.vigPct, sign: 0 },
      { key: 'under45Cards', label: 'Menos de 4.5 Tarjetas (NB)', group: 'Tarjetas', oddsGroup: 'cards', baseProb: 100 - pO45K, odd: odds.under45Cards, fairMarket: dvCards.fairPcts[1], vig: dvCards.vigPct, sign: 0 }
    ];

    const markets = rawMarkets.map((m) => {
      const baseP = Number(m.baseProb.toFixed(1));
      const { mlProbPct, features } = applyML(baseP, m.fairMarket, m.sign);
      const modelProb = useHybridML ? mlProbPct : baseP;
      const hasRealOdds = Boolean(oddsSources[m.oddsGroup]);
      const hasRealStats =
        m.group === 'Córners'
          ? cornersDataReal
          : m.group === 'Tarjetas'
          ? cardsDataReal
          : true;

      // Anclaje con probabilidad de mercado limpia (65% Modelo / 35% De-Vig) solo cuando la cuota es Real
      const isMarketAnchored = hasRealOdds && m.fairMarket > 0 && m.fairMarket < 100;
      const activeProb = isMarketAnchored
        ? Number((modelProb * 0.65 + m.fairMarket * 0.35).toFixed(1))
        : modelProb;
      const mlDelta = Number((mlProbPct - baseP).toFixed(1));
      const calc = computeEVAndKelly(activeProb, m.odd, activeProfile.kellyFraction, activeProfile.maxStakePct);
      const risk = computeRiskMetrics(activeProb, m.odd, activeProfile.kellyFraction, activeProfile.maxStakePct);
      const contraReason = contradicted.get(m.key) || null;

      let unverifiedBlockReason = null;
      if (!hasRealStats && !hasRealOdds) {
        unverifiedBlockReason = `Bloqueado: ${m.group} usa promedios y cuotas estimadas. Edita el paso correspondiente y la cuota real para evaluar +EV.`;
      } else if (!hasRealStats) {
        unverifiedBlockReason = `Bloqueado: ${m.group} usa promedios base genéricos (no vienen en API gratis). Ingresa datos reales en el paso correspondiente.`;
      } else if (!hasRealOdds) {
        unverifiedBlockReason = `Bloqueado: cuota estimada (@${m.odd.toFixed(2)}). Ingresa o sincroniza una cuota real para evaluar +EV.`;
      }

      const bestLineInfo = prov.bestLines?.[m.key] || null;
      const enriched = {
        ...m,
        baseProb: baseP,
        mlProb: mlProbPct,
        modelProb,
        prob: activeProb,
        hasRealOdds,
        hasRealStats,
        isMarketAnchored,
        unverifiedBlockReason,
        bestBookie: bestLineInfo?.bookie || null,
        bestOdd: bestLineInfo?.odd || null,
        extraEvPct: bestLineInfo?.extraEvPct || 0,
        mlDelta,
        features,
        ...calc,
        ...risk,
        contraReason
      };

      const { verdict, reason } = classifyMarketByProfile(enriched, activeProfile);

      return {
        ...enriched,
        verdict,
        reason
      };
    });

    // Mercados derivados exactos desde matriz Dixon-Coles (1X, X2, DNB, O/U 1.5, O/U 3.5)
    const rawDerived = buildDerivedDixonColesMarkets(
      matrix,
      activeMatch,
      odds,
      dv1X2,
      dvOU25,
      oddsSources,
      prov.bestLines || {}
    );
    const derivedMarkets = rawDerived.map((dm) => {
      const baseP = Number(dm.baseProb.toFixed(1));
      const { mlProbPct, features } = applyML(baseP, dm.fairMarket, dm.sign);
      const modelProb = useHybridML ? mlProbPct : baseP;
      const hasRealOdds = Boolean(dm.hasRealOddsOverride);
      const isMarketAnchored = hasRealOdds && dm.fairMarket > 0 && dm.fairMarket < 100;
      const activeProb = isMarketAnchored
        ? Number((modelProb * 0.65 + dm.fairMarket * 0.35).toFixed(1))
        : modelProb;
      const calc = computeEVAndKelly(activeProb, dm.odd, activeProfile.kellyFraction, activeProfile.maxStakePct);
      const risk = computeRiskMetrics(activeProb, dm.odd, activeProfile.kellyFraction, activeProfile.maxStakePct);
      const bestLineInfo = prov.bestLines?.[dm.key] || null;
      return {
        ...dm,
        baseProb: baseP,
        mlProb: mlProbPct,
        modelProb,
        prob: activeProb,
        hasRealOdds,
        hasRealStats: true,
        isMarketAnchored,
        unverifiedBlockReason: hasRealOdds ? null : 'Sin cuota real base.',
        contraReason: null,
        bestBookie: bestLineInfo?.bookie || null,
        bestOdd: bestLineInfo?.odd || null,
        extraEvPct: bestLineInfo?.extraEvPct || 0,
        features,
        ...calc,
        ...risk
      };
    });

    // Ranking ajustado por riesgo (función objetivo G + Sharpe S)
    const recommendedRaw = markets
      .filter((m) => m.verdict === 'recommended')
      .sort((a, b) => b.objectiveScore - a.objectiveScore);

    // Asignación óptima de capital diario (Mochila / Budget Constraint)
    const dailyBudget = allocateDailyBudget(
      recommendedRaw,
      activeProfile.maxDailyExposurePct,
      activeProfile.maxStakePct
    );

    const longshots = markets
      .filter((m) => m.verdict === 'longshot')
      .sort((a, b) => b.objectiveScore - a.objectiveScore);

    const mostProbable = getMostProbableScenario(markets);

    return {
      homePPG: homePPG.toFixed(2),
      awayPPG: awayPPG.toFixed(2),
      homeWinPct: homeWinPct.toFixed(0),
      awayWinPct: awayWinPct.toFixed(0),
      deltaAltitude,
      highAltitudeShock,
      lambdaH,
      lambdaA,
      matrix,
      expCorners: expCorners.toFixed(1),
      varCorners: varCorners.toFixed(1),
      overdispCorners: overdispCorners.toFixed(2),
      cornerLines,
      expCards: expCards.toFixed(1),
      varCards: varCards.toFixed(1),
      overdispCards: overdispCards.toFixed(2),
      cardLines,
      markets,
      derivedMarkets,
      mostProbable,
      dailyBudget,
      recommended: dailyBudget.picks,
      longshots,
      caution: markets.filter((m) => m.verdict === 'caution').sort((a, b) => b.objectiveScore - a.objectiveScore),
      avoid: markets.filter((m) => m.verdict === 'avoid').sort((a, b) => a.evPct - b.evPct)
    };
  }, [activeMatch, profileParams, mlModel, useHybridML, activeProfile]);

  // Sincronizar cada partido analizado (con mercados principales + derivados DC) en el Pool de Combinadas
  useEffect(() => {
    const prov = activeMatch.dataProvenance || {};
    const safeLocked = prov.statsStatus === 'api_fallback' && !prov.unlockOverride;
    const entry = {
      matchId: activeMatch.id,
      matchLabel: `${activeMatch.homeTeam.name} vs ${activeMatch.awayTeam.name}`,
      leagueName: activeMatch.leagueName,
      date: activeMatch.date,
      isSafeModeLocked: safeLocked,
      markets: engine.markets,
      derivedMarkets: engine.derivedMarkets
    };

    setParlayPool((prev) => {
      const idx = prev.findIndex((p) => p.matchId === entry.matchId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = entry;
        return next;
      }
      return [entry, ...prev].slice(0, 16);
    });

    if (!safeLocked) {
      setSelectedParlayMatchIds((prev) =>
        prev.includes(entry.matchId) ? prev : [...prev, entry.matchId]
      );
    }
  }, [activeMatch, engine.markets, engine.derivedMarkets]);

  // Exposición actual por partido y tickets pendientes para Monte Carlo / Anti-concentración
  const existingMatchExposureMap = useMemo(() => {
    const map = {};
    bets
      .filter((b) => b.status === 'pending' && bankroll > 0)
      .forEach((b) => {
        const pct = (Number(b.stakeAmount || 0) / bankroll) * 100;
        map[b.match] = (map[b.match] || 0) + pct;
      });
    return map;
  }, [bets, bankroll]);

  const pendingTicketsForMonteCarlo = useMemo(
    () =>
      bets
        .filter((b) => b.status === 'pending' && bankroll > 0)
        .map((b) => ({
          probPct: Number(b.modelProb || 50),
          odd: Number(b.odd || 1.9),
          stakePct: Number(((Number(b.stakeAmount || 0) / bankroll) * 100).toFixed(2))
        })),
    [bets, bankroll]
  );

  // Escáner Automático de Jornada: analiza en lote los partidos cargados y llena el Pool de Combinadas
  const handleScanMatchday = async () => {
    if (scanState.running) return;
    const targets = filteredFixtures.slice(0, 8);
    if (targets.length === 0) return;

    setScanState({
      running: true,
      done: 0,
      total: targets.length,
      message: `Iniciando escaneo de ${targets.length} partidos (usando caché del servidor)...`
    });

    for (let i = 0; i < targets.length; i++) {
      const fix = targets[i];
      setScanState({
        running: true,
        done: i,
        total: targets.length,
        message: `Analizando ${fix.homeTeam.name} vs ${fix.awayTeam.name} (${i + 1}/${targets.length})...`
      });
      await handleSelectFixture(fix);
      if (!fix.isDemo && i < targets.length - 1) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    setScanState({
      running: false,
      done: targets.length,
      total: targets.length,
      message: `Jornada escaneada: ${targets.length} partidos sincronizados en el Pool de Combinadas.`
    });
  };

  // Liquidación automática de apuestas pendientes consultando resultados reales en football-data.org
  const handleAutoSettleBets = async () => {
    const pending = bets.filter((b) => b.status === 'pending');
    if (pending.length === 0) {
      setSavedToast('No hay apuestas pendientes por liquidar.');
      setTimeout(() => setSavedToast(''), 2500);
      return;
    }
    if (!isDualLive) {
      setSavedToast('Conecta football-data.org en Ajustes API para liquidación automática.');
      setTimeout(() => setSavedToast(''), 3000);
      return;
    }

    setSettlingBets(true);
    try {
      const uniqueDates = Array.from(new Set(pending.map((b) => b.date).filter(Boolean))).slice(0, 5);
      const finishedMatches = [];
      for (const dt of uniqueDates) {
        try {
          const nextDt = addDaysToIsoDate(dt, 1);
          const { data } = await fetchFootballData(
            `/matches?dateFrom=${dt}&dateTo=${nextDt}`,
            `fd_settle_${dt}`
          );
          (data?.matches || [])
            .filter((m) => m.status === 'FINISHED' && m.score?.fullTime?.home != null)
            .forEach((m) => finishedMatches.push(m));
        } catch {
          // continuar con otras fechas
        }
      }

      const evalLegResult = (matchLabel, marketLabel) => {
        const parts = String(matchLabel || '').split(' vs ');
        if (parts.length !== 2) return null;
        const found = finishedMatches.find(
          (m) =>
            (fuzzyTeamMatch(m.homeTeam?.name, parts[0]) || fuzzyTeamMatch(m.homeTeam?.shortName, parts[0])) &&
            (fuzzyTeamMatch(m.awayTeam?.name, parts[1]) || fuzzyTeamMatch(m.awayTeam?.shortName, parts[1]))
        );
        if (!found) return null;
        const hg = Number(found.score.fullTime.home);
        const ag = Number(found.score.fullTime.away);
        const tot = hg + ag;
        const ml = String(marketLabel || '').toLowerCase();

        if (ml.includes('(1x)')) return hg >= ag ? 'won' : 'lost';
        if (ml.includes('(x2)')) return ag >= hg ? 'won' : 'lost';
        if (ml.includes('(dnb)')) {
          if (hg === ag) return null; // push
          return ml.includes(parts[0].toLowerCase()) ? (hg > ag ? 'won' : 'lost') : (ag > hg ? 'won' : 'lost');
        }
        if (ml.includes('(1)')) return hg > ag ? 'won' : 'lost';
        if (ml.includes('empate (x)')) return hg === ag ? 'won' : 'lost';
        if (ml.includes('(2)')) return ag > hg ? 'won' : 'lost';
        if (ml.includes('más de 2.5')) return tot >= 3 ? 'won' : 'lost';
        if (ml.includes('menos de 2.5')) return tot <= 2 ? 'won' : 'lost';
        if (ml.includes('más de 1.5')) return tot >= 2 ? 'won' : 'lost';
        if (ml.includes('menos de 1.5')) return tot <= 1 ? 'won' : 'lost';
        if (ml.includes('más de 3.5')) return tot >= 4 ? 'won' : 'lost';
        if (ml.includes('menos de 3.5')) return tot <= 3 ? 'won' : 'lost';
        if (ml.includes('ambos marcan (sí)')) return hg >= 1 && ag >= 1 ? 'won' : 'lost';
        if (ml.includes('ambos marcan (no)')) return hg === 0 || ag === 0 ? 'won' : 'lost';
        return null;
      };

      let settledCount = 0;
      setBets((prev) =>
        prev.map((b) => {
          if (b.status !== 'pending') return b;
          if (String(b.match).startsWith('Combinada')) {
            const rawLegs = String(b.market || '').split(' + ');
            const outcomes = rawLegs.map((seg) => {
              const [mLabel, mkt] = seg.split(': ');
              return evalLegResult(mLabel, mkt);
            });
            if (outcomes.includes('lost')) {
              settledCount += 1;
              return { ...b, status: 'lost' };
            }
            if (outcomes.length > 0 && outcomes.every((o) => o === 'won')) {
              settledCount += 1;
              return { ...b, status: 'won' };
            }
            return b;
          }
          const res = evalLegResult(b.match, b.market);
          if (res) {
            settledCount += 1;
            return { ...b, status: res };
          }
          return b;
        })
      );

      setSavedToast(
        settledCount > 0
          ? `Liquidación completada: ${settledCount} apuesta(s) cerradas automáticamente.`
          : 'No se encontraron partidos finalizados nuevos para liquidar.'
      );
      setTimeout(() => setSavedToast(''), 3500);
    } finally {
      setSettlingBets(false);
    }
  };

  // ==========================================================================
  // BITÁCORA Y FORMATO MONETARIO
  // ==========================================================================
  const formatMoney = (amount) => {
    if (currency === 'COP') return `$${Math.round(amount).toLocaleString('es-CO')} COP`;
    return `$${amount.toFixed(2)} USD`;
  };

  const handleSaveToTracker = (market) => {
    const finalStakePct = market.allocatedStakePct ?? market.stakePct;
    const stakeAmount = (bankroll * Math.max(0.25, finalStakePct)) / 100;
    const entry = {
      id: `bet-${Date.now()}`,
      date: activeMatch.date,
      match: `${activeMatch.homeTeam.name} vs ${activeMatch.awayTeam.name}`,
      league: activeMatch.leagueName,
      market: market.label,
      odd: market.odd,
      closingOdd: market.odd,
      modelProb: market.prob,
      evPct: market.evPct,
      features: market.features,
      stakeAmount: Number(stakeAmount.toFixed(2)),
      currency,
      status: 'pending'
    };
    setBets((prev) => [entry, ...prev]);
    setSavedToast(`Registrado en Bitácora: ${market.label}`);
    setTimeout(() => setSavedToast(''), 2500);
  };

  const handleSaveParlayToTracker = (parlay) => {
    const stakeAmount = (bankroll * Math.max(0.25, parlay.stakePct)) / 100;
    const legsSummary = parlay.legs
      .map((l) => `${l.matchLabel}: ${l.marketLabel} (@${l.odd.toFixed(2)})`)
      .join(' + ');
    const entry = {
      id: `parlay-${Date.now()}`,
      date: parlay.legs[0]?.date || selectedDate,
      match: `Combinada (${parlay.legCount} patas)`,
      league: Array.from(new Set(parlay.legs.map((l) => l.leagueName))).join(' · '),
      market: legsSummary,
      odd: parlay.combinedOdd,
      closingOdd: parlay.combinedOdd,
      modelProb: parlay.jointProbPct,
      evPct: parlay.combinedEvPct,
      features: null,
      stakeAmount: Number(stakeAmount.toFixed(2)),
      currency,
      status: 'pending'
    };
    setBets((prev) => [entry, ...prev]);
    setSavedToast(`Combinada de ${parlay.legCount} patas guardada en Bitácora`);
    setTimeout(() => setSavedToast(''), 2500);
  };

  const updateBetStatus = (id, status) => {
    setBets((prev) => prev.map((b) => (b.id === id ? { ...b, status } : b)));
  };

  const updateBetClosingOdd = (id, val) => {
    setBets((prev) =>
      prev.map((b) => (b.id === id ? { ...b, closingOdd: Math.max(1.01, Number(val) || 1.01) } : b))
    );
  };

  const deleteBet = (id) => {
    setBets((prev) => prev.filter((b) => b.id !== id));
  };

  const trackerSummary = useMemo(() => {
    let staked = 0;
    let profit = 0;
    let wins = 0;
    let settled = 0;
    let clvSum = 0;

    bets.forEach((b) => {
      const clv = ((b.odd / (b.closingOdd || b.odd)) - 1) * 100;
      clvSum += clv;
      if (b.status === 'won') {
        staked += b.stakeAmount;
        profit += b.stakeAmount * (b.odd - 1);
        wins += 1;
        settled += 1;
      } else if (b.status === 'lost') {
        staked += b.stakeAmount;
        profit -= b.stakeAmount;
        settled += 1;
      }
    });

    return {
      total: bets.length,
      settled,
      winRate: settled ? ((wins / settled) * 100).toFixed(1) : '0.0',
      profit,
      roi: staked ? ((profit / staked) * 100).toFixed(2) : '0.00',
      avgClv: bets.length ? (clvSum / bets.length).toFixed(2) : '0.00'
    };
  }, [bets]);

  const filteredFixtures = useMemo(() => {
    return fixtures.filter((f) => {
      const lm =
        selectedLeague === 'all' ||
        String(f.leagueId) === String(selectedLeague) ||
        (f.competitionCode &&
          LEAGUES.find((l) => String(l.id) === String(selectedLeague))?.code === f.competitionCode);
      const q = searchQuery.trim().toLowerCase();
      const tm =
        !q ||
        f.homeTeam.name.toLowerCase().includes(q) ||
        f.awayTeam.name.toLowerCase().includes(q) ||
        f.leagueName.toLowerCase().includes(q);
      return lm && tm;
    });
  }, [fixtures, selectedLeague, searchQuery]);

  const handleCopyProxy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(CLOUDFLARE_PROXY_SNIPPET);
      setCopiedProxy(true);
      setTimeout(() => setCopiedProxy(false), 2000);
    }
  };

  // ==========================================================================
  // RENDERIZADO PRINCIPAL
  // ==========================================================================
  return (
    <div className="apple-theme min-h-screen antialiased">
      {/* HEADER DESKTOP — Capa funcional (Liquid Glass, oculto en móvil < 900px) */}
      <header className="apple-desktop-header sticky top-0 z-30 apple-glass">
        <div className="max-w-[1640px] mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 md:flex-initial">
            <div
              className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-fill)', color: '#ffffff' }}
            >
              <Activity className="w-4 h-4" />
            </div>
            <div className="leading-tight min-w-0 truncate">
              <span className="text-[14px] sm:text-[15px] font-semibold tracking-tight block truncate" style={{ color: 'var(--label)' }}>
                PitchMetrics Quant AI
              </span>
              <span
                className="hidden xl:inline-block text-[11px] font-medium"
                style={{ color: 'var(--label-2)' }}
              >
                Dixon-Coles · Binomial Negativa · Calibración ML
              </span>
            </div>
          </div>

          <nav aria-label="Navegación principal" className="apple-desktop-nav apple-segmented shrink-0">
            {[
              { id: 'engine', label: 'Analizador', icon: Sliders },
              { id: 'parlays', label: 'Combinadas', icon: Layers },
              { id: 'ml', label: 'ML & Backtesting', icon: Brain },
              { id: 'tracker', label: `Bitácora (${bets.length})`, icon: BookOpen }
            ].map((t) => {
              const Icon = t.icon;
              const active = mainTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMainTab(t.id)}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setUseHybridML((v) => !v)}
              className="hidden md:inline-flex apple-btn"
              style={{
                backgroundColor: useHybridML ? 'var(--green-tint)' : 'var(--fill-2)',
                color: useHybridML ? 'var(--green-text)' : 'var(--label-2)'
              }}
              title="Alternar entre Motor Híbrido (Estadístico + ML) y Estadístico Puro"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{useHybridML ? 'Híbrido ML' : 'Estadístico'}</span>
            </button>

            <div
              className="hidden lg:inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[12px] text-xs font-semibold"
              style={{
                backgroundColor: isLiveMode ? 'var(--green-tint)' : 'var(--fill-2)',
                color: isLiveMode ? 'var(--green-text)' : 'var(--label-2)'
              }}
            >
              {isLiveMode ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>{isDualLive ? 'Dual Live' : isApiFootballLive ? 'API-Football' : 'Demo'}</span>
            </div>

            <button
              type="button"
              aria-label="Configurar APIs"
              onClick={() => {
                setDraftConfig({ ...apiConfig });
                setApiTestMessage(null);
                setCacheMessage('');
                setShowSettingsModal(true);
              }}
              className="apple-btn apple-btn-prominent !px-3 sm:!px-4"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>APIs</span>
            </button>
          </div>
        </div>
      </header>

      {/* BOTÓN FLOTANTE DE AJUSTES API EN MÓVIL (< 900px) */}
      <button
        type="button"
        aria-label="Configurar APIs"
        onClick={() => {
          setDraftConfig({ ...apiConfig });
          setApiTestMessage(null);
          setCacheMessage('');
          setShowSettingsModal(true);
        }}
        className="apple-mobile-settings-btn"
      >
        <Settings className="w-5 h-5" />
      </button>

      {/* TAB BAR FLOTANTE MÓVIL — Liquid Glass (< 900px) */}
      <nav aria-label="Navegación móvil" className="apple-tabbar">
        {[
          { id: 'engine', label: 'Analizador', icon: Sliders },
          { id: 'parlays', label: 'Combinadas', icon: Layers },
          { id: 'ml', label: 'ML', icon: Brain },
          { id: 'tracker', label: `Bitácora (${bets.length})`, icon: BookOpen }
        ].map((t) => {
          const Icon = t.icon;
          const active = mainTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className="apple-tabbar-item"
              aria-current={active ? 'page' : undefined}
              onClick={() => setMainTab(t.id)}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      {savedToast && (
        <div
          role="status"
          className="fixed bottom-24 md:bottom-6 right-5 z-50 px-4 py-2.5 rounded-[14px] text-xs font-semibold shadow-lg flex items-center gap-2"
          style={{ backgroundColor: 'var(--green-text)', color: '#ffffff' }}
        >
          <CheckCircle2 className="w-4 h-4" />
          {savedToast}
        </div>
      )}

      {/* ====================================================================
          TAB 1: ANALIZADOR CUANTITATIVO
         ==================================================================== */}
      {mainTab === 'engine' && (
        <div className="max-w-[1640px] mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* SIDEBAR IZQUIERDO */}
          <aside className="min-w-0 w-full lg:col-span-3 bg-[#111113] rounded-xl border border-[#27272A] overflow-hidden lg:sticky lg:top-20">
            <div className="p-3 border-b border-[#27272A] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Encuentros ({filteredFixtures.length})
                </span>
                <button
                  onClick={() => setShowManualModal(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
                >
                  <Plus className="w-3.5 h-3.5" /> Partido Manual
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-2 py-1 text-xs font-mono bg-[#18181B] border border-[#27272A] rounded-md text-zinc-200 focus:outline-none focus:border-zinc-500"
                />
                <select
                  value={selectedLeague}
                  onChange={(e) => setSelectedLeague(e.target.value)}
                  className="px-2 py-1 text-xs bg-[#18181B] border border-[#27272A] rounded-md text-zinc-200 focus:outline-none"
                >
                  {LEAGUES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              {isDualLive && (
                <div className="apple-segmented w-full grid grid-cols-3">
                  {[
                    { days: 1, label: '1 día' },
                    { days: 3, label: '3 días' },
                    { days: 7, label: '7 días' }
                  ].map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      aria-pressed={dateRangeDays === opt.days}
                      onClick={() => setDateRangeDays(opt.days)}
                      className="!min-h-[28px] !text-[11px] !px-2 w-full"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2" />
                <input
                  type="text"
                  placeholder="Filtrar equipo..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#18181B] border border-[#27272A] rounded-md text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            <div className="max-h-[68vh] overflow-y-auto divide-y divide-[#27272A]/60">
              {loadingFixtures ? (
                <div className="p-8 flex flex-col items-center gap-2 text-zinc-500">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span className="text-xs">Cargando partidos...</span>
                </div>
              ) : fixturesError ? (
                <div className="p-4 text-xs text-rose-300 bg-rose-500/10 space-y-2">
                  <p>{fixturesError}</p>
                  <button
                    onClick={() => setShowSettingsModal(true)}
                    className="px-2.5 py-1 rounded bg-zinc-100 text-zinc-950 font-semibold text-[11px]"
                  >
                    Abrir Ajustes API
                  </button>
                </div>
              ) : filteredFixtures.length === 0 ? (
                <div className="p-6 text-center space-y-2.5">
                  <p className="text-xs text-zinc-500">
                    No hay partidos para esta fecha/filtro.
                  </p>
                  {isDualLive && dateRangeDays < 7 && (
                    <button
                      type="button"
                      onClick={() => setDateRangeDays(7)}
                      className="apple-btn apple-btn-tinted !min-h-[32px] !text-xs"
                    >
                      Ver próximos 7 días
                    </button>
                  )}
                </div>
              ) : (
                filteredFixtures.map((fix) => {
                  const selected = activeMatch.id === fix.id;
                  return (
                    <button
                      key={fix.id}
                      onClick={() => handleSelectFixture(fix)}
                      className={`w-full p-3 text-left transition-colors space-y-1.5 ${
                        selected ? 'bg-[#18181B] border-l-2 border-emerald-500' : 'hover:bg-[#18181B]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] text-zinc-500">
                        <span className="truncate">{fix.leagueName}</span>
                        <span className="font-mono tabular-nums flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {fix.kickoff}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-zinc-100 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Shield className="w-3 h-3 text-zinc-500 shrink-0" />
                          <span className="truncate">{fix.homeTeam.name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Shield className="w-3 h-3 text-zinc-500 shrink-0" />
                          <span className="truncate">{fix.awayTeam.name}</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* WORKSPACE ANALÍTICO */}
          <main className="min-w-0 w-full lg:col-span-9 space-y-5">
            {/* CABECERA DEL ENCUENTRO + PROCEDENCIA + BANKROLL */}
            <div className="bg-[#111113] rounded-xl border border-[#27272A] p-4 space-y-3">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                    <span className="font-medium text-zinc-200">{activeMatch.leagueName}</span>
                    <span>•</span>
                    <span className="font-mono tabular-nums">
                      {activeMatch.date} {activeMatch.kickoff}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#18181B] border border-[#27272A] text-[10px] font-mono text-zinc-300">
                      Perfil: {selectedProfileKey}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${
                        provenance.statsStatus === 'api_real'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : provenance.statsStatus === 'api_fallback'
                          ? 'bg-rose-500/10 border-rose-500/40 text-rose-400 font-semibold'
                          : provenance.statsStatus === 'manual'
                          ? 'bg-sky-500/10 border-sky-500/30 text-sky-400'
                          : 'bg-[#18181B] border-[#27272A] text-zinc-400'
                      }`}
                    >
                      Stats: {provenance.statsLabel}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${
                        provenance.oddsStatus === 'api_real'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : provenance.oddsStatus === 'manual'
                          ? 'bg-sky-500/10 border-sky-500/30 text-sky-400'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                      }`}
                    >
                      Cuotas: {provenance.oddsLabel}
                    </span>
                    {engine.highAltitudeShock && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-mono">
                        <Mountain className="w-3 h-3" /> +{engine.deltaAltitude}m ALTURA
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={activeMatch.homeTeam.name}
                      onChange={(e) =>
                        setActiveMatch((p) => ({ ...p, homeTeam: { ...p.homeTeam, name: e.target.value } }))
                      }
                      className="text-lg font-semibold text-white bg-transparent border-b border-transparent hover:border-zinc-700 focus:border-emerald-500 focus:outline-none w-44 sm:w-auto"
                    />
                    <span className="text-xs font-mono text-zinc-500">vs</span>
                    <input
                      type="text"
                      value={activeMatch.awayTeam.name}
                      onChange={(e) =>
                        setActiveMatch((p) => ({ ...p, awayTeam: { ...p.awayTeam, name: e.target.value } }))
                      }
                      className="text-lg font-semibold text-white bg-transparent border-b border-transparent hover:border-zinc-700 focus:border-emerald-500 focus:outline-none w-44 sm:w-auto"
                    />
                  </div>
                  {matchDetailsNotice && (
                    <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                      {loadingMatchDetails && <Loader2 className="w-3 h-3 animate-spin" />}
                      {matchDetailsNotice}
                    </p>
                  )}
                </div>

                {/* Controles Bankroll y Kelly */}
                <div className="flex flex-wrap items-center gap-2 bg-[#18181B] p-2 rounded-lg border border-[#27272A]">
                  <div className="flex items-center gap-1.5 px-1">
                    <Banknote className="w-4 h-4 text-zinc-400" />
                    <input
                      type="number"
                      value={bankroll}
                      onChange={(e) => setBankroll(Math.max(10, Number(e.target.value)))}
                      className="w-24 px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                    />
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="px-1.5 py-1 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-zinc-200"
                    >
                      <option value="COP">COP</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>

                  <div className="h-5 w-px bg-[#27272A]" />

                  <div className="flex items-center gap-1 text-[11px] text-zinc-400">
                    <span>Kelly:</span>
                    {[
                      { l: '1/8', v: 0.125 },
                      { l: '1/4', v: 0.25 },
                      { l: '1/2', v: 0.5 }
                    ].map((k) => (
                      <button
                        key={k.l}
                        onClick={() => setKellyFraction(k.v)}
                        className={`px-2 py-0.5 rounded font-mono text-[11px] ${
                          kellyFraction === k.v
                            ? 'bg-zinc-100 text-zinc-950 font-semibold'
                            : 'bg-[#09090B] text-zinc-400 border border-[#27272A]'
                        }`}
                      >
                        {k.l}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 text-[11px] text-zinc-400">
                    <span>Tope:</span>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      max="10"
                      value={maxStakeCap}
                      onChange={(e) => setMaxStakeCap(Math.max(1, Number(e.target.value)))}
                      className="w-11 px-1.5 py-0.5 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                    />
                    <span>%</span>
                  </div>
                </div>
              </div>

              {/* Barra expandible de Calibración por Liga, Elo y Altura */}
              <div className="pt-2 border-t border-[#27272A]">
                <button
                  onClick={() => setShowCalibrationPanel((v) => !v)}
                  className="w-full flex items-center justify-between text-xs text-zinc-400 hover:text-zinc-200"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Sliders className="w-3.5 h-3.5" />
                    Calibración Empírica ({selectedProfileKey}) • Elo ({activeMatch.quant.homeElo} vs {activeMatch.quant.awayElo}) • Altura ({activeMatch.quant.stadiumAltitude}m)
                  </span>
                  {showCalibrationPanel ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showCalibrationPanel && (
                  <div className="mt-3 pt-3 border-t border-[#27272A] grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                    <div className="col-span-2">
                      <label className="block text-[10px] text-zinc-400 mb-1">Perfil de Liga</label>
                      <select
                        value={selectedProfileKey}
                        onChange={(e) => {
                          setSelectedProfileKey(e.target.value);
                          setProfileParams({ ...LEAGUE_PROFILES[e.target.value] });
                        }}
                        className="w-full px-2 py-1 text-xs bg-[#18181B] border border-[#27272A] rounded text-white"
                      >
                        {Object.keys(LEAGUE_PROFILES).map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Localía</label>
                      <input
                        type="number"
                        step="0.01"
                        value={profileParams.homeAdvantage}
                        onChange={(e) => setProfileParams((p) => ({ ...p, homeAdvantage: Number(e.target.value) }))}
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Dixon-Coles ρ</label>
                      <input
                        type="number"
                        step="0.01"
                        value={profileParams.rho}
                        onChange={(e) => setProfileParams((p) => ({ ...p, rho: Number(e.target.value) }))}
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">r Córners (NB)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={profileParams.r_corners}
                        onChange={(e) => setProfileParams((p) => ({ ...p, r_corners: Number(e.target.value) }))}
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">r Tarjetas (NB)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={profileParams.r_cards}
                        onChange={(e) => setProfileParams((p) => ({ ...p, r_cards: Number(e.target.value) }))}
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Elo L / V</label>
                      <div className="flex gap-1">
                        <input
                          type="number"
                          value={activeMatch.quant.homeElo}
                          onChange={(e) => updateNested('quant', 'homeElo', Number(e.target.value))}
                          className="w-1/2 px-1 py-1 text-[11px] font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                        />
                        <input
                          type="number"
                          value={activeMatch.quant.awayElo}
                          onChange={(e) => updateNested('quant', 'awayElo', Number(e.target.value))}
                          className="w-1/2 px-1 py-1 text-[11px] font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">Altura Est. (m)</label>
                      <input
                        type="number"
                        value={activeMatch.quant.stadiumAltitude}
                        onChange={(e) => updateNested('quant', 'stadiumAltitude', Number(e.target.value))}
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* BANNER ROJO DE ALERTA: DATOS ESTIMADOS / SIN ESTADÍSTICAS REALES */}
            {isFallbackStats && (
              <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-300">
                      Datos estimados / Sin estadísticas reales de API
                    </h3>
                    <p className="text-xs text-zinc-200 leading-relaxed">
                      La API no devolvió estadísticas reales de estos equipos. Mezclar cuotas reales con valores de relleno fabrica señales <strong>+EV falsas</strong>.
                    </p>
                    {provenance.statsError && (
                      <p className="text-[11px] font-mono text-rose-300/90 bg-rose-950/50 border border-rose-500/20 rounded px-2 py-1">
                        Motivo: {provenance.statsError}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => setActiveStep(1)}
                    className="px-3 py-1.5 rounded-md text-xs font-semibold bg-zinc-100 text-zinc-950 hover:bg-white transition-colors"
                  >
                    Ir al Paso 01
                  </button>
                  <button
                    onClick={handleMarkStatsVerified}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#18181B] border border-[#27272A] text-zinc-200 hover:border-zinc-500 transition-colors"
                  >
                    Marcar verificadas
                  </button>
                </div>
              </div>
            )}

            {/* SELECTOR DE PERFIL DE RIESGO + RESTRICCIONES DURAS + PRESUPUESTO DIARIO */}
            <section className="bg-[#111113] rounded-xl border border-[#27272A] p-4 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-sky-400" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-100">
                      Perfil de Riesgo y Optimización de Portafolio
                    </h3>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-400">
                    Prob ≥ {activeProfile.minProbPct}% · Cuota @{activeProfile.minOdd.toFixed(2)}–@{activeProfile.maxOdd.toFixed(2)} · EV ≥ +{activeProfile.minEvPct}% · Tope Diario {activeProfile.maxDailyExposurePct}%
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="apple-segmented">
                    {Object.values(RISK_PROFILES).map((prof) => (
                      <button
                        key={prof.id}
                        type="button"
                        aria-pressed={riskProfileKey === prof.id}
                        onClick={() => handleSelectRiskProfile(prof.id)}
                      >
                        <span>{prof.name.split(' ')[0]}</span>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAdvancedProfile((v) => !v)}
                    className="apple-btn apple-btn-secondary !min-h-[32px] !px-2.5 !text-[11px]"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Avanzado</span>
                    {showAdvancedProfile ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              {showAdvancedProfile && (
                <div className="pt-3 border-t border-[#27272A] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-1">Prob. Mín (%)</label>
                    <input
                      type="number"
                      min="5"
                      max="90"
                      step="1"
                      value={activeProfile.minProbPct}
                      onChange={(e) => setCustomProfileOverrides((p) => ({ ...p, minProbPct: Number(e.target.value) }))}
                      className="w-full px-2 py-1 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-1">Cuota Mín</label>
                    <input
                      type="number"
                      min="1.05"
                      max="10"
                      step="0.05"
                      value={activeProfile.minOdd}
                      onChange={(e) => setCustomProfileOverrides((p) => ({ ...p, minOdd: Number(e.target.value) }))}
                      className="w-full px-2 py-1 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-1">Cuota Máx</label>
                    <input
                      type="number"
                      min="1.20"
                      max="25"
                      step="0.10"
                      value={activeProfile.maxOdd}
                      onChange={(e) => setCustomProfileOverrides((p) => ({ ...p, maxOdd: Number(e.target.value) }))}
                      className="w-full px-2 py-1 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-1">EV Mín (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      step="0.5"
                      value={activeProfile.minEvPct}
                      onChange={(e) => setCustomProfileOverrides((p) => ({ ...p, minEvPct: Number(e.target.value) }))}
                      className="w-full px-2 py-1 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-1">Tope / Pick (%)</label>
                    <input
                      type="number"
                      min="0.5"
                      max="10"
                      step="0.5"
                      value={maxStakeCap}
                      onChange={(e) => setMaxStakeCap(Number(e.target.value))}
                      className="w-full px-2 py-1 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-1">Exposición Diaria (%)</label>
                    <input
                      type="number"
                      min="2"
                      max="50"
                      step="1"
                      value={activeProfile.maxDailyExposurePct}
                      onChange={(e) => setCustomProfileOverrides((p) => ({ ...p, maxDailyExposurePct: Number(e.target.value) }))}
                      className="w-full px-2 py-1 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                    />
                  </div>
                </div>
              )}

              {/* BARRA DE ASIGNACIÓN ÓPTIMA DE CAPITAL DIARIO (MOCHILA) */}
              <div className="pt-2.5 border-t border-[#27272A] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <Banknote className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-zinc-300">
                    Exposición asignada del partido:{' '}
                    <strong className="font-mono text-white">
                      {isSafeModeLocked ? '0.00%' : `${engine.dailyBudget.allocatedTotalExposurePct}%`}
                    </strong>{' '}
                    / {activeProfile.maxDailyExposurePct}% máx. diario
                    {!isSafeModeLocked && engine.dailyBudget.allocatedTotalExposurePct > 0 && (
                      <span className="text-zinc-400 font-mono ml-1.5">
                        ({formatMoney((bankroll * engine.dailyBudget.allocatedTotalExposurePct) / 100)})
                      </span>
                    )}
                  </span>
                </div>
                {!isSafeModeLocked && engine.dailyBudget.wasScaled && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/30">
                    Reescalado óptimo por crecimiento G ({engine.dailyBudget.rawTotalExposurePct}% → {engine.dailyBudget.allocatedTotalExposurePct}%)
                  </span>
                )}
              </div>
            </section>

            {/* TARJETA DE CONTEXTO: ESCENARIO MÁS PROBABLE */}
            {(engine.mostProbable.top1x2 || engine.mostProbable.topGoals) && (
              <section className="bg-[#111113] rounded-xl border border-[#27272A] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-2 shrink-0">
                  <TrendingUp className="w-4 h-4 text-sky-400" />
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200 block">
                      Escenario Más Probable
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      Predicción del modelo ≠ Valor (+EV)
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                  {[
                    { title: '1X2 Más Probable', item: engine.mostProbable.top1x2 },
                    { title: 'Línea de Goles 2.5', item: engine.mostProbable.topGoals }
                  ].map(({ title, item }) =>
                    item ? (
                      <div
                        key={item.key}
                        className="px-3 py-2 rounded-lg bg-[#18181B] border border-[#27272A] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">
                            {title}
                          </span>
                          <span className="text-xs font-semibold text-white truncate block">
                            {item.label}
                          </span>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <span className="text-xs font-semibold text-white block">
                            {item.prob}% · @{item.odd.toFixed(2)}
                          </span>
                          <span
                            className={`text-[10px] ${
                              item.evPct >= activeProfile.minEvPct
                                ? 'text-emerald-400'
                                : item.evPct >= 0
                                ? 'text-amber-400'
                                : 'text-zinc-400'
                            }`}
                          >
                            {item.evPct >= activeProfile.minEvPct
                              ? `Con valor (+${item.evPct}% EV)`
                              : item.evPct >= 0
                              ? `Valor justo (+${item.evPct}%)`
                              : `Casa paga caro (${item.evPct}% EV)`}
                          </span>
                        </div>
                      </div>
                    ) : null
                  )}
                </div>
              </section>
            )}

            {/* PANEL EJECUTIVO DE VEREDICTO */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* RECOMENDADO (RANKING POR SHARPE S Y CRECIMIENTO KELLY G) */}
              <div className="bg-[#111113] rounded-xl border border-[#27272A] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[#27272A] pb-2.5">
                  <div className="flex items-center gap-1.5">
                    {isSafeModeLocked ? (
                      <Lock className="w-4 h-4 text-rose-400" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    )}
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-100">
                      Recomendado ({activeProfile.name.split(' ')[0]})
                    </h3>
                  </div>
                  <span
                    className={`font-mono tabular-nums text-xs px-1.5 py-0.5 rounded border ${
                      isSafeModeLocked
                        ? 'text-rose-400 bg-rose-500/10 border-rose-500/30'
                        : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                    }`}
                  >
                    {isSafeModeLocked ? 'BLOQUEADO' : engine.recommended.length}
                  </span>
                </div>

                {isSafeModeLocked ? (
                  <div className="p-3.5 rounded-lg bg-rose-500/5 border border-rose-500/30 space-y-3">
                    <div className="flex items-start gap-2">
                      <Lock className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-rose-300">Modo Seguro Activo</p>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          Se bloquearon {engine.recommended.length} posibles picks porque las estadísticas son de respaldo.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 pt-1">
                      <button
                        onClick={() => setActiveStep(1)}
                        className="w-full py-1.5 px-3 rounded-md text-xs font-semibold bg-zinc-100 text-zinc-950 hover:bg-white transition-colors"
                      >
                        Ir al Paso 01 para editar/verificar
                      </button>
                      <button
                        onClick={handleMarkStatsVerified}
                        className="w-full py-1.5 px-3 rounded-md text-xs font-medium bg-[#18181B] border border-[#27272A] text-zinc-200 hover:border-zinc-500 transition-colors"
                      >
                        Marcar estadísticas como verificadas
                      </button>
                      <button
                        onClick={handleUnlockUnderRisk}
                        className="w-full py-1.5 px-3 rounded-md text-xs font-medium bg-[#18181B] border border-rose-500/30 text-rose-300 hover:bg-rose-500/10 transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <Unlock className="w-3.5 h-3.5" /> Ver bajo mi riesgo
                      </button>
                    </div>
                  </div>
                ) : engine.recommended.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-5 text-center">
                    Sin selecciones con EV ≥ +3.0% bajo las cuotas actuales.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {engine.recommended.map((m) => (
                      <div
                        key={m.key}
                        className={`p-3 rounded-lg border space-y-2 ${
                          isFallbackStats
                            ? 'bg-rose-500/5 border-rose-500/30'
                            : 'bg-emerald-500/5 border-emerald-500/25'
                        }`}
                      >
                        {isFallbackStats && (
                          <div className="text-[10px] font-mono uppercase tracking-wider text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded px-2 py-0.5 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Calculado sobre datos estimados
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <span className="text-xs font-semibold text-white block">{m.label}</span>
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                  m.hasRealOdds
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                    : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                }`}
                              >
                                {m.hasRealOdds ? 'Cuota Real' : 'Cuota Estimada'}
                              </span>
                              {m.isMarketAnchored && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border bg-sky-500/10 text-sky-400 border-sky-500/30">
                                  Anclada 65/35
                                </span>
                              )}
                              {m.bestBookie && m.bestOdd && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border bg-emerald-500/10 text-emerald-400 border-emerald-500/30">
                                  Mejor: {m.bestBookie} @{m.bestOdd.toFixed(2)}
                                  {m.extraEvPct > 0 ? ` (+${m.extraEvPct}%)` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums text-xs font-semibold text-emerald-400 shrink-0">
                            @{m.odd.toFixed(2)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] font-mono tabular-nums pt-1.5 border-t border-emerald-500/15">
                          <div>
                            <span className="block text-[10px] text-zinc-500">Modelo</span>
                            <span className="text-zinc-100">
                              {m.prob}%
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-zinc-500">EV / Sharpe</span>
                            <span className="text-emerald-400">+{m.evPct}% · S {m.sharpe}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-zinc-500">Crec. G / Riesgo</span>
                            <span className="text-sky-400">{m.growthRate}% · {m.varianceLevel}</span>
                          </div>
                          <div className="text-right">
                            <span className="block text-[10px] text-zinc-500">Stake</span>
                            <span className="text-zinc-100">
                              {m.allocatedStakePct ?? m.stakePct}%
                            </span>
                          </div>
                        </div>
                        {m.evPct > 20 && (
                          <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                            <span>
                              EV anómalo (&gt;20%): verifica Elo, bajas y estadísticas en Pasos 01–03 antes de apostar.
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-1">
                          <span className="font-mono tabular-nums text-[11px] text-emerald-300">
                            {formatMoney((bankroll * (m.allocatedStakePct ?? m.stakePct)) / 100)}
                          </span>
                          <button
                            onClick={() => handleSaveToTracker(m)}
                            disabled={isSafeModeLocked}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-40 transition-colors"
                          >
                            <Plus className="w-3 h-3" /> Bitácora
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ZONA MARGINAL */}
              <div className="bg-[#111113] rounded-xl border border-[#27272A] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[#27272A] pb-2.5">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-100">
                      Zona Marginal (0% - 3%)
                    </h3>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-amber-400 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded">
                    {engine.caution.length}
                  </span>
                </div>

                {engine.caution.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-5 text-center">
                    No hay mercados en zona marginal.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {engine.caution.map((m) => (
                      <div
                        key={m.key}
                        className="p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/20 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-medium text-zinc-100 truncate">{m.label}</span>
                            <span
                              className={`text-[9px] font-mono px-1 py-0.5 rounded border shrink-0 ${
                                m.hasRealOdds
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                  : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                              }`}
                            >
                              {m.hasRealOdds ? 'Real' : 'Est.'}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums text-xs text-amber-400 shrink-0">
                            +{m.evPct}% EV
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Modelo {m.prob}% vs Fair {m.fairMarket}% (@{m.odd.toFixed(2)}).
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* EVITAR / TRAMPA */}
              <div className="bg-[#111113] rounded-xl border border-[#27272A] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[#27272A] pb-2.5">
                  <div className="flex items-center gap-1.5">
                    <XCircle className="w-4 h-4 text-rose-500" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-100">
                      Evitar / Trampa
                    </h3>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 px-1.5 py-0.5 rounded">
                    {engine.avoid.length}
                  </span>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {engine.avoid.map((m) => (
                    <div
                      key={m.key}
                      className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-medium text-zinc-400 line-through truncate">
                            {m.label}
                          </span>
                          <span
                            className={`text-[9px] font-mono px-1 py-0.5 rounded border shrink-0 ${
                              m.hasRealOdds
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            }`}
                          >
                            {m.hasRealOdds ? 'Real' : 'Estimada'}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-rose-400 shrink-0">
                          {m.unverifiedBlockReason ? 'Bloq.' : `${m.evPct}% EV`}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 leading-tight">{m.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* SECCIÓN COLAPSABLE AISLADA: ALTO RIESGO / LONGSHOTS */}
            {!isSafeModeLocked && engine.longshots.length > 0 && (
              <section className="bg-[#111113] rounded-xl border border-[#27272A] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowLongshots((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#18181B]/60 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                      Alto Riesgo / Longshots aislados ({engine.longshots.length})
                    </span>
                    <span className="hidden sm:inline text-[11px] text-zinc-500">
                      Picks con +EV fuera de las restricciones de probabilidad o cuota del perfil {activeProfile.name}
                    </span>
                  </div>
                  {showLongshots ? (
                    <ChevronUp className="w-4 h-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-zinc-400" />
                  )}
                </button>

                {showLongshots && (
                  <div className="p-4 pt-0 grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-[#27272A]">
                    {engine.longshots.map((m) => (
                      <div
                        key={m.key}
                        className="mt-3 p-3 rounded-lg bg-[#18181B] border border-amber-500/25 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold text-white block">{m.label}</span>
                            <span className="text-[10px] font-mono text-amber-400">
                              Prob {m.prob}% · +{m.evPct}% EV · Sharpe {m.sharpe} · σ={m.sigma}
                            </span>
                          </div>
                          <span className="font-mono text-xs font-semibold text-amber-400 shrink-0">
                            @{m.odd.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">{m.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* PIPELINE DE LOS 6 PASOS */}
            <section className="bg-[#111113] rounded-xl border border-[#27272A] overflow-hidden">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-b border-[#27272A] bg-[#18181B]/60">
                {[
                  { id: 1, title: '01 • Sede', icon: Layers },
                  { id: 2, title: '02 • xG / GK', icon: Target },
                  { id: 3, title: '03 • XI & Bajas', icon: Users },
                  { id: 4, title: '04 • Córners (NB)', icon: Flag },
                  { id: 5, title: '05 • Tarjetas (NB)', icon: AlertTriangle },
                  { id: 6, title: '06 • En Contra', icon: Filter }
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeStep === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveStep(tab.id)}
                      className={`px-2.5 py-3 text-xs font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                        active
                          ? 'border-emerald-500 bg-[#111113] text-white'
                          : 'border-transparent text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.title}</span>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 sm:p-5">
                {/* PASO 01: SEDE Y RECENCIA */}
                {activeStep === 1 && (
                  <div className="space-y-4">
                    {isFallbackStats && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#18181B] border border-rose-500/30 text-xs">
                        <span className="text-zinc-300">
                          Edita cualquier estadística de abajo para desbloquear las recomendaciones automáticamente, o confirma los valores actuales.
                        </span>
                        <button
                          onClick={handleMarkStatsVerified}
                          className="px-3 py-1 rounded text-xs font-semibold bg-emerald-500 text-zinc-950 hover:bg-emerald-400 transition-colors"
                        >
                          Marcar estadísticas como verificadas
                        </button>
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {[
                        {
                          side: 'home',
                          title: `${activeMatch.homeTeam.name} (Solo Local)`,
                          badge: `${engine.homePPG} PPG • ${engine.homeWinPct}% Vic.`,
                          fields: [
                            { l: 'PJ', k: 'homePJ' },
                            { l: 'PG', k: 'homePG' },
                            { l: 'PE', k: 'homePE' },
                            { l: 'PP', k: 'homePP' },
                            { l: 'GF Temp.', k: 'homeGF', s: '0.01' },
                            { l: 'GA Temp.', k: 'homeGA', s: '0.01' },
                            { l: 'GF Últ.5', k: 'homeRecentGF', s: '0.01' },
                            { l: 'GA Últ.5', k: 'homeRecentGA', s: '0.01' }
                          ]
                        },
                        {
                          side: 'away',
                          title: `${activeMatch.awayTeam.name} (Solo Visitante)`,
                          badge: `${engine.awayPPG} PPG • ${engine.awayWinPct}% Vic.`,
                          fields: [
                            { l: 'PJ', k: 'awayPJ' },
                            { l: 'PG', k: 'awayPG' },
                            { l: 'PE', k: 'awayPE' },
                            { l: 'PP', k: 'awayPP' },
                            { l: 'GF Temp.', k: 'awayGF', s: '0.01' },
                            { l: 'GA Temp.', k: 'awayGA', s: '0.01' },
                            { l: 'GF Últ.5', k: 'awayRecentGF', s: '0.01' },
                            { l: 'GA Últ.5', k: 'awayRecentGA', s: '0.01' }
                          ]
                        }
                      ].map((blk) => (
                        <div key={blk.side} className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-white">{blk.title}</span>
                            <span className="font-mono tabular-nums text-xs text-emerald-400">{blk.badge}</span>
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            {blk.fields.map((f) => (
                              <div key={f.k}>
                                <label className="block text-[10px] text-zinc-400 mb-1">{f.l}</label>
                                <input
                                  type="number"
                                  step={f.s || '1'}
                                  value={activeMatch.step1[f.k]}
                                  onChange={(e) => updateNested('step1', f.k, Number(e.target.value))}
                                  className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* PASO 02: xG Y PORTERÍA */}
                {activeStep === 2 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { name: activeMatch.homeTeam.name, xgf: 'homeXGF', xga: 'homeXGA', gk: 'homeGKPrevented' },
                      { name: activeMatch.awayTeam.name, xgf: 'awayXGF', xga: 'awayXGA', gk: 'awayGKPrevented' }
                    ].map((t) => (
                      <div key={t.xgf} className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-3">
                        <span className="text-xs font-semibold text-white">{t.name} • xG y Regresión Portero</span>
                        <div className="grid grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-1">xG Favor / PJ</label>
                            <input
                              type="number"
                              step="0.01"
                              value={activeMatch.step2[t.xgf]}
                              onChange={(e) => updateNested('step2', t.xgf, Number(e.target.value))}
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-1">xG Contra / PJ</label>
                            <input
                              type="number"
                              step="0.01"
                              value={activeMatch.step2[t.xga]}
                              onChange={(e) => updateNested('step2', t.xga, Number(e.target.value))}
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-1">PSxG - GA</label>
                            <input
                              type="number"
                              step="0.1"
                              value={activeMatch.step2[t.gk]}
                              onChange={(e) => updateNested('step2', t.gk, Number(e.target.value))}
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* PASO 03: ALINEACIONES Y BAJAS CLAVE */}
                {activeStep === 3 && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <UserCheck className="w-4 h-4 text-emerald-400" />
                          <span className="text-xs font-semibold text-white">
                            Fuerza del XI Titular y Rotaciones
                          </span>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                              activeMatch.step3.lineups.confirmed
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                : 'bg-[#09090B] border-[#27272A] text-zinc-400'
                            }`}
                          >
                            {activeMatch.step3.lineups.confirmed ? 'XI Confirmado' : 'Proyectado'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateLineup('confirmed', !activeMatch.step3.lineups.confirmed)}
                          className="px-2.5 py-1 rounded text-xs font-medium bg-[#09090B] border border-[#27272A] text-zinc-200 hover:border-zinc-500"
                        >
                          {activeMatch.step3.lineups.confirmed ? 'Marcar Proyectado' : 'Marcar Confirmado'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {[
                          {
                            title: activeMatch.homeTeam.name,
                            formKey: 'homeFormation',
                            strKey: 'homeStarterStrength',
                            rotKey: 'homeRotated',
                            gkKey: 'homeKeyGK',
                            cbKey: 'homeKeyCB',
                            pmKey: 'homeKeyPlaymaker'
                          },
                          {
                            title: activeMatch.awayTeam.name,
                            formKey: 'awayFormation',
                            strKey: 'awayStarterStrength',
                            rotKey: 'awayRotated',
                            gkKey: 'awayKeyGK',
                            cbKey: 'awayKeyCB',
                            pmKey: 'awayKeyPlaymaker'
                          }
                        ].map((side) => (
                          <div key={side.formKey} className="p-3 rounded-lg bg-[#09090B] border border-[#27272A] space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-white">{side.title}</span>
                              <span className="font-mono text-zinc-400">
                                {activeMatch.step3.lineups[side.formKey]}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] text-zinc-400 mb-1">Fuerza Titular (%)</label>
                                <input
                                  type="number"
                                  min="40"
                                  max="100"
                                  value={activeMatch.step3.lineups[side.strKey]}
                                  onChange={(e) => updateLineup(side.strKey, Number(e.target.value))}
                                  className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#18181B] border border-[#27272A] rounded text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-zinc-400 mb-1">Rotaciones</label>
                                <input
                                  type="number"
                                  min="0"
                                  max="11"
                                  value={activeMatch.step3.lineups[side.rotKey]}
                                  onChange={(e) => updateLineup(side.rotKey, Number(e.target.value))}
                                  className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#18181B] border border-[#27272A] rounded text-white"
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {[
                                { k: side.gkKey, l: 'Portero Tit.' },
                                { k: side.cbKey, l: 'Central Líder' },
                                { k: side.pmKey, l: 'Cerebro / 9' }
                              ].map((piece) => {
                                const on = activeMatch.step3.lineups[piece.k];
                                return (
                                  <button
                                    key={piece.k}
                                    type="button"
                                    onClick={() => updateLineup(piece.k, !on)}
                                    className={`px-2 py-1 rounded text-[10px] font-medium border transition-colors ${
                                      on
                                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                        : 'bg-rose-500/15 border-rose-500/30 text-rose-300 line-through'
                                    }`}
                                  >
                                    {piece.l}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-3">
                      <div className="flex items-center gap-2">
                        <UserMinus className="w-4 h-4 text-rose-400" />
                        <span className="text-xs font-semibold text-white">
                          Bajas y Lesionados ({activeMatch.step3.absences.length})
                        </span>
                      </div>

                      {activeMatch.step3.absences.length > 0 && (
                        <div className="space-y-1.5">
                          {activeMatch.step3.absences.map((a) => (
                            <div
                              key={a.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-[#09090B] border border-[#27272A] text-xs"
                            >
                              <div>
                                <span className="font-semibold text-white">{a.player}</span>
                                <span className="text-zinc-500 ml-2">
                                  ({a.team === 'home' ? activeMatch.homeTeam.name : activeMatch.awayTeam.name} • {a.reason || a.position})
                                </span>
                              </div>
                              <div className="flex items-center gap-2 font-mono text-[11px]">
                                <span className="text-rose-400">-{a.impactAtk}% Atk</span>
                                <span className="text-amber-400">+{a.impactDef}% Def</span>
                                <button
                                  type="button"
                                  onClick={() => removeAbsence(a.id)}
                                  className="text-zinc-500 hover:text-rose-400"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <form onSubmit={handleAddAbsence} className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1">
                        <select
                          value={newAbsence.team}
                          onChange={(e) => setNewAbsence({ ...newAbsence, team: e.target.value })}
                          className="px-2 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded text-white"
                        >
                          <option value="home">Local</option>
                          <option value="away">Visita</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Jugador..."
                          value={newAbsence.player}
                          onChange={(e) => setNewAbsence({ ...newAbsence, player: e.target.value })}
                          className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded text-white"
                        />
                        <input
                          type="number"
                          min="0"
                          max="30"
                          placeholder="% Atk"
                          value={newAbsence.impactAtk}
                          onChange={(e) => setNewAbsence({ ...newAbsence, impactAtk: Number(e.target.value) })}
                          className="px-2 py-1.5 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                        />
                        <input
                          type="number"
                          min="0"
                          max="30"
                          placeholder="% Def"
                          value={newAbsence.impactDef}
                          onChange={(e) => setNewAbsence({ ...newAbsence, impactDef: Number(e.target.value) })}
                          className="px-2 py-1.5 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 text-xs font-semibold bg-zinc-100 text-zinc-950 rounded hover:bg-white inline-flex items-center justify-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Añadir
                        </button>
                      </form>
                    </div>
                  </div>
                )}

                {/* PASO 04: CÓRNERS (NB VS POISSON) */}
                {activeStep === 4 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-2.5">
                      <span className="text-xs font-semibold text-white">{activeMatch.homeTeam.name} (Local)</span>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">A Favor</label>
                          <input
                            type="number"
                            step="0.1"
                            value={activeMatch.step4.homeCornersFor}
                            onChange={(e) => updateNested('step4', 'homeCornersFor', Number(e.target.value))}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">En Contra</label>
                          <input
                            type="number"
                            step="0.1"
                            value={activeMatch.step4.homeCornersAgainst}
                            onChange={(e) => updateNested('step4', 'homeCornersAgainst', Number(e.target.value))}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-2.5">
                      <span className="text-xs font-semibold text-white">{activeMatch.awayTeam.name} (Visita)</span>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">A Favor</label>
                          <input
                            type="number"
                            step="0.1"
                            value={activeMatch.step4.awayCornersFor}
                            onChange={(e) => updateNested('step4', 'awayCornersFor', Number(e.target.value))}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">En Contra</label>
                          <input
                            type="number"
                            step="0.1"
                            value={activeMatch.step4.awayCornersAgainst}
                            onChange={(e) => updateNested('step4', 'awayCornersAgainst', Number(e.target.value))}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-2.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-white">Binomial Negativa vs Poisson</span>
                        <span className="font-mono tabular-nums text-emerald-400">μ={engine.expCorners}</span>
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400">
                        Varianza: {engine.varCorners} • Sobredispersión: {engine.overdispCorners}x (r={profileParams.r_corners})
                      </div>
                      <div className="space-y-1.5 pt-1">
                        {engine.cornerLines.map((cl) => (
                          <div key={cl.line} className="space-y-0.5 text-[11px] font-mono tabular-nums">
                            <div className="flex justify-between">
                              <span className="text-zinc-300">Más de {cl.line}</span>
                              <span>
                                <strong className="text-emerald-400">NB {cl.nbOver}%</strong>{' '}
                                <span className="text-zinc-500">/ Pois {cl.poisOver}%</span>
                              </span>
                            </div>
                            <div className="h-1.5 bg-[#09090B] rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-500" style={{ width: `${cl.nbOver}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* PASO 05: TARJETAS (NB VS POISSON) */}
                {activeStep === 5 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-2.5">
                      <span className="text-xs font-semibold text-white">Perfil del Árbitro</span>
                      <input
                        type="text"
                        value={activeMatch.step5.refereeName}
                        onChange={(e) => updateNested('step5', 'refereeName', e.target.value)}
                        className="w-full px-2.5 py-1 text-xs bg-[#09090B] border border-[#27272A] rounded text-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">Amarillas/PJ</label>
                          <input
                            type="number"
                            step="0.1"
                            value={activeMatch.step5.refereeYellowsAvg}
                            onChange={(e) => updateNested('step5', 'refereeYellowsAvg', Number(e.target.value))}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">Rivalidad</label>
                          <input
                            type="number"
                            step="0.05"
                            value={activeMatch.step5.rivalryMultiplier}
                            onChange={(e) => updateNested('step5', 'rivalryMultiplier', Number(e.target.value))}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-2.5">
                      <span className="text-xs font-semibold text-white">Tarjetas por Equipo</span>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">Local/PJ</label>
                          <input
                            type="number"
                            step="0.1"
                            value={activeMatch.step5.homeCardsAvg}
                            onChange={(e) => updateNested('step5', 'homeCardsAvg', Number(e.target.value))}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">Visita/PJ</label>
                          <input
                            type="number"
                            step="0.1"
                            value={activeMatch.step5.awayCardsAvg}
                            onChange={(e) => updateNested('step5', 'awayCardsAvg', Number(e.target.value))}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#09090B] border border-[#27272A] rounded text-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-[#18181B] border border-[#27272A] space-y-2.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-white">Binomial Negativa Tarjetas</span>
                        <span className="font-mono tabular-nums text-amber-400">μ={engine.expCards}</span>
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400">
                        Varianza: {engine.varCards} • Sobredispersión: {engine.overdispCards}x (r={profileParams.r_cards})
                      </div>
                      <div className="space-y-1.5 pt-1">
                        {engine.cardLines.map((cl) => (
                          <div key={cl.line} className="space-y-0.5 text-[11px] font-mono tabular-nums">
                            <div className="flex justify-between">
                              <span className="text-zinc-300">Más de {cl.line}</span>
                              <span>
                                <strong className="text-amber-400">NB {cl.nbOver}%</strong>{' '}
                                <span className="text-zinc-500">/ Pois {cl.poisOver}%</span>
                              </span>
                            </div>
                            <div className="h-1.5 bg-[#09090B] rounded-full overflow-hidden">
                              <div className="h-full bg-amber-500" style={{ width: `${cl.nbOver}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* PASO 06: EL DATO EN CONTRA */}
                {activeStep === 6 && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {activeMatch.step6.filters.map((f) => (
                        <button
                          key={f.id}
                          onClick={() => toggleCounterFilter(f.id)}
                          className={`p-3 rounded-lg border text-left transition-all ${
                            f.active
                              ? 'bg-rose-500/10 border-rose-500/40 text-white'
                              : 'bg-[#18181B] border-[#27272A] text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold">{f.label}</span>
                            <span
                              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                                f.active ? 'bg-rose-500 text-zinc-950 font-semibold' : 'bg-[#09090B] text-zinc-500'
                              }`}
                            >
                              {f.active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-1">{f.desc}</p>
                        </button>
                      ))}
                    </div>

                    <form onSubmit={handleAddCustomCounter} className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Añadir bandera roja táctica personalizada..."
                        value={newCounterText}
                        onChange={(e) => setNewCounterText(e.target.value)}
                        className="flex-1 px-3 py-1.5 text-xs bg-[#18181B] border border-[#27272A] rounded text-white"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-950 rounded hover:bg-white"
                      >
                        Activar
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </section>

            {/* TABLA DE-VIGGING + MATRIZ DIXON-COLES */}
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-7 bg-[#111113] rounded-xl border border-[#27272A] overflow-hidden">
                <div className="px-4 py-3 border-b border-[#27272A] flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                      De-Vigging y Comparativa ({useHybridML ? 'Híbrido ML' : 'Estadístico Puro'})
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Edita cuotas para recalcular Vig%, Fair Market y EV+
                    </p>
                  </div>
                  <div className="font-mono tabular-nums text-xs text-zinc-400">
                    λL <strong className="text-white">{engine.lambdaH}</strong> • λV{' '}
                    <strong className="text-white">{engine.lambdaA}</strong>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-[#18181B] border-b border-[#27272A] text-[11px] text-zinc-400">
                        <th className="py-2.5 px-3">Mercado</th>
                        <th className="py-2.5 px-2 text-right">Modelo</th>
                        <th className="py-2.5 px-2 text-right">Fair (Sin Vig)</th>
                        <th className="py-2.5 px-2 text-right">Cuota</th>
                        <th className="py-2.5 px-2 text-right">EV %</th>
                        <th className="py-2.5 px-3 text-right">Kelly</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#27272A]/60">
                      {engine.markets.map((m) => (
                        <tr key={m.key} className="hover:bg-[#18181B]/50">
                          <td className="py-2 px-3">
                            <div className="font-medium text-zinc-100">{m.label}</div>
                            <span className="text-[10px] font-mono text-zinc-500">Vig {m.vig}%</span>
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-white">
                            {m.prob}%
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-zinc-400">
                            {m.fairMarket}%
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="1.01"
                              value={m.odd}
                              onChange={(e) =>
                                updateNested('odds', m.key, Math.max(1.01, Number(e.target.value)))
                              }
                              className="w-16 px-1.5 py-0.5 text-xs font-mono tabular-nums text-right bg-[#09090B] border border-[#27272A] rounded text-white focus:border-emerald-500 focus:outline-none"
                            />
                          </td>
                          <td
                            className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                              m.verdict === 'recommended'
                                ? 'text-emerald-400'
                                : m.verdict === 'caution'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {m.evPct > 0 ? `+${m.evPct}%` : `${m.evPct}%`}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300">
                            {m.verdict === 'recommended' ? `${m.stakePct}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="xl:col-span-5 bg-[#111113] rounded-xl border border-[#27272A] p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-[#27272A] pb-2.5">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                      Matriz Dixon-Coles (0-4)
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Filas: {activeMatch.homeTeam.name} • Col: {activeMatch.awayTeam.name}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-500">ρ = {profileParams.rho}</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums border-collapse">
                    <thead>
                      <tr>
                        <th className="p-2 border border-[#27272A] bg-[#18181B] text-zinc-500">L\V</th>
                        {[0, 1, 2, 3, 4].map((a) => (
                          <th key={a} className="p-2 border border-[#27272A] bg-[#18181B] text-zinc-300">
                            {a}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[0, 1, 2, 3, 4].map((h) => (
                        <tr key={h}>
                          <td className="p-2 border border-[#27272A] bg-[#18181B] text-zinc-300 font-semibold text-center">
                            {h}
                          </td>
                          {[0, 1, 2, 3, 4].map((a) => {
                            const p = engine.matrix[h][a].probPct;
                            const cls =
                              p >= 11
                                ? 'bg-emerald-500/30 text-emerald-200 font-semibold'
                                : p >= 8
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : p >= 5
                                ? 'bg-[#18181B] text-zinc-200'
                                : 'bg-[#09090B] text-zinc-600';
                            return (
                              <td key={a} className={`p-2 border border-[#27272A] text-center ${cls}`}>
                                {p.toFixed(1)}%
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </main>
        </div>
      )}

      {/* ====================================================================
          TAB 2: OPTIMIZADOR COMBINATORIO DE PARLAYS / COMBINADAS
         ==================================================================== */}
      {mainTab === 'parlays' && (
        <ParlayOptimizerTab
          matchPool={parlayPool}
          selectedMatchIds={selectedParlayMatchIds}
          onToggleMatchId={(id) =>
            setSelectedParlayMatchIds((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
            )
          }
          riskProfileKey={riskProfileKey}
          activeProfile={activeProfile}
          onSelectProfile={handleSelectRiskProfile}
          bankroll={bankroll}
          formatMoney={formatMoney}
          onSaveParlayToTracker={handleSaveParlayToTracker}
          onGoToAnalyzer={() => setMainTab('engine')}
          onScanMatchday={handleScanMatchday}
          scanState={scanState}
          fixturesCount={filteredFixtures.length}
          existingMatchExposureMap={existingMatchExposureMap}
          pendingTicketsForMonteCarlo={pendingTicketsForMonteCarlo}
        />
      )}

      {/* ====================================================================
          TAB 3: MACHINE LEARNING EN NAVEGADOR & BACKTESTING
         ==================================================================== */}
      {mainTab === 'ml' && (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#111113] p-5 rounded-xl border border-[#27272A]">
            <div>
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Brain className="w-5 h-5 text-emerald-400" />
                Calibrador Híbrido ML (Regresión Logística L2 en Navegador)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Entrenado sobre {mlModel.totalSamples} muestras (200 partidos históricos +{' '}
                <strong className="text-emerald-400">{mlModel.userSamplesCount} apuestas cerradas</strong> de tu Bitácora).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span>L2 λ:</span>
                <input
                  type="range"
                  min="0.01"
                  max="0.25"
                  step="0.01"
                  value={l2Lambda}
                  onChange={(e) => setL2Lambda(Number(e.target.value))}
                  className="w-24 accent-emerald-500"
                />
                <span className="font-mono text-white w-10">{l2Lambda.toFixed(2)}</span>
              </div>

              <button
                onClick={handleRetrainML}
                disabled={isRetraining}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {isRetraining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Reentrenar Modelo ML
              </button>

              <button
                onClick={() => {
                  setL2Lambda(0.05);
                  setMlEpochs(140);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#18181B] border border-[#27272A] text-zinc-300 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restablecer
              </button>
            </div>
          </div>

          <div className="bg-[#111113] rounded-xl border border-[#27272A] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#27272A]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Comparativa Cuantitativa de Modelos (Backtest 200 Partidos)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-[#18181B] border-b border-[#27272A] text-[11px] text-zinc-400">
                    <th className="py-2.5 px-4">Modelo</th>
                    <th className="py-2.5 px-3 text-right">Brier Score (↓ mejor)</th>
                    <th className="py-2.5 px-3 text-right">Log-Loss (↓ mejor)</th>
                    <th className="py-2.5 px-3 text-right">Precisión (Acc)</th>
                    <th className="py-2.5 px-3 text-right">Picks +EV</th>
                    <th className="py-2.5 px-4 text-right">Yield Simulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A]/60 font-mono tabular-nums">
                  {[
                    { name: 'Híbrido (Dixon-Coles + ML L2)', m: mlModel.metrics.ml, highlight: true },
                    { name: 'Estadístico Puro (Dixon-Coles)', m: mlModel.metrics.base, highlight: false },
                    { name: 'Mercado Limpio (De-Vig)', m: mlModel.metrics.market, highlight: false }
                  ].map((row) => (
                    <tr key={row.name} className={row.highlight ? 'bg-emerald-500/5' : ''}>
                      <td className="py-3 px-4 font-sans font-semibold text-white">{row.name}</td>
                      <td className={`py-3 px-3 text-right ${row.highlight ? 'text-emerald-400 font-semibold' : 'text-zinc-300'}`}>
                        {row.m.brier}
                      </td>
                      <td className={`py-3 px-3 text-right ${row.highlight ? 'text-emerald-400 font-semibold' : 'text-zinc-300'}`}>
                        {row.m.logLoss}
                      </td>
                      <td className="py-3 px-3 text-right text-zinc-200">{row.m.accuracy}%</td>
                      <td className="py-3 px-3 text-right text-zinc-400">{row.m.betsCount}</td>
                      <td className={`py-3 px-4 text-right font-semibold ${Number(row.m.yieldPct) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {Number(row.m.yieldPct) >= 0 ? `+${row.m.yieldPct}%` : `${row.m.yieldPct}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="bg-[#111113] rounded-xl border border-[#27272A] p-5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Pesos Aprendidos (Gradiente L2)
              </h3>
              <div className="space-y-2.5 pt-1">
                {ML_FEATURE_NAMES.map((name, idx) => {
                  const w = mlModel.weights[idx] || 0;
                  const pct = Math.min(100, Math.abs(w) * 100);
                  return (
                    <div key={name} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-zinc-300 truncate pr-2">{name}</span>
                        <span className={`font-mono tabular-nums ${w >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {w >= 0 ? `+${w.toFixed(3)}` : w.toFixed(3)}
                        </span>
                      </div>
                      <div className="h-1.5 bg-[#18181B] rounded-full overflow-hidden">
                        <div
                          className={`h-full ${w >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-[#111113] rounded-xl border border-[#27272A] p-5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Calibración (Predicho vs Real)
              </h3>
              <div className="space-y-2.5 pt-1">
                {mlModel.metrics.ml.bins.map((b) => (
                  <div key={b.label} className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-zinc-400">{b.label} (n={b.n})</span>
                      <span>
                        Pred {b.pred}% • <strong className="text-emerald-400">Real {b.obs}%</strong>
                      </span>
                    </div>
                    <div className="h-1.5 bg-[#18181B] rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, b.obs)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#111113] rounded-xl border border-[#27272A] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                  Curva de Bankroll (Base 100u)
                </h3>
                <TrendingUp className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="h-44 w-full bg-[#09090B] rounded-lg border border-[#27272A] p-3">
                <svg viewBox="0 0 400 140" className="w-full h-full overflow-visible">
                  <line x1="0" y1="70" x2="400" y2="70" stroke="#27272A" strokeDasharray="4 4" />
                  {(() => {
                    const pts = mlModel.metrics.ml.equity;
                    const minV = Math.min(...pts, 90);
                    const maxV = Math.max(...pts, 115);
                    const range = maxV - minV || 1;
                    const path = pts
                      .map((v, idx) => {
                        const x = (idx / Math.max(1, pts.length - 1)) * 400;
                        const y = 130 - ((v - minV) / range) * 120;
                        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                      })
                      .join(' ');
                    return <path d={path} fill="none" stroke="#10B981" strokeWidth="2.2" />;
                  })()}
                </svg>
              </div>
              <p className="text-[11px] text-zinc-500">
                Resultado neto simulado: <strong className="text-emerald-400">{mlModel.metrics.ml.profitUnits}u</strong>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 3: BITÁCORA (TRACKER + CLV + FEEDBACK LOOP ML)
         ==================================================================== */}
      {mainTab === 'tracker' && (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#111113] p-4 rounded-xl border border-[#27272A]">
            <div>
              <h2 className="text-sm font-semibold text-white">Bitácora Viva y Liquidación Automática</h2>
              <p className="text-xs text-zinc-400">
                Liquida apuestas simples y combinadas pendientes con resultados reales de football-data.org para actualizar ROI, CLV y Online Learning ML.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAutoSettleBets}
              disabled={settlingBets}
              className="apple-btn apple-btn-prominent !min-h-[34px] !px-3.5 !text-xs shrink-0"
            >
              {settlingBets ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{settlingBets ? 'Liquidando...' : 'Liquidar Resultados (API)'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[#111113] rounded-xl border border-[#27272A] p-4">
              <span className="text-[11px] text-zinc-400">Profit / Pérdida Neta</span>
              <div className={`text-xl font-mono tabular-nums font-semibold mt-1 ${trackerSummary.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {formatMoney(trackerSummary.profit)}
              </div>
            </div>
            <div className="bg-[#111113] rounded-xl border border-[#27272A] p-4">
              <span className="text-[11px] text-zinc-400">ROI Real</span>
              <div className="text-xl font-mono tabular-nums font-semibold text-white mt-1">
                {trackerSummary.roi}%
              </div>
            </div>
            <div className="bg-[#111113] rounded-xl border border-[#27272A] p-4">
              <span className="text-[11px] text-zinc-400">CLV Promedio (Cierre)</span>
              <div className={`text-xl font-mono tabular-nums font-semibold mt-1 ${Number(trackerSummary.avgClv) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {Number(trackerSummary.avgClv) >= 0 ? '+' : ''}{trackerSummary.avgClv}%
              </div>
            </div>
            <div className="bg-[#111113] rounded-xl border border-[#27272A] p-4">
              <span className="text-[11px] text-zinc-400">Online Learning ML</span>
              <div className="text-xl font-mono tabular-nums font-semibold text-emerald-400 mt-1">
                {mlModel.userSamplesCount} cerradas
              </div>
            </div>
          </div>

          <div className="bg-[#111113] rounded-xl border border-[#27272A] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#27272A] flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Registro de Apuestas (Retroalimenta el Calibrador ML)
              </h3>
              <span className="text-xs text-zinc-500">
                Marca Ganada/Perdida para incluir la apuesta en el reentrenamiento automático
              </span>
            </div>

            {bets.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-500">
                Aún no has registrado apuestas. Guárdalas desde el Panel de Veredicto.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-[#18181B] border-b border-[#27272A] text-[11px] text-zinc-400">
                      <th className="py-2.5 px-3">Encuentro</th>
                      <th className="py-2.5 px-3">Mercado</th>
                      <th className="py-2.5 px-2 text-right">Cuota</th>
                      <th className="py-2.5 px-2 text-right">Cierre (CLV)</th>
                      <th className="py-2.5 px-2 text-right">Stake</th>
                      <th className="py-2.5 px-3 text-center">Estado</th>
                      <th className="py-2.5 px-2 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#27272A]/60">
                    {bets.map((b) => {
                      const clv = (((b.odd / (b.closingOdd || b.odd)) - 1) * 100).toFixed(1);
                      return (
                        <tr key={b.id} className="hover:bg-[#18181B]/40">
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-white">{b.match}</div>
                            <span className="text-[10px] text-zinc-500">{b.league} • {b.date}</span>
                          </td>
                          <td className="py-2.5 px-3 text-zinc-200">{b.market}</td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">@{b.odd.toFixed(2)}</td>
                          <td className="py-2.5 px-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                step="0.01"
                                value={b.closingOdd}
                                onChange={(e) => updateBetClosingOdd(b.id, e.target.value)}
                                className="w-14 px-1.5 py-0.5 text-xs font-mono tabular-nums text-right bg-[#09090B] border border-[#27272A] rounded text-white"
                              />
                              <span className={`font-mono text-[10px] ${Number(clv) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {Number(clv) >= 0 ? `+${clv}%` : `${clv}%`}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-300">
                            {formatMoney(b.stakeAmount)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="inline-flex gap-1">
                              {[
                                { k: 'won', l: 'Ganada', cls: 'bg-emerald-500 text-zinc-950' },
                                { k: 'lost', l: 'Perdida', cls: 'bg-rose-500 text-white' },
                                { k: 'void', l: 'Push', cls: 'bg-zinc-600 text-white' }
                              ].map((st) => (
                                <button
                                  key={st.k}
                                  onClick={() => updateBetStatus(b.id, st.k)}
                                  className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                                    b.status === st.k ? st.cls : 'bg-[#18181B] text-zinc-400 border border-[#27272A]'
                                  }`}
                                >
                                  {st.l}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <button onClick={() => deleteBet(b.id)} className="p-1 text-zinc-500 hover:text-rose-400">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: PARTIDO MANUAL */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitManualMatch}
            className="bg-[#111113] rounded-xl border border-[#27272A] max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#27272A] pb-3">
              <h3 className="text-sm font-semibold text-white">Crear Partido Manual</h3>
              <button type="button" onClick={() => setShowManualModal(false)} className="text-zinc-500 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Equipo Local</label>
                <input
                  type="text"
                  value={manualForm.homeName}
                  onChange={(e) => setManualForm({ ...manualForm, homeName: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Equipo Visitante</label>
                <input
                  type="text"
                  value={manualForm.awayName}
                  onChange={(e) => setManualForm({ ...manualForm, awayName: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Perfil de Liga</label>
                <select
                  value={manualForm.leagueName}
                  onChange={(e) => setManualForm({ ...manualForm, leagueName: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded text-white"
                >
                  {Object.keys(LEAGUE_PROFILES).map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Altura Estadio (m)</label>
                  <input
                    type="number"
                    value={manualForm.stadiumAltitude}
                    onChange={(e) => setManualForm({ ...manualForm, stadiumAltitude: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Altura Visita (m)</label>
                  <input
                    type="number"
                    value={manualForm.awayHomeAltitude}
                    onChange={(e) => setManualForm({ ...manualForm, awayHomeAltitude: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-[#09090B] border border-[#27272A] rounded text-white"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#27272A]">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-zinc-100 text-zinc-950 rounded hover:bg-white"
              >
                Crear y Analizar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CONFIGURACIÓN DUAL FREE API (2026) + LEGADO — Apple Sheet */}
      {showSettingsModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-sheet-title"
        >
          <div className="apple-sheet max-w-xl w-full p-5 sm:p-6 space-y-4 my-8">
            <div className="apple-sheet-grabber" aria-hidden="true" />
            <div
              className="flex items-center justify-between pb-3"
              style={{ borderBottom: '0.5px solid var(--separator)' }}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="w-7 h-7 rounded-[9px] flex items-center justify-center"
                  style={{ backgroundColor: 'var(--accent-tint)', color: 'var(--accent-text)' }}
                >
                  <Key className="w-4 h-4" />
                </div>
                <h3 id="settings-sheet-title" className="text-[16px] font-semibold tracking-tight">
                  Configuración de APIs y Caché
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar ajustes"
                onClick={() => setShowSettingsModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors"
                style={{ backgroundColor: 'var(--fill-2)', color: 'var(--label-2)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Selector de Modo — Apple Segmented Control */}
            <div className="apple-segmented w-full grid grid-cols-2">
              <button
                type="button"
                aria-pressed={draftConfig.apiMode === 'dual'}
                onClick={() => setDraftConfig((p) => ({ ...p, apiMode: 'dual' }))}
                className="w-full"
              >
                Modo Dual Gratis (2026)
              </button>
              <button
                type="button"
                aria-pressed={draftConfig.apiMode === 'apifootball'}
                onClick={() => setDraftConfig((p) => ({ ...p, apiMode: 'apifootball' }))}
                className="w-full"
              >
                API-Football (v3)
              </button>
            </div>

            {draftConfig.apiMode === 'dual' ? (
              <div className="space-y-4">
                {/* Bloque 1: football-data.org */}
                <div className="p-4 rounded-xl bg-[#18181B] border border-[#27272A] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-emerald-400" />
                      1. Estadísticas: football-data.org (v4)
                    </span>
                    <span className="text-[11px] font-mono text-zinc-400">10 req/min gratis</span>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">API Token (X-Auth-Token)</label>
                    <input
                      type="password"
                      placeholder="Token de football-data.org"
                      value={draftConfig.footballDataToken}
                      onChange={(e) => setDraftConfig((p) => ({ ...p, footballDataToken: e.target.value }))}
                      className="apple-field font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      URL de Proxy CORS (Opcional — automático en este servidor)
                    </label>
                    <input
                      type="text"
                      placeholder="Déjalo vacío para usar el proxy integrado (/proxy?url=)"
                      value={draftConfig.corsProxyUrl}
                      onChange={(e) => setDraftConfig((p) => ({ ...p, corsProxyUrl: e.target.value }))}
                      className="apple-field font-mono"
                    />
                    <p className="text-[11px] text-zinc-400 mt-1.5 leading-relaxed">
                      Si dejas este campo vacío o pones la URL de tu servidor (ej. <span className="font-mono">/proxy</span>), se usará automáticamente el proxy integrado sin bloqueos CORS ni errores 404.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowProxySnippet((v) => !v)}
                    className="text-xs font-medium inline-flex items-center gap-1"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {showProxySnippet ? 'Ocultar código de Cloudflare Worker (15 líneas)' : 'Ver código opcional de Proxy externo (Cloudflare Worker)'}
                  </button>

                  {showProxySnippet && (
                    <div className="relative bg-[#09090B] border border-[#27272A] rounded-lg p-3">
                      <button
                        type="button"
                        onClick={handleCopyProxy}
                        className="absolute top-2 right-2 apple-btn apple-btn-secondary !min-h-[28px] !px-2.5 !text-[11px]"
                      >
                        <Copy className="w-3 h-3" /> {copiedProxy ? 'Copiado' : 'Copiar'}
                      </button>
                      <pre className="text-[11px] font-mono text-zinc-300 overflow-x-auto pr-16">
                        {CLOUDFLARE_PROXY_SNIPPET}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Bloque 2: The Odds API / PropLine */}
                <div className="p-4 rounded-xl bg-[#18181B] border border-[#27272A] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold">2. Cuotas Reales (Pre-Partido)</span>
                    <div className="apple-segmented">
                      {[
                        { id: 'theodds', label: 'The Odds API' },
                        { id: 'propline', label: 'PropLine' }
                      ].map((op) => (
                        <button
                          key={op.id}
                          type="button"
                          aria-pressed={draftConfig.oddsProvider === op.id}
                          onClick={() => setDraftConfig((p) => ({ ...p, oddsProvider: op.id }))}
                          className="!min-h-[28px] !text-[11px] !px-2.5"
                        >
                          {op.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {draftConfig.oddsProvider === 'propline' && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1.5">Base URL PropLine</label>
                      <input
                        type="text"
                        value={draftConfig.proplineBaseUrl}
                        onChange={(e) => setDraftConfig((p) => ({ ...p, proplineBaseUrl: e.target.value }))}
                        className="apple-field font-mono"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-zinc-400 mb-1.5">API Key de Cuotas</label>
                      <input
                        type="password"
                        placeholder="Clave de The Odds API o PropLine"
                        value={draftConfig.oddsApiKey}
                        onChange={(e) => setDraftConfig((p) => ({ ...p, oddsApiKey: e.target.value }))}
                        className="apple-field font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1.5">Casa Preferida</label>
                      <select
                        value={draftConfig.preferredBookmaker}
                        onChange={(e) => setDraftConfig((p) => ({ ...p, preferredBookmaker: e.target.value }))}
                        className="apple-field"
                      >
                        <option value="pinnacle">Pinnacle</option>
                        <option value="bet365">Bet365</option>
                        <option value="bwin">Bwin</option>
                        <option value="average">Promedio</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#18181B] border border-[#27272A] space-y-3">
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                  Nota: El plan gratuito de API-Football (v3) solo incluye estadísticas de temporadas 2022–2024. Para partidos de 2026 usa el Modo Dual Gratis.
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">API Key (x-apisports-key)</label>
                  <input
                    type="password"
                    placeholder="Pega tu clave de dashboard.api-football.com"
                    value={draftConfig.apiFootballKey}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, apiFootballKey: e.target.value }))}
                    className="apple-field font-mono"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#18181B] border border-[#27272A]">
              <span className="text-[13px] font-medium">Caché inteligente en navegador (30 min)</span>
              <button
                type="button"
                role="switch"
                aria-checked={cacheEnabled}
                aria-label="Activar caché inteligente en navegador"
                onClick={() => {
                  const next = !cacheEnabled;
                  setCacheEnabled(next);
                  localStorage.setItem(STORAGE_KEY_CACHE_ENABLED, String(next));
                }}
                className="apple-switch"
              />
            </div>

            {apiTestMessage && (
              <div
                role="status"
                className={`p-3 rounded-xl text-xs font-medium border ${
                  apiTestMessage.type === 'success'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : apiTestMessage.type === 'error'
                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                    : 'bg-[#18181B] text-zinc-300 border-[#27272A]'
                }`}
              >
                {apiTestMessage.text}
              </div>
            )}
            {cacheMessage && <div className="text-xs text-zinc-400">{cacheMessage}</div>}

            <div
              className="flex items-center justify-between pt-3.5"
              style={{ borderTop: '0.5px solid var(--separator)' }}
            >
              <button
                type="button"
                onClick={() => setCacheMessage(`Caché limpiado (${clearAllCache()} registros).`)}
                className="apple-btn apple-btn-secondary"
              >
                <Database className="w-3.5 h-3.5" /> Limpiar caché
              </button>
              <button
                type="button"
                onClick={handleSaveAndTestConfig}
                disabled={apiTestLoading}
                className="apple-btn apple-btn-prominent"
              >
                {apiTestLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Probar y Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}