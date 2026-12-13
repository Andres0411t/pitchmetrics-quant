// ============================================================================
// MOTOR DE OPTIMIZACIÓN DE PORTAFOLIO Y GESTIÓN DE RIESGO
// Investigación de Operaciones · Media-Varianza (Sharpe) · Crecimiento Kelly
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
 * Calcula métricas de retorno, riesgo (desviación estándar), Sharpe deportivo
 * y tasa de crecimiento logarítmico de Kelly (G) para una apuesta individual.
 */
export function computeRiskMetrics(probPct, decimalOdd, kellyFraction = 0.25, maxStakePct = 4.0) {
  const p = Math.max(0.001, Math.min(0.999, Number(probPct) / 100));
  const o = Math.max(1.01, Number(decimalOdd) || 1.01);
  const q = 1 - p;

  // Retorno esperado por unidad apostada: mu = p*(o - 1) - (1 - p)
  const mu = p * (o - 1) - q;
  const evPct = mu * 100;

  // Varianza y desviación estándar (riesgo)
  const variance = p * Math.pow(o - 1 - mu, 2) + q * Math.pow(-1 - mu, 2);
  const sigma = Math.sqrt(Math.max(1e-9, variance));

  // Índice de Sharpe / Eficiencia deportiva: S = mu / sigma
  const sharpe = mu / sigma;

  // Fracción de Kelly acotada al tope del perfil
  let stakePct = 0;
  if (mu > 0 && o > 1) {
    const fullKelly = mu / (o - 1);
    stakePct = Math.min(maxStakePct, Math.max(0, fullKelly * kellyFraction * 100));
  }
  const f = Math.min(0.95, Math.max(0, stakePct / 100));

  // Tasa de crecimiento logarítmico (Kelly Growth Rate):
  // G = p * ln(1 + f*(o - 1)) + (1 - p) * ln(1 - f)
  const growthRate =
    f > 0 && 1 - f > 0 && 1 + f * (o - 1) > 0
      ? p * Math.log(1 + f * (o - 1)) + q * Math.log(1 - f)
      : 0;

  // Función objetivo compuesta (premia crecimiento logarítmico + eficiencia por unidad de riesgo)
  const objectiveScore = growthRate * 1000 + sharpe * 10;

  // Clasificación legible de varianza
  let varianceLevel = 'Baja';
  if (sigma >= 1.65 || p < 0.3) varianceLevel = 'Alta';
  else if (sigma >= 1.05 || p < 0.5) varianceLevel = 'Media';

  return {
    mu: Number(mu.toFixed(4)),
    sigma: Number(sigma.toFixed(3)),
    sharpe: Number(sharpe.toFixed(3)),
    growthRate: Number((growthRate * 100).toFixed(4)), // en % de crecimiento logarítmico
    growthRaw: growthRate,
    objectiveScore: Number(objectiveScore.toFixed(4)),
    varianceLevel,
    stakePct: Number(stakePct.toFixed(2)),
    evPct: Number(evPct.toFixed(2))
  };
}

/**
 * Clasifica un mercado evaluado bajo las restricciones duras del perfil de riesgo.
 * Aísla los picks de baja probabilidad / cuota muy alta en 'longshot' para no contaminar 'recommended'.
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

  // Regla de aislamiento: +EV positivo pero fuera de restricciones duras de probabilidad o cuota alta
  if (ev > 0 && (p < profile.minProbPct || o > profile.maxOdd)) {
    const causes = [];
    if (p < profile.minProbPct) causes.push(`probabilidad ${p}% < ${profile.minProbPct}%`);
    if (o > profile.maxOdd) causes.push(`cuota @${o.toFixed(2)} > @${profile.maxOdd.toFixed(2)}`);
    return {
      verdict: 'longshot',
      reason: `Aislado en Longshots (${causes.join(' · ')}). Alta varianza (σ=${market.sigma}).`
    };
  }

  // Cuota demasiado baja para el perfil
  if (ev > 0 && o < profile.minOdd) {
    return {
      verdict: 'caution',
      reason: `Cuota @${o.toFixed(2)} inferior al mínimo del perfil (@${profile.minOdd.toFixed(2)}).`
    };
  }

  // Cumple todas las restricciones duras del perfil
  if (ev >= profile.minEvPct && p >= profile.minProbPct && o >= profile.minOdd && o <= profile.maxOdd) {
    return {
      verdict: 'recommended',
      reason: `+${ev}% EV · Sharpe ${market.sharpe} · Crecimiento G=${market.growthRate}%`
    };
  }

  // Zona marginal: EV positivo pero por debajo del mínimo del perfil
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
 * Si la suma de stakes supera maxDailyExposurePct, reasigna proporcionalmente
 * ponderando por tasa de crecimiento logarítmico G (respetando el tope individual).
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

  // Ponderación por tasa de crecimiento G (con piso positivo para no anular picks válidos)
  const weights = picks.map((p) => Math.max(1e-5, Number(p.growthRaw || 0)));
  let remainingBudget = maxDailyExposurePct;
  const allocated = new Array(picks.length).fill(0);
  const capped = new Array(picks.length).fill(false);

  // Water-filling iterativo respetando tope individual de cada pick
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
 * Extrae el escenario más probable del partido (1X2 y línea de goles 2.5)
 * para mostrar contexto claro separado de las recomendaciones de valor.
 */
export function getMostProbableScenario(markets) {
  const m1x2 = markets.filter((m) => m.group === '1X2');
  const mGoals = markets.filter((m) => m.key === 'over25' || m.key === 'under25');

  const top1x2 = m1x2.length
    ? [...m1x2].sort((a, b) => b.prob - a.prob)[0]
    : null;
  const topGoals = mGoals.length
    ? [...mGoals].sort((a, b) => b.prob - a.prob)[0]
    : null;

  return { top1x2, topGoals };
}

/**
 * Optimizador Combinatorio de Parlays / Combinadas (Investigación de Operaciones).
 * Restricción crítica de independencia: máximo 1 selección por partido.
 * Evalúa combinaciones válidas de 2 a 4 patas según las restricciones del perfil.
 */
export function optimizeParlays(matchEntries, profile) {
  // Filtrar solo partidos que pasan Modo Seguro (sin estadísticas de relleno)
  const safeMatches = (matchEntries || []).filter(
    (entry) => entry && !entry.isSafeModeLocked && Array.isArray(entry.markets)
  );

  const stats = {
    totalEvaluated: 0,
    rejectedByProb: 0,
    rejectedByOdd: 0,
    rejectedByEv: 0,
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

  // Seleccionar hasta 3 mejores candidatos por partido (independientes, verificados con cuota real)
  const perMatchCandidates = safeMatches
    .map((entry) => {
      const hasAnyRealOdds = entry.markets.some((m) => m.hasRealOdds && m.hasRealStats);
      if (!hasAnyRealOdds) stats.matchesWithoutRealOdds += 1;

      const valid = entry.markets
        .filter((m) => {
          if (m.contraReason || m.unverifiedBlockReason) return false;
          if (!m.hasRealOdds || !m.hasRealStats) return false;
          // Permitir patas sólidas de alta probabilidad (hasta -3.5% EV individual; el parlay final sí exige EV > 0%)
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

  // Limitar a 10 partidos top para mantener la búsqueda combinatoria instantánea (< 5ms)
  const pool = perMatchCandidates.slice(0, 10);
  const results = [];

  const evaluateCombo = (legs) => {
    stats.totalEvaluated += 1;
    const jointProb = legs.reduce((acc, l) => acc * (l.probPct / 100), 1);
    const jointProbPct = jointProb * 100;
    const combinedOdd = legs.reduce((acc, l) => acc * l.odd, 1);
    const combinedEv = jointProb * combinedOdd - 1;
    const combinedEvPct = combinedEv * 100;

    // Guardar la mejor aproximación (con sus patas y motivo exacto) si ninguna pasa todos los filtros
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

    // Restricciones duras del perfil para combinadas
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

    // Kelly conservador para combinadas: descuento adicional por riesgo compuesto
    const parlayKellyFrac = profile.kellyFraction * profile.parlayKellyDiscount;
    const metrics = computeRiskMetrics(
      jointProbPct,
      combinedOdd,
      parlayKellyFrac,
      profile.parlayMaxStakePct
    );
    // Piso operativo mínimo (0.25%) cuando EV combinado > 0 para evitar stakes redondeados a 0.00%
    const effectiveStakePct =
      metrics.stakePct > 0 ? Math.max(0.25, metrics.stakePct) : 0.25;

    results.push({
      id: legs.map((l) => `${l.matchId}:${l.marketKey}`).join('|'),
      legs,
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
      stakePct: Number(Math.min(profile.parlayMaxStakePct, effectiveStakePct).toFixed(2))
    });
  };

  // Backtracking combinatorio: máximo 1 pata por partido (independencia estricta)
  const maxLegs = Math.min(profile.parlayMaxLegs, pool.length);
  const minLegs = profile.parlayMinLegs;

  const dfs = (matchIdx, currentLegs) => {
    if (currentLegs.length >= minLegs) {
      evaluateCombo(currentLegs);
    }
    if (currentLegs.length === maxLegs || matchIdx >= pool.length) return;

    for (let i = matchIdx; i < pool.length; i++) {
      // Poda: si no quedan suficientes partidos para alcanzar minLegs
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

  // Ordenar por función objetivo (crecimiento logarítmico + Sharpe) y devolver top 8 únicas
  results.sort((a, b) => b.objectiveScore - a.objectiveScore);

  return {
    parlays: results.slice(0, 8),
    eligibleMatchesCount: perMatchCandidates.length,
    blockedMatchesCount: (matchEntries || []).length - safeMatches.length,
    stats
  };
}
