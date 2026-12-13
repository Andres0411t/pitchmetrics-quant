import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Target
} from 'lucide-react';
import {
  RISK_PROFILES,
  optimizeParlays,
  runMonteCarloPortfolio
} from '../quant/portfolioOptimizer';

export default function ParlayOptimizerTab({
  matchPool,
  selectedMatchIds,
  onToggleMatchId,
  riskProfileKey,
  activeProfile,
  onSelectProfile,
  bankroll,
  formatMoney,
  onSaveParlayToTracker,
  onGoToAnalyzer,
  onScanMatchday,
  scanState,
  fixturesCount,
  existingMatchExposureMap,
  pendingTicketsForMonteCarlo
}) {
  const [pinnedMatchIds, setPinnedMatchIds] = useState([]);
  const [excludeDraws, setExcludeDraws] = useState(false);
  const [allowDerivedMarkets, setAllowDerivedMarkets] = useState(true);

  const togglePin = (matchId) => {
    setPinnedMatchIds((prev) =>
      prev.includes(matchId) ? prev.filter((x) => x !== matchId) : [...prev, matchId]
    );
  };

  const activePoolEntries = useMemo(
    () => matchPool.filter((entry) => selectedMatchIds.includes(entry.matchId)),
    [matchPool, selectedMatchIds]
  );

  // Mantener solo pins que sigan en el pool seleccionado
  const activePins = useMemo(
    () => pinnedMatchIds.filter((id) => selectedMatchIds.includes(id)),
    [pinnedMatchIds, selectedMatchIds]
  );

  const optimization = useMemo(
    () =>
      optimizeParlays(activePoolEntries, activeProfile, {
        pinnedMatchIds: activePins,
        excludeDraws,
        allowDerivedMarkets,
        existingMatchExposureMap
      }),
    [
      activePoolEntries,
      activeProfile,
      activePins,
      excludeDraws,
      allowDerivedMarkets,
      existingMatchExposureMap
    ]
  );

  // Simulación Monte Carlo 10,000 iteraciones: combina apuestas pendientes del día + top 2 combinadas óptimas
  const monteCarlo = useMemo(() => {
    const topParlayTickets = optimization.parlays.slice(0, 2).map((p) => ({
      probPct: p.jointProbPct,
      odd: p.combinedOdd,
      stakePct: p.stakePct
    }));
    const combinedTickets = [...(pendingTicketsForMonteCarlo || []), ...topParlayTickets];
    return runMonteCarloPortfolio(combinedTickets, bankroll, 10000);
  }, [optimization.parlays, pendingTicketsForMonteCarlo, bankroll]);

  return (
    <div className="max-w-[1640px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* CABECERA, ESCÁNER DE JORNADA Y SELECTOR DE PERFIL */}
      <section className="bg-[#111113] rounded-xl border border-[#27272A] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold tracking-tight text-white">
                Optimizador Combinatorio de Parlays 2.0 (Investigación de Operaciones)
              </h2>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Independencia estricta (máx. 1 selección por partido), mercados derivados de Dixon-Coles (1X, X2, DNB, O/U 1.5, O/U 3.5),
              control anti-concentración por evento y simulación Monte Carlo de 10,000 escenarios.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onScanMatchday}
              disabled={scanState?.running || fixturesCount === 0}
              className="apple-btn apple-btn-prominent !min-h-[34px] !px-3.5 !text-xs"
            >
              {scanState?.running ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>
                {scanState?.running
                  ? `Escaneando (${scanState.done}/${scanState.total})...`
                  : `Escanear Jornada (${fixturesCount})`}
              </span>
            </button>

            <div className="apple-segmented">
              {Object.values(RISK_PROFILES).map((prof) => (
                <button
                  key={prof.id}
                  type="button"
                  aria-pressed={riskProfileKey === prof.id}
                  onClick={() => onSelectProfile(prof.id)}
                >
                  <span>{prof.name.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {scanState?.message && (
          <div className="text-[11px] font-mono text-sky-400 bg-sky-500/10 border border-sky-500/30 rounded-lg px-3 py-2">
            {scanState.message}
          </div>
        )}

        {/* CONSTRUCTOR INTERACTIVO Y RESTRICCIONES DEL PERFIL */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 pt-2 border-t border-[#27272A]">
          <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Patas</span>
            <span className="text-xs font-mono font-semibold text-white">
              {activeProfile.parlayMinLegs === activeProfile.parlayMaxLegs
                ? `${activeProfile.parlayMinLegs} patas`
                : `${activeProfile.parlayMinLegs} a ${activeProfile.parlayMaxLegs} patas`}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Cuota objetivo</span>
            <span className="text-xs font-mono font-semibold text-white">
              @{activeProfile.parlayMinOdd.toFixed(2)} – @{activeProfile.parlayMaxOdd.toFixed(2)}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Prob. mín.</span>
            <span className="text-xs font-mono font-semibold text-white">
              ≥ {activeProfile.parlayMinProbPct}%
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Tope / Evento</span>
            <span className="text-xs font-mono font-semibold text-white">
              ≤ {activeProfile.maxMatchExposurePct || 6}% bankroll
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAllowDerivedMarkets((v) => !v)}
            className={`p-2.5 rounded-lg border text-left transition-colors ${
              allowDerivedMarkets
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-[#18181B] border-[#27272A] text-zinc-400'
            }`}
          >
            <span className="block text-[10px] uppercase tracking-wider">Mercados Derivados</span>
            <span className="text-xs font-semibold">
              {allowDerivedMarkets ? '1X / DNB / O1.5 Activos' : 'Solo 1X2 y O/U 2.5'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setExcludeDraws((v) => !v)}
            className={`p-2.5 rounded-lg border text-left transition-colors ${
              excludeDraws
                ? 'bg-sky-500/10 border-sky-500/30 text-sky-400'
                : 'bg-[#18181B] border-[#27272A] text-zinc-400'
            }`}
          >
            <span className="block text-[10px] uppercase tracking-wider">Filtro Empates</span>
            <span className="text-xs font-semibold">
              {excludeDraws ? 'Empates excluidos' : 'Empates permitidos'}
            </span>
          </button>
        </div>
      </section>

      {/* SIMULADOR MONTE CARLO DEL PORTAFOLIO (10,000 ESCENARIOS) */}
      {monteCarlo && (
        <section className="bg-[#111113] rounded-xl border border-[#27272A] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#27272A]">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-100">
                Simulador Monte Carlo del Portafolio ({monteCarlo.trials.toLocaleString()} escenarios · {monteCarlo.ticketCount} tickets)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-zinc-400">
              Capital en riesgo simulado: <strong className="text-white">{monteCarlo.totalRiskPct}%</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 font-mono tabular-nums">
            <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
              <span className="block text-[10px] text-zinc-500 font-sans">Prob. Día en Verde</span>
              <span className="text-sm font-bold text-emerald-400">{monteCarlo.probGreenDayPct}%</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
              <span className="block text-[10px] text-zinc-500 font-sans">Retorno Esperado</span>
              <span className="text-sm font-bold text-white">
                {monteCarlo.expectedProfitPct >= 0 ? '+' : ''}{monteCarlo.expectedProfitPct}%
              </span>
              <span className="block text-[10px] text-zinc-400">{formatMoney(monteCarlo.expectedProfitMoney)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
              <span className="block text-[10px] text-zinc-500 font-sans">VaR 95% (Peor 5%)</span>
              <span className="text-sm font-bold text-rose-400">{monteCarlo.var95Pct}%</span>
              <span className="block text-[10px] text-zinc-400">{formatMoney(monteCarlo.var95Money)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
              <span className="block text-[10px] text-zinc-500 font-sans">Escenario P90</span>
              <span className="text-sm font-bold text-sky-400">+{monteCarlo.p90Pct}%</span>
              <span className="block text-[10px] text-zinc-400">{formatMoney(monteCarlo.p90Money)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
              <span className="block text-[10px] text-zinc-500 font-sans">Proyección 30 Jornadas</span>
              <span className="text-xs font-bold text-white block">{formatMoney(monteCarlo.horizon30d.p50)}</span>
              <span className="block text-[10px] text-zinc-400">
                P10 {formatMoney(monteCarlo.horizon30d.p10)}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
              <span className="block text-[10px] text-zinc-500 font-sans">Proyección 90 Jornadas</span>
              <span className="text-xs font-bold text-emerald-400 block">{formatMoney(monteCarlo.horizon90d.p50)}</span>
              <span className="block text-[10px] text-zinc-400">
                P90 {formatMoney(monteCarlo.horizon90d.p90)}
              </span>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* POOL DE PARTIDOS EVALUADOS */}
        <aside className="min-w-0 w-full lg:col-span-4 bg-[#111113] rounded-xl border border-[#27272A] overflow-hidden">
          <div className="p-3.5 border-b border-[#27272A] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                Pool de Jornada ({matchPool.length})
              </h3>
              <p className="text-[11px] text-zinc-500">
                {optimization.eligibleMatchesCount} aptos · {activePins.length} fijados · {optimization.blockedMatchesCount} bloqueados
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToAnalyzer}
              className="apple-btn apple-btn-tinted !min-h-[30px] !px-2.5 !text-[11px]"
            >
              Analizador
            </button>
          </div>

          {matchPool.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-xs text-zinc-400">
                Usa <strong>Escanear Jornada</strong> arriba o abre partidos en el Analizador para llenar el pool.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#27272A] max-h-[60vh] overflow-y-auto">
              {matchPool.map((entry) => {
                const checked = selectedMatchIds.includes(entry.matchId);
                const pinned = activePins.includes(entry.matchId);
                const realOddsCount = (entry.markets || []).filter((m) => m.hasRealOdds && m.hasRealStats).length;
                const usedExp = Number(existingMatchExposureMap?.[entry.matchLabel] || 0);

                return (
                  <div
                    key={entry.matchId}
                    className={`flex items-start gap-2.5 p-3 transition-colors ${
                      entry.isSafeModeLocked ? 'opacity-65' : 'hover:bg-[#18181B]/60'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={entry.isSafeModeLocked}
                      onChange={() => onToggleMatchId(entry.matchId)}
                      className="mt-1 accent-sky-500 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-white truncate">
                          {entry.matchLabel}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {!entry.isSafeModeLocked && checked && (
                            <button
                              type="button"
                              onClick={() => togglePin(entry.matchId)}
                              title="Fijar partido obligatorio en todas las combinadas"
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                                pinned
                                  ? 'bg-sky-500/15 text-sky-400 border-sky-500/40 font-semibold'
                                  : 'bg-[#18181B] text-zinc-400 border-[#27272A] hover:text-white'
                              }`}
                            >
                              <Target className="w-2.5 h-2.5 inline mr-0.5" />
                              {pinned ? 'Fijado' : 'Fijar'}
                            </button>
                          )}
                          {entry.isSafeModeLocked ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/30">
                              <Lock className="w-2.5 h-2.5" /> Seguro
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                              <CheckCircle2 className="w-2.5 h-2.5" /> Apto
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span className="truncate">{entry.leagueName}</span>
                        <span className="font-mono text-[10px] shrink-0">
                          {realOddsCount} cuotas reales{usedExp > 0 ? ` · ${usedExp.toFixed(1)}% en juego` : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* COMBINADAS ÓPTIMAS */}
        <section className="min-w-0 w-full lg:col-span-8 space-y-4">
          {optimization.parlays.length === 0 ? (
            <div className="space-y-4">
              <div className="bg-[#111113] rounded-xl border border-[#27272A] p-6 text-center space-y-3">
                <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto" />
                <h3 className="text-sm font-semibold text-white">
                  Sin combinadas óptimas bajo el perfil {activeProfile.name}
                </h3>
                <p className="text-xs text-zinc-400 max-w-lg mx-auto leading-relaxed">
                  {optimization.stats?.matchesWithoutRealOdds > 0 && optimization.eligibleMatchesCount < activeProfile.parlayMinLegs
                    ? `${optimization.stats.matchesWithoutRealOdds} partido(s) seleccionado(s) no tienen cuotas reales de The Odds API. Pulsa Escanear Jornada o añade más partidos con cuotas reales.`
                    : optimization.eligibleMatchesCount < activeProfile.parlayMinLegs
                    ? `Necesitas al menos ${activeProfile.parlayMinLegs} partidos aptos con cuotas reales en el pool (actualmente tienes ${optimization.eligibleMatchesCount}). Pulsa Escanear Jornada arriba.`
                    : `Se evaluaron ${optimization.stats?.totalEvaluated || 0} combinaciones válidas, pero ninguna cumplió simultáneamente todos los filtros estrictos del perfil (cuota @${activeProfile.parlayMinOdd.toFixed(2)}–@${activeProfile.parlayMaxOdd.toFixed(2)}, prob ≥ ${activeProfile.parlayMinProbPct}% y EV > 0%).`}
                </p>
                {optimization.stats?.totalEvaluated > 0 && (
                  <div className="inline-flex flex-wrap justify-center gap-2 text-[11px] font-mono text-zinc-400 bg-[#18181B] border border-[#27272A] rounded-lg px-3 py-2">
                    <span>Desc. por prob: {optimization.stats.rejectedByProb}</span>
                    <span>·</span>
                    <span>Por cuota: {optimization.stats.rejectedByOdd}</span>
                    <span>·</span>
                    <span>Por EV ≤ 0: {optimization.stats.rejectedByEv}</span>
                  </div>
                )}
              </div>

              {/* DETALLE COMPLETO DE LA MEJOR APROXIMACIÓN HALLADA */}
              {optimization.stats?.bestNearMiss && (
                <div className="bg-[#111113] rounded-xl border border-amber-500/30 p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#27272A]">
                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 block">
                        Mejor aproximación hallada (fuera de filtro estricto · {optimization.stats.bestNearMiss.legCount} patas)
                      </span>
                      <div className="flex items-center gap-2 mt-1 font-mono">
                        <span className="text-base font-bold text-white">
                          @{optimization.stats.bestNearMiss.combinedOdd.toFixed(2)}
                        </span>
                        <span className="text-xs text-zinc-300">
                          Prob. {optimization.stats.bestNearMiss.jointProbPct}%
                        </span>
                        <span
                          className={`text-xs font-semibold px-1.5 py-0.5 rounded border ${
                            optimization.stats.bestNearMiss.combinedEvPct > 0
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                          }`}
                        >
                          {optimization.stats.bestNearMiss.combinedEvPct >= 0 ? '+' : ''}
                          {optimization.stats.bestNearMiss.combinedEvPct}% EV
                        </span>
                      </div>
                    </div>
                    {optimization.stats.bestNearMiss.missedRules?.length > 0 && (
                      <span className="text-[11px] font-mono text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-1 rounded">
                        Motivo: {optimization.stats.bestNearMiss.missedRules.join(' · ')}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    {optimization.stats.bestNearMiss.legs.map((leg, legIdx) => (
                      <div
                        key={`nm-${leg.matchId}-${leg.marketKey}`}
                        className="p-3 rounded-lg bg-[#18181B] border border-[#27272A] flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#09090B] border border-[#27272A] text-zinc-300 shrink-0">
                              Pata {legIdx + 1}
                            </span>
                            <Shield className="w-3 h-3 shrink-0" />
                            <span className="truncate">{leg.matchLabel}</span>
                          </div>
                          <span className="text-[13px] font-semibold text-white block leading-snug">
                            Apostar: {leg.marketLabel}
                          </span>
                          <span className="text-[10px] text-zinc-500 block">
                            {leg.leagueName} · Probabilidad modelo {leg.probPct}%
                            {leg.isDerived ? ' · Derivado Dixon-Coles' : ''}
                            {leg.bestBookie ? ` · Mejor casa: ${leg.bestBookie}` : ''}
                          </span>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <span className="text-xs font-bold text-amber-400 block">
                            @{leg.odd.toFixed(2)}
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            {leg.evPct >= 0 ? `+${leg.evPct}%` : `${leg.evPct}%`} EV
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {optimization.parlays.map((parlay, idx) => (
                <div
                  key={parlay.id}
                  className="bg-[#111113] rounded-xl border border-[#27272A] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#27272A]">
                      <div>
                        <span className="text-[10px] font-mono uppercase tracking-wider text-sky-400">
                          Combinada #{idx + 1} · {parlay.legCount} patas independientes
                        </span>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-base font-mono font-bold text-white">
                            @{parlay.combinedOdd.toFixed(2)}
                          </span>
                          <span className="text-xs font-mono font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                            +{parlay.combinedEvPct}% EV
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                          parlay.varianceLevel === 'Baja'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : parlay.varianceLevel === 'Media'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                        }`}
                      >
                        Varianza {parlay.varianceLevel}
                      </span>
                    </div>

                    {/* PATAS DE LA COMBINADA — QUÉ APOSTAR EN CADA PARTIDO */}
                    <div className="space-y-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                        Selecciones a apostar ({parlay.legCount})
                      </span>
                      {parlay.legs.map((leg, legIdx) => (
                        <div
                          key={`${leg.matchId}-${leg.marketKey}`}
                          className="p-3 rounded-lg bg-[#18181B] border border-[#27272A] flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#09090B] border border-[#27272A] text-zinc-300 shrink-0">
                                Pata {legIdx + 1}
                              </span>
                              <Shield className="w-3 h-3 shrink-0" />
                              <span className="truncate">{leg.matchLabel}</span>
                            </div>
                            <span className="text-[13px] font-semibold text-white block leading-snug">
                              Apostar: {leg.marketLabel}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                              <span>{leg.leagueName} · Prob {leg.probPct}%</span>
                              {leg.isDerived && (
                                <span className="px-1 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/30 font-mono">
                                  Derivado DC
                                </span>
                              )}
                              {leg.bestBookie && (
                                <span className="px-1 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono">
                                  {leg.bestBookie}{leg.extraEvPct > 0 ? ` (+${leg.extraEvPct}%)` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right font-mono shrink-0">
                            <span className="text-xs font-bold text-emerald-400 block">
                              @{leg.odd.toFixed(2)}
                            </span>
                            <span className="text-[10px] text-zinc-400">
                              {leg.evPct >= 0 ? `+${leg.evPct}%` : `${leg.evPct}%`} EV
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* MÉTRICAS CONJUNTAS */}
                    <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-[#27272A] text-[11px] font-mono tabular-nums">
                      <div>
                        <span className="block text-[10px] text-zinc-500">Prob. Pc</span>
                        <span className="text-white font-semibold">{parlay.jointProbPct}%</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500">Sharpe S</span>
                        <span className="text-sky-400 font-semibold">{parlay.sharpe}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500">Crec. G</span>
                        <span className="text-emerald-400 font-semibold">{parlay.growthRate}%</span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] text-zinc-500">Stake</span>
                        <span className="text-white font-semibold">{parlay.stakePct}%</span>
                      </div>
                    </div>

                    {parlay.exposureCappedByMatch && (
                      <div className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-2.5 py-1.5">
                        Anti-concentración: stake ajustado por exposición previa en {parlay.exposureCappedByMatch}.
                      </div>
                    )}
                  </div>

                  {/* MONTO EXACTO A APOSTAR Y RETORNO POTENCIAL */}
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400 block">
                        Monto sugerido a apostar ({parlay.stakePct}% bankroll)
                      </span>
                      <div className="flex flex-wrap items-baseline gap-2 font-mono">
                        <span className="text-sm font-bold text-white">
                          {formatMoney((bankroll * parlay.stakePct) / 100)}
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          → Retorno potencial: {formatMoney(((bankroll * parlay.stakePct) / 100) * parlay.combinedOdd)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSaveParlayToTracker(parlay)}
                      disabled={parlay.stakePct <= 0}
                      className="apple-btn apple-btn-prominent !min-h-[34px] !px-3.5 !text-xs shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Enviar a Bitácora
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
