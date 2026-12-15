// ============================================================================
// MOTOR DE OPTIMIZACIÓN DE PORTAFOLIO, LINE SHOPPING Y MONTE CARLO
// Investigación de Operaciones · Dixon-Coles Decay · Media-Varianza · Kelly
// ============================================================================

export const RISK_PROFILES = {
  conservative: {
    id: 'conservative',
    name: 'Conservador',
    subtitle: 'Riesgo Bajo',
    minProbPct: 55,
    minOdd: 1.35,
    maxOdd: 2.20,
    minEvPct: 1.5,
    kellyFraction: 0.125, // 1/8
    maxStakePct: 3.0,
    maxDailyExposurePct: 12.0,
    maxMatchExposurePct: 4.0,
    parlayMinLegs: 2,
    parlayMaxLegs: 2,
    parlayMinOdd: 1.80,
    parlayMaxOdd: 2.60,
    parlayMinProbPct: 42,
    parlayKellyDiscount: 0.45,
    parlayMaxStakePct: 2.0
  },
  balanced: {
    id: 'balanced',
    name: 'Equilibrado',
    subtitle: 'Riesgo Medio',
    minProbPct: 40,
    minOdd: 1.50,
    maxOdd: 3.50,
    minEvPct: 2.5,
    kellyFraction: 0.25, // 1/4
    maxStakePct: 4.0,
    maxDailyExposurePct: 18.0,
    maxMatchExposurePct: 6.0,
    parlayMinLegs: 2,
    parlayMaxLegs: 3,
    parlayMinOdd: 2.50,
    parlayMaxOdd: 4.50,
    parlayMinProbPct: 28,
    parlayKellyDiscount: 0.35,
    parlayMaxStakePct: 2.5
  },
  aggressive: {
    id: 'aggressive',
    name: 'Agresivo / Value Hunter',
    subtitle: 'Riesgo Alto',
    minProbPct: 18,
    minOdd: 1.70,
    maxOdd: 8.00,
    minEvPct: 4.0,
    kellyFraction: 1 / 3, // 1/3
    maxStakePct: 5.0,
    maxDailyExposurePct: 25.0,
    maxMatchExposurePct: 8.0,
    parlayMinLegs: 3,
    parlayMaxLegs: 4,
    parlayMinOdd: 4.50,
    parlayMaxOdd: 12.00,
    parlayMinProbPct: 12,
    parlayKellyDiscount: 0.25,
    parlayMaxStakePct: 2.5
  }
};

/**
 * Decaimiento exponencial temporal de Dixon-Coles phi(t) = exp(-xi * dias)
 * combinado con Shrinkage Bayesiano hacia la media de la liga (priorWeight = 3 PJ).
 */
export function computeTimeDecayedStats(
  matches,
  teamId,
  venue,
  leagueCode,
  refDateIso,
  leagueAvgGF = 1.35,
  leagueAvgGA = 1.35,
  xi = 0.0065,
  priorWeight = 3.0
) {
  if (!Array.isArray(matches) || matches.length === 0) return null;

  const finished = matches
    .filter((m) => m.score?.fullTime?.home != null && m.score?.fullTime?.away != null)
    .sort((a, b) => new Date(b.utcDate) - new Date(a.utcDate));

  if (finished.length === 0) return null;

  const refDt = new Date(`${refDateIso || new Date().toISOString().slice(0, 10)}T12:00:00Z`);
  const sameComp = leagueCode
    ? finished.filter((m) => m.competition?.code === leagueCode)
    : finished;

  const formPool = sameComp.length >= 3 ? sameComp : finished;
  const last5 = formPool.slice(0, 5);
  let l5gf = 0;
  let l5ga = 0;
  last5.forEach((m) => {
    const isH = m.homeTeam?.id === teamId;
    l5gf += isH ? m.score.fullTime.home : m.score.fullTime.away;
    l5ga += isH ? m.score.fullTime.away : m.score.fullTime.home;
  });

  const sameCompVenue = sameComp.filter((m) =>
    venue === 'HOME' ? m.homeTeam?.id === teamId : m.awayTeam?.id === teamId
  );
  const usedSameComp = sameCompVenue.length >= 2;
  const venueMatches = usedSameComp
    ? sameCompVenue
    : finished.filter((m) =>
        venue === 'HOME' ? m.homeTeam?.id === teamId : m.awayTeam?.id === teamId
      );

  let vPG = 0;
  let vPE = 0;
  let vPP = 0;
  let wSum = 0;
  let wGF = 0;
  let wGA = 0;

  venueMatches.forEach((m) => {
    const isH = m.homeTeam?.id === teamId;
    const gf = isH ? m.score.fullTime.home : m.score.fullTime.away;
    const ga = isH ? m.score.fullTime.away : m.score.fullTime.home;
    if (gf > ga) vPG += 1;
    else if (gf === ga) vPE += 1;
    else vPP += 1;

    const dt = new Date(m.utcDate);
    const ageDays = Number.isNaN(dt.getTime())
      ? 14
      : Math.max(0, (refDt - dt) / (1000 * 60 * 60 * 24));
    const weight = Math.exp(-xi * ageDays);
    wSum += weight;
    wGF += weight * gf;
    wGA += weight * ga;
  });

  // Shrinkage Bayesiano: suaviza hacia la media de la liga cuando hay pocos partidos
  const decayedShrinkGF =
    wSum > 0 ? (wGF + priorWeight * leagueAvgGF) / (wSum + priorWeight) : null;
  const decayedShrinkGA =
    wSum > 0 ? (wGA + priorWeight * leagueAvgGA) / (wSum + priorWeight) : null;

  let restDays = null;
  const lastDt = new Date(finished[0].utcDate);
  if (!Number.isNaN(lastDt.getTime()) && !Number.isNaN(refDt.getTime())) {
    const diff = Math.round((refDt - lastDt) / (1000 * 60 * 60 * 24));
    if (diff >= 1 && diff <= 21) restDays = diff;
  }

  return {
    last5GF: Number((l5gf / last5.length).toFixed(2)),
    last5GA: Number((l5ga / last5.length).toFixed(2)),
    venuePJ: venueMatches.length,
    venuePG: vPG,
    venuePE: vPE,
    venuePP: vPP,
    venueGF: decayedShrinkGF != null ? Number(decayedShrinkGF.toFixed(2)) : null,
    venueGA: decayedShrinkGA != null ? Number(decayedShrinkGA.toFixed(2)) : null,
    usedSameComp,
    restDays
  };
}

/**
 * Line Shopping multi-casa sobre The Odds API:
 * Escanea todas las casas disponibles y extrae tanto la cuota preferida/promedio
 * como la MEJOR cuota del mercado (bookmaker + extra EV%).
 */
export function extractBestLineShopping(matchedEvent, preferredBookmaker, fuzzyTeamMatch) {
  if (!matchedEvent || !Array.isArray(matchedEvent.bookmakers) || matchedEvent.bookmakers.length === 0) {
    return null;
  }

  const best = {};
  const recordBest = (key, price, bookieName) => {
    const p = Number(price);
    if (!p || p <= 1.01) return;
    if (!best[key] || p > best[key].odd) {
      best[key] = { odd: Number(p.toFixed(2)), bookie: bookieName };
    }
  };

  const buckets = {
    homeWin: [],
    draw: [],
    awayWin: [],
    over25: [],
    under25: [],
    over15: [],
    under15: [],
    over35: [],
    under35: [],
    bttsYes: [],
    bttsNo: []
  };

  matchedEvent.bookmakers.forEach((bk) => {
    const bName = bk.title || bk.key;

    const h2h = bk.markets?.find((m) => m.key === 'h2h');
    if (h2h?.outcomes) {
      const ho = h2h.outcomes.find((o) => fuzzyTeamMatch(o.name, matchedEvent.home_team));
      const ao = h2h.outcomes.find((o) => fuzzyTeamMatch(o.name, matchedEvent.away_team));
      const dr = h2h.outcomes.find((o) => o.name.toLowerCase() === 'draw');
      if (ho?.price) { buckets.homeWin.push(ho.price); recordBest('homeWin', ho.price, bName); }
      if (dr?.price) { buckets.draw.push(dr.price); recordBest('draw', dr.price, bName); }
      if (ao?.price) { buckets.awayWin.push(ao.price); recordBest('awayWin', ao.price, bName); }
    }

    const tot = bk.markets?.find((m) => m.key === 'totals');
    if (tot?.outcomes) {
      tot.outcomes.forEach((o) => {
        const pt = Number(o.point);
        if (o.name === 'Over' && pt === 2.5) { buckets.over25.push(o.price); recordBest('over25', o.price, bName); }
        if (o.name === 'Under' && pt === 2.5) { buckets.under25.push(o.price); recordBest('under25', o.price, bName); }
        if (o.name === 'Over' && pt === 1.5) { buckets.over15.push(o.price); recordBest('over15', o.price, bName); }
        if (o.name === 'Under' && pt === 1.5) { buckets.under15.push(o.price); recordBest('under15', o.price, bName); }
        if (o.name === 'Over' && pt === 3.5) { buckets.over35.push(o.price); recordBest('over35', o.price, bName); }
        if (o.name === 'Under' && pt === 3.5) { buckets.under35.push(o.price); recordBest('under35', o.price, bName); }
      });
    }

    const bttsM = bk.markets?.find((m) => m.key === 'btts');
    if (bttsM?.outcomes) {
      const by = bttsM.outcomes.find((o) => o.name.toLowerCase() === 'yes');
      const bn = bttsM.outcomes.find((o) => o.name.toLowerCase() === 'no');
      if (by?.price) { buckets.bttsYes.push(by.price); recordBest('bttsYes', by.price, bName); }
      if (bn?.price) { buckets.bttsNo.push(bn.price); recordBest('bttsNo', bn.price, bName); }
    }
  });

  const avg = (arr) => (arr.length ? Number((arr.reduce((x, y) => x + y, 0) / arr.length).toFixed(2)) : null);

  // Calcular extra EV% por elegir la mejor casa vs promedio de mercado
  Object.keys(best).forEach((k) => {
    const avgOdd = avg(buckets[k]);
    if (avgOdd && best[k].odd > avgOdd) {
      best[k].extraEvPct = Number((((best[k].odd / avgOdd) - 1) * 100).toFixed(1));
    } else {
      best[k].extraEvPct = 0;
    }
  });

  // Cuota base seleccionada (casa preferida o promedio)
  const chosenOdds = {};
  let sourceName = 'Promedio Mercado';
  if (preferredBookmaker === 'average') {
    Object.keys(buckets).forEach((k) => {
      const val = avg(buckets[k]);
      if (val) chosenOdds[k] = val;
    });
  } else {
    const chosen =
      matchedEvent.bookmakers.find((b) => b.key.toLowerCase().includes(preferredBookmaker)) ||
      matchedEvent.bookmakers[0];
    sourceName = chosen.title || chosen.key;

    const h2h = chosen.markets?.find((m) => m.key === 'h2h');
    if (h2h?.outcomes) {
      const ho = h2h.outcomes.find((o) => fuzzyTeamMatch(o.name, matchedEvent.home_team));
      const ao = h2h.outcomes.find((o) => fuzzyTeamMatch(o.name, matchedEvent.away_team));
      const dr = h2h.outcomes.find((o) => o.name.toLowerCase() === 'draw');
      if (ho?.price && dr?.price && ao?.price) {
        chosenOdds.homeWin = Number(ho.price);
        chosenOdds.draw = Number(dr.price);
        chosenOdds.awayWin = Number(ao.price);
      }
    }
    const tot = chosen.markets?.find((m) => m.key === 'totals');
    if (tot?.outcomes) {
      const ov25 = tot.outcomes.find((o) => o.name === 'Over' && Number(o.point) === 2.5);
      const un25 = tot.outcomes.find((o) => o.name === 'Under' && Number(o.point) === 2.5);
      if (ov25?.price && un25?.price) {
        chosenOdds.over25 = Number(ov25.price);
        chosenOdds.under25 = Number(un25.price);
      }
    }
    const bttsM = chosen.markets?.find((m) => m.key === 'btts');
    if (bttsM?.outcomes) {
      const by = bttsM.outcomes.find((o) => o.name.toLowerCase() === 'yes');
      const bn = bttsM.outcomes.find((o) => o.name.toLowerCase() === 'no');
      if (by?.price && bn?.price) {
        chosenOdds.bttsYes = Number(by.price);
        chosenOdds.bttsNo = Number(bn.price);
      }
    }

    // Fallback inteligente: si la casa preferida no publicó algún mercado (ej. totals o btts),
    // usar el promedio REAL del resto de casas devueltas por The Odds API en lugar de dejar cuota estimada.
    if (!chosenOdds.homeWin && avg(buckets.homeWin) && avg(buckets.draw) && avg(buckets.awayWin)) {
      chosenOdds.homeWin = avg(buckets.homeWin);
      chosenOdds.draw = avg(buckets.draw);
      chosenOdds.awayWin = avg(buckets.awayWin);
    }
    if (!chosenOdds.over25 && avg(buckets.over25) && avg(buckets.under25)) {
      chosenOdds.over25 = avg(buckets.over25);
      chosenOdds.under25 = avg(buckets.under25);
    }
    if (!chosenOdds.bttsYes && avg(buckets.bttsYes) && avg(buckets.bttsNo)) {
      chosenOdds.bttsYes = avg(buckets.bttsYes);
      chosenOdds.bttsNo = avg(buckets.bttsNo);
    }
  }

  return {
    sourceName,
    bookmakersCount: matchedEvent.bookmakers.length,
    chosenOdds,
    bestLines: best
  };
}

/**
 * Construye mercados derivados exactos desde la matriz Dixon-Coles 7x7:
 * - Doble Oportunidad (1X, X2, 12)
 * - Empate No Acción (DNB Local, DNB Visita)
 * - Over/Under 1.5 Goles y Over/Under 3.5 Goles
 * Las cuotas se derivan matemáticamente de las cuotas reales 1X2 / O2.5 (con margen típico 4.5%)
 * o usan las líneas exactas de The Odds API si existen.
 */
export function buildDerivedDixonColesMarkets(matrix, activeMatch, odds, dv1X2, dvOU25, oddsSources, bestLines = {}) {
  let pH = 0;
  let pD = 0;
  let pA = 0;
  let pO15 = 0;
  let pO35 = 0;

  for (let h = 0; h <= 6; h++) {
    for (let a = 0; a <= 6; a++) {
      const p = matrix[h][a].probPct;
      if (h > a) pH += p;
      else if (h === a) pD += p;
      else pA += p;
      if (h + a >= 2) pO15 += p;
      if (h + a >= 4) pO35 += p;
    }
  }

  const h2hReal = Boolean(oddsSources?.h2h);
  const totalsReal = Boolean(oddsSources?.totals);
  const fairH = (dv1X2?.fairPcts?.[0] || 33.3) / 100;
  const fairD = (dv1X2?.fairPcts?.[1] || 33.3) / 100;
  const fairA = (dv1X2?.fairPcts?.[2] || 33.3) / 100;
  const marginFactor = 0.955; // ~4.5% overround estándar de casa en derivados

  const toBookOdd = (fairProb) =>
    Number(Math.max(1.06, Math.min(15.0, marginFactor / Math.max(0.05, fairProb))).toFixed(2));

  // Doble Oportunidad derivada de 1X2
  const fair1X = Math.min(0.95, fairH + fairD);
  const fairX2 = Math.min(0.95, fairD + fairA);
  const fair12 = Math.min(0.95, fairH + fairA);

  // DNB (Draw No Bet) derivado de 1X2
  const fairDnbH = fairH / Math.max(0.05, fairH + fairA);
  const fairDnbA = fairA / Math.max(0.05, fairH + fairA);
  const modelDnbH = (pH / Math.max(0.1, pH + pA)) * 100;
  const modelDnbA = (pA / Math.max(0.1, pH + pA)) * 100;

  // Líneas 1.5 y 3.5 goles (si The Odds API trae línea exacta la usamos; si no, derivamos de O2.5)
  const fairO25 = (dvOU25?.fairPcts?.[0] || 50) / 100;
  const shiftO15 = Math.max(0.55, Math.min(0.92, (pO15 / 100) * 0.65 + Math.min(0.92, fairO25 + 0.24) * 0.35));
  const shiftO35 = Math.max(0.08, Math.min(0.65, (pO35 / 100) * 0.65 + Math.max(0.08, fairO25 - 0.23) * 0.35));

  const oddO15 = bestLines?.over15?.odd || toBookOdd(shiftO15);
  const oddU15 = bestLines?.under15?.odd || toBookOdd(1 - shiftO15);
  const oddO35 = bestLines?.over35?.odd || toBookOdd(shiftO35);
  const oddU35 = bestLines?.under35?.odd || toBookOdd(1 - shiftO35);

  return [
    {
      key: 'dc1X',
      label: `Doble Oportunidad ${activeMatch.homeTeam.name} o Empate (1X)`,
      group: 'Derivados',
      oddsGroup: 'h2h',
      isDerived: true,
      baseProb: Math.min(96, pH + pD),
      odd: toBookOdd(fair1X),
      fairMarket: Number((fair1X * 100).toFixed(1)),
      vig: dv1X2.vigPct,
      sign: 0.6,
      hasRealOddsOverride: h2hReal
    },
    {
      key: 'dcX2',
      label: `Doble Oportunidad Empate o ${activeMatch.awayTeam.name} (X2)`,
      group: 'Derivados',
      oddsGroup: 'h2h',
      isDerived: true,
      baseProb: Math.min(96, pD + pA),
      odd: toBookOdd(fairX2),
      fairMarket: Number((fairX2 * 100).toFixed(1)),
      vig: dv1X2.vigPct,
      sign: -0.6,
      hasRealOddsOverride: h2hReal
    },
    {
      key: 'dnbHome',
      label: `Sin Empate (DNB) ${activeMatch.homeTeam.name}`,
      group: 'Derivados',
      oddsGroup: 'h2h',
      isDerived: true,
      baseProb: modelDnbH,
      odd: toBookOdd(fairDnbH),
      fairMarket: Number((fairDnbH * 100).toFixed(1)),
      vig: dv1X2.vigPct,
      sign: 0.85,
      hasRealOddsOverride: h2hReal
    },
    {
      key: 'dnbAway',
      label: `Sin Empate (DNB) ${activeMatch.awayTeam.name}`,
      group: 'Derivados',
      oddsGroup: 'h2h',
      isDerived: true,
      baseProb: modelDnbA,
      odd: toBookOdd(fairDnbA),
      fairMarket: Number((fairDnbA * 100).toFixed(1)),
      vig: dv1X2.vigPct,
      sign: -0.85,
      hasRealOddsOverride: h2hReal
    },
    {
      key: 'over15',
      label: 'Más de 1.5 Goles',
      group: 'Derivados',
      oddsGroup: 'totals',
      isDerived: !bestLines?.over15?.odd,
      baseProb: pO15,
      odd: oddO15,
      fairMarket: Number((shiftO15 * 100).toFixed(1)),
      vig: dvOU25.vigPct,
      sign: 0.15,
      hasRealOddsOverride: totalsReal || Boolean(bestLines?.over15?.odd)
    },
    {
      key: 'under35',
      label: 'Menos de 3.5 Goles',
      group: 'Derivados',
      oddsGroup: 'totals',
      isDerived: !bestLines?.under35?.odd,
      baseProb: 100 - pO35,
      odd: oddU35,
      fairMarket: Number(((1 - shiftO35) * 100).toFixed(1)),
      vig: dvOU25.vigPct,
      sign: -0.15,
      hasRealOddsOverride: totalsReal || Boolean(bestLines?.under35?.odd)
    },
    {
      key: 'over35',
      label: 'Más de 3.5 Goles',
      group: 'Derivados',
      oddsGroup: 'totals',
      isDerived: !bestLines?.over35?.odd,
      baseProb: pO35,
      odd: oddO35,
      fairMarket: Number((shiftO35 * 100).toFixed(1)),
      vig: dvOU25.vigPct,
      sign: 0.2,
      hasRealOddsOverride: totalsReal || Boolean(bestLines?.over35?.odd)
    },
    {
      key: 'under15',
      label: 'Menos de 1.5 Goles',
      group: 'Derivados',
      oddsGroup: 'totals',
      isDerived: !bestLines?.under15?.odd,
      baseProb: 100 - pO15,
      odd: oddU15,
      fairMarket: Number(((1 - shiftO15) * 100).toFixed(1)),
      vig: dvOU25.vigPct,
      sign: -0.15,
      hasRealOddsOverride: totalsReal || Boolean(bestLines?.under15?.odd)
    }
  ];
}

/**
 * Calcula métricas de retorno, riesgo (desviación estándar), Sharpe deportivo
 * y tasa de crecimiento logarítmico de Kelly (G) para una apuesta individual.
 */
export function computeRiskMetrics(probPct, decimalOdd, kellyFraction = 0.25, maxStakePct = 4.0) {
  const p = Math.max(0.001, Math.min(0.999, Number(probPct) / 100));
  const o = Math.max(1.01, Number(decimalOdd) || 1.01);
  const q = 1 - p;

  const mu = p * (o - 1) - q;
  const evPct = mu * 100;
  const variance = p * Math.pow(o - 1 - mu, 2) + q * Math.pow(-1 - mu, 2);
  const sigma = Math.sqrt(Math.max(1e-9, variance));
  const sharpe = mu / sigma;

  let stakePct = 0;
  if (mu > 0 && o > 1) {
    const fullKelly = mu / (o - 1);
    stakePct = Math.min(maxStakePct, Math.max(0, fullKelly * kellyFraction * 100));
  }
  const f = Math.min(0.95, Math.max(0, stakePct / 100));

  const growthRate =
    f > 0 && 1 - f > 0 && 1 + f * (o - 1) > 0
      ? p * Math.log(1 + f * (o - 1)) + q * Math.log(1 - f)
      : 0;

  const objectiveScore = growthRate * 1000 + sharpe * 10;

  let varianceLevel = 'Baja';
  if (sigma >= 1.65 || p < 0.3) varianceLevel = 'Alta';
  else if (sigma >= 1.05 || p < 0.5) varianceLevel = 'Media';

  return {
    mu: Number(mu.toFixed(4)),
    sigma: Number(sigma.toFixed(3)),
    sharpe: Number(sharpe.toFixed(3)),
    growthRate: Number((growthRate * 100).toFixed(4)),
    growthRaw: growthRate,
    objectiveScore: Number(objectiveScore.toFixed(4)),
    varianceLevel,
    stakePct: Number(stakePct.toFixed(2)),
    evPct: Number(evPct.toFixed(2))
  };
}

/**
 * Clasifica un mercado evaluado bajo las restricciones duras del perfil de riesgo.
 */
export function classifyMarketByProfile(market, profile) {
  if (market.contraReason) {
    return {
      verdict: 'avoid',
      reason: `Trampa detectada (Paso 06): ${market.contraReason}`
    };
  }

  if (market.unverifiedBlockReason) {
    return {
      verdict: 'avoid',
      reason: market.unverifiedBlockReason
    };
  }

  const p = Number(market.prob);
  const o = Number(market.odd);
  const ev = Number(market.evPct);

  if (ev > 0 && (p < profile.minProbPct || o > profile.maxOdd)) {
    const causes = [];
    if (p < profile.minProbPct) causes.push(`probabilidad ${p}% < ${profile.minProbPct}%`);
    if (o > profile.maxOdd) causes.push(`cuota @${o.toFixed(2)} > @${profile.maxOdd.toFixed(2)}`);
    return {
      verdict: 'longshot',
      reason: `Aislado en Longshots (${causes.join(' · ')}). Alta varianza (σ=${market.sigma}).`
    };
  }

  if (ev > 0 && o < profile.minOdd) {
    return {
      verdict: 'caution',
      reason: `Cuota @${o.toFixed(2)} inferior al mínimo del perfil (@${profile.minOdd.toFixed(2)}).`
    };
  }

  if (ev >= profile.minEvPct && p >= profile.minProbPct && o >= profile.minOdd && o <= profile.maxOdd) {
    return {
      verdict: 'recommended',
      reason: `+${ev}% EV · Sharpe ${market.sharpe} · Crecimiento G=${market.growthRate}%`
    };
  }

  if (ev >= 0) {
    return {
      verdict: 'caution',
      reason: `Valor marginal (+${ev}% EV vs mínimo +${profile.minEvPct}%). Esperar mejor cuota.`
    };
  }

  return {
    verdict: 'avoid',
    reason: `Sin valor (${ev}% EV vs implícita ${market.impliedPct}%).`
  };
}

/**
 * Asignación Óptima de Capital Diario (Problema de la Mochila / Budget Constraint).
 */
export function allocateDailyBudget(picks, maxDailyExposurePct, maxStakePerPickPct) {
  if (!Array.isArray(picks) || picks.length === 0) {
    return {
      picks: [],
      rawTotalExposurePct: 0,
      allocatedTotalExposurePct: 0,
      wasScaled: false
    };
  }

  const rawTotal = picks.reduce((acc, p) => acc + Math.max(0, Number(p.stakePct || 0)), 0);

  if (rawTotal <= maxDailyExposurePct || rawTotal <= 0) {
    return {
      picks: picks.map((p) => ({
        ...p,
        allocatedStakePct: Number(p.stakePct.toFixed(2)),
        wasBudgetScaled: false
      })),
      rawTotalExposurePct: Number(rawTotal.toFixed(2)),
      allocatedTotalExposurePct: Number(rawTotal.toFixed(2)),
      wasScaled: false
    };
  }

  const weights = picks.map((p) => Math.max(1e-5, Number(p.growthRaw || 0)));
  let remainingBudget = maxDailyExposurePct;
  const allocated = new Array(picks.length).fill(0);
  const capped = new Array(picks.length).fill(false);

  for (let iter = 0; iter < picks.length; iter++) {
    let activeWeightSum = 0;
    for (let i = 0; i < picks.length; i++) {
      if (!capped[i]) activeWeightSum += weights[i];
    }
    if (activeWeightSum <= 0 || remainingBudget <= 1e-6) break;

    let anyNewlyCapped = false;
    for (let i = 0; i < picks.length; i++) {
      if (capped[i]) continue;
      const cap = Math.min(maxStakePerPickPct, Number(picks[i].stakePct || maxStakePerPickPct));
      const share = (weights[i] / activeWeightSum) * remainingBudget;
      if (share >= cap) {
        allocated[i] = cap;
        remainingBudget -= cap;
        capped[i] = true;
        anyNewlyCapped = true;
      }
    }

    if (!anyNewlyCapped) {
      for (let i = 0; i < picks.length; i++) {
        if (!capped[i]) {
          allocated[i] = (weights[i] / activeWeightSum) * remainingBudget;
        }
      }
      remainingBudget = 0;
      break;
    }
  }

  const finalPicks = picks.map((p, idx) => ({
    ...p,
    allocatedStakePct: Number(allocated[idx].toFixed(2)),
    wasBudgetScaled: true
  }));
  const allocatedTotal = finalPicks.reduce((acc, p) => acc + p.allocatedStakePct, 0);

  return {
    picks: finalPicks,
    rawTotalExposurePct: Number(rawTotal.toFixed(2)),
    allocatedTotalExposurePct: Number(allocatedTotal.toFixed(2)),
    wasScaled: true
  };
}

/**
 * Extrae el escenario más probable del partido (1X2 y línea de goles 2.5).
 */
export function getMostProbableScenario(markets) {
  const m1x2 = markets.filter((m) => m.group === '1X2');
  const mGoals = markets.filter((m) => m.key === 'over25' || m.key === 'under25');

  const top1x2 = m1x2.length ? [...m1x2].sort((a, b) => b.prob - a.prob)[0] : null;
  const topGoals = mGoals.length ? [...mGoals].sort((a, b) => b.prob - a.prob)[0] : null;

  return { top1x2, topGoals };
}

/**
 * Optimizador Combinatorio de Parlays 2.0 (Investigación de Operaciones).
 * Soporta:
 * - Independencia estricta: máx 1 pata por partido
 * - Mercados derivados Dixon-Coles (1X, X2, DNB, O/U 1.5, O/U 3.5)
 * - Partidos fijados obligatorios (pinnedMatchIds) y exclusión de empates (excludeDraws)
 * - Control anti-concentración por partido (existingMatchExposureMap)
 */
export function optimizeParlays(matchEntries, profile, options = {}) {
  const {
    pinnedMatchIds = [],
    excludeDraws = false,
    allowDerivedMarkets = true,
    existingMatchExposureMap = {}
  } = options;

  const safeMatches = (matchEntries || []).filter(
    (entry) => entry && !entry.isSafeModeLocked && Array.isArray(entry.markets)
  );

  const stats = {
    totalEvaluated: 0,
    rejectedByProb: 0,
    rejectedByOdd: 0,
    rejectedByEv: 0,
    rejectedByPinned: 0,
    matchesWithoutRealOdds: 0,
    bestNearMiss: null
  };

  if (safeMatches.length < profile.parlayMinLegs) {
    return {
      parlays: [],
      eligibleMatchesCount: safeMatches.length,
      blockedMatchesCount: (matchEntries || []).length - safeMatches.length,
      stats
    };
  }

  const pinnedSet = new Set(pinnedMatchIds);
  const maxPerMatch = profile.maxMatchExposurePct || 6.0;

  const perMatchCandidates = safeMatches
    .map((entry) => {
      const hasAnyRealOdds = entry.markets.some((m) => m.hasRealOdds && m.hasRealStats);
      if (!hasAnyRealOdds) stats.matchesWithoutRealOdds += 1;

      const allMarkets = [
        ...entry.markets,
        ...(allowDerivedMarkets && Array.isArray(entry.derivedMarkets) ? entry.derivedMarkets : [])
      ];

      const valid = allMarkets
        .filter((m) => {
          if (m.contraReason || m.unverifiedBlockReason) return false;
          if (!m.hasRealOdds || !m.hasRealStats) return false;
          if (excludeDraws && m.key === 'draw') return false;
          return m.prob >= Math.max(22, profile.minProbPct - 15) && m.evPct >= -3.5 && m.odd >= 1.12;
        })
        .sort((a, b) => b.objectiveScore - a.objectiveScore)
        .slice(0, 3)
        .map((m) => ({
          matchId: entry.matchId,
          matchLabel: entry.matchLabel,
          leagueName: entry.leagueName,
          date: entry.date,
          marketKey: m.key,
          marketLabel: m.label,
          isDerived: Boolean(m.isDerived),
          bestBookie: m.bestBookie || null,
          extraEvPct: m.extraEvPct || 0,
          probPct: m.prob,
          odd: m.odd,
          evPct: m.evPct,
          sharpe: m.sharpe
        }));
      return valid;
    })
    .filter((list) => list.length > 0);

  if (perMatchCandidates.length < profile.parlayMinLegs) {
    return {
      parlays: [],
      eligibleMatchesCount: perMatchCandidates.length,
      blockedMatchesCount: (matchEntries || []).length - safeMatches.length,
      stats
    };
  }

  // Asegurar que los partidos fijados estén al principio del pool
  const sortedPool = [...perMatchCandidates].sort((a, b) => {
    const aPin = pinnedSet.has(a[0].matchId) ? 0 : 1;
    const bPin = pinnedSet.has(b[0].matchId) ? 0 : 1;
    return aPin - bPin;
  });

  const pool = sortedPool.slice(0, 10);
  const results = [];

  const evaluateCombo = (legs) => {
    // Verificar que todos los partidos fijados estén incluidos
    if (pinnedSet.size > 0) {
      const legMatchIds = new Set(legs.map((l) => l.matchId));
      for (const pid of pinnedSet) {
        if (!legMatchIds.has(pid)) {
          stats.rejectedByPinned += 1;
          return;
        }
      }
    }

    stats.totalEvaluated += 1;
    const jointProb = legs.reduce((acc, l) => acc * (l.probPct / 100), 1);
    const jointProbPct = jointProb * 100;
    const combinedOdd = legs.reduce((acc, l) => acc * l.odd, 1);
    const combinedEv = jointProb * combinedOdd - 1;
    const combinedEvPct = combinedEv * 100;

    if (!stats.bestNearMiss || combinedEvPct > stats.bestNearMiss.combinedEvPct) {
      const missedRules = [];
      if (jointProbPct < profile.parlayMinProbPct) {
        missedRules.push(`Prob. ${jointProbPct.toFixed(1)}% < ${profile.parlayMinProbPct}%`);
      }
      if (combinedOdd < profile.parlayMinOdd) {
        missedRules.push(`Cuota @${combinedOdd.toFixed(2)} < @${profile.parlayMinOdd.toFixed(2)}`);
      } else if (combinedOdd > profile.parlayMaxOdd) {
        missedRules.push(`Cuota @${combinedOdd.toFixed(2)} > @${profile.parlayMaxOdd.toFixed(2)}`);
      }
      if (combinedEvPct <= 0) {
        missedRules.push(`EV combinado ${combinedEvPct.toFixed(2)}% ≤ 0%`);
      }
      stats.bestNearMiss = {
        legs: [...legs],
        legCount: legs.length,
        jointProbPct: Number(jointProbPct.toFixed(1)),
        combinedOdd: Number(combinedOdd.toFixed(2)),
        combinedEvPct: Number(combinedEvPct.toFixed(2)),
        missedRules
      };
    }

    if (jointProbPct < profile.parlayMinProbPct) {
      stats.rejectedByProb += 1;
      return;
    }
    if (combinedOdd < profile.parlayMinOdd || combinedOdd > profile.parlayMaxOdd) {
      stats.rejectedByOdd += 1;
      return;
    }
    if (combinedEvPct <= 0) {
      stats.rejectedByEv += 1;
      return;
    }

    const parlayKellyFrac = profile.kellyFraction * profile.parlayKellyDiscount;
    const metrics = computeRiskMetrics(
      jointProbPct,
      combinedOdd,
      parlayKellyFrac,
      profile.parlayMaxStakePct
    );

    // Control anti-concentración: limitar stake si algún partido ya tiene exposición en Bitácora
    let allowedByEventCap = profile.parlayMaxStakePct;
    let exposureCappedByMatch = null;
    legs.forEach((l) => {
      const used = Number(existingMatchExposureMap[l.matchLabel] || 0);
      const room = Math.max(0, maxPerMatch - used);
      if (room < allowedByEventCap) {
        allowedByEventCap = room;
        exposureCappedByMatch = l.matchLabel;
      }
    });

    const baseStake = metrics.stakePct > 0 ? Math.max(0.25, metrics.stakePct) : 0.25;
    const finalStake = Number(Math.min(profile.parlayMaxStakePct, allowedByEventCap, baseStake).toFixed(2));

    results.push({
      id: legs.map((l) => `${l.matchId}:${l.marketKey}`).join('|'),
      legs: [...legs],
      legCount: legs.length,
      jointProbPct: Number(jointProbPct.toFixed(1)),
      combinedOdd: Number(combinedOdd.toFixed(2)),
      combinedEvPct: Number(combinedEvPct.toFixed(2)),
      sigma: metrics.sigma,
      sharpe: metrics.sharpe,
      growthRate: metrics.growthRate,
      growthRaw: metrics.growthRaw,
      objectiveScore: metrics.objectiveScore,
      varianceLevel: metrics.varianceLevel,
      stakePct: finalStake,
      exposureCappedByMatch: finalStake < baseStake ? exposureCappedByMatch : null
    });
  };

  const maxLegs = Math.min(profile.parlayMaxLegs, pool.length);
  const minLegs = Math.max(profile.parlayMinLegs, pinnedSet.size);

  const dfs = (matchIdx, currentLegs) => {
    if (currentLegs.length >= minLegs) {
      evaluateCombo(currentLegs);
    }
    if (currentLegs.length === maxLegs || matchIdx >= pool.length) return;

    for (let i = matchIdx; i < pool.length; i++) {
      if (currentLegs.length + (pool.length - i) < minLegs) break;
      const options = pool[i];
      for (let j = 0; j < options.length; j++) {
        currentLegs.push(options[j]);
        dfs(i + 1, currentLegs);
        currentLegs.pop();
      }
    }
  };

  dfs(0, []);
  results.sort((a, b) => b.objectiveScore - a.objectiveScore);

  return {
    parlays: results.slice(0, 8),
    eligibleMatchesCount: perMatchCandidates.length,
    blockedMatchesCount: (matchEntries || []).length - safeMatches.length,
    stats
  };
}

/**
 * Simulador Monte Carlo de Portafolio Diario (10,000 simulaciones).
 * Evalúa el riesgo real conjunto de las apuestas del día:
 * - Probabilidad de terminar el día en verde
 * - VaR 95% (peor caída en el 5% de días malos)
 * - Percentil 90 (escenario alcista)
 * - Proyección de bankroll a 30 y 90 jornadas
 */
export function runMonteCarloPortfolio(tickets, bankroll, trials = 10000) {
  const valid = (tickets || []).filter((t) => t.stakePct > 0 && t.probPct > 0 && t.odd > 1.01);
  if (valid.length === 0 || !bankroll) return null;

  // PRNG determinístico rápido (Mulberry32) para resultados estables sin saltos visuales
  let seed = 0x9e3779b9 ^ (valid.length * 2654435761);
  const rand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const dailyReturnsPct = new Float64Array(trials);
  let greenDays = 0;
  let sumReturnPct = 0;

  for (let i = 0; i < trials; i++) {
    let dayPnlPct = 0;
    for (let j = 0; j < valid.length; j++) {
      const tk = valid[j];
      if (rand() < tk.probPct / 100) {
        dayPnlPct += tk.stakePct * (tk.odd - 1);
      } else {
        dayPnlPct -= tk.stakePct;
      }
    }
    dailyReturnsPct[i] = dayPnlPct;
    sumReturnPct += dayPnlPct;
    if (dayPnlPct > 0) greenDays += 1;
  }

  dailyReturnsPct.sort();
  const var95Pct = dailyReturnsPct[Math.floor(trials * 0.05)];
  const medianPct = dailyReturnsPct[Math.floor(trials * 0.5)];
  const p90Pct = dailyReturnsPct[Math.floor(trials * 0.9)];
  const expectedProfitPct = sumReturnPct / trials;

  // Proyección compuesta a 30 y 90 jornadas (muestreando días de la distribución empírica)
  const projectHorizon = (days) => {
    const horizonTrials = 1500;
    const finals = new Float64Array(horizonTrials);
    for (let i = 0; i < horizonTrials; i++) {
      let equity = bankroll;
      for (let d = 0; d < days; d++) {
        const samplePct = dailyReturnsPct[Math.floor(rand() * trials)];
        equity = Math.max(0, equity * (1 + samplePct / 100));
      }
      finals[i] = equity;
    }
    finals.sort();
    return {
      p10: Math.round(finals[Math.floor(horizonTrials * 0.1)]),
      p50: Math.round(finals[Math.floor(horizonTrials * 0.5)]),
      p90: Math.round(finals[Math.floor(horizonTrials * 0.9)])
    };
  };

  return {
    trials,
    ticketCount: valid.length,
    totalRiskPct: Number(valid.reduce((s, t) => s + t.stakePct, 0).toFixed(2)),
    probGreenDayPct: Number(((greenDays / trials) * 100).toFixed(1)),
    expectedProfitPct: Number(expectedProfitPct.toFixed(2)),
    expectedProfitMoney: Math.round((bankroll * expectedProfitPct) / 100),
    var95Pct: Number(var95Pct.toFixed(2)),
    var95Money: Math.round((bankroll * var95Pct) / 100),
    medianPct: Number(medianPct.toFixed(2)),
    p90Pct: Number(p90Pct.toFixed(2)),
    p90Money: Math.round((bankroll * p90Pct) / 100),
    horizon30d: projectHorizon(30),
    horizon90d: projectHorizon(90)
  };
}
