import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  Lock,
  Plus,
  Shield
} from 'lucide-react';
import { RISK_PROFILES, optimizeParlays } from '../quant/portfolioOptimizer';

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
  onGoToAnalyzer
}) {
  const activePoolEntries = useMemo(
    () => matchPool.filter((entry) => selectedMatchIds.includes(entry.matchId)),
    [matchPool, selectedMatchIds]
  );

  const optimization = useMemo(
    () => optimizeParlays(activePoolEntries, activeProfile),
    [activePoolEntries, activeProfile]
  );

  return (
    <div className="max-w-[1640px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* CABECERA Y SELECTOR DE PERFIL */}
      <section className="bg-[#111113] rounded-xl border border-[#27272A] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold tracking-tight text-white">
                Optimizador Combinatorio de Parlays (Investigación de Operaciones)
              </h2>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Búsqueda exhaustiva bajo restricción de independencia estricta (máximo 1 selección por partido),
              evaluada por crecimiento logarítmico de Kelly (G) y Sharpe conjunto (S). Los partidos en Modo Seguro quedan bloqueados automáticamente.
            </p>
          </div>

          <div className="apple-segmented shrink-0">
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

        {/* RESTRICCIONES ACTIVAS DEL PERFIL */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#27272A]">
          <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Patas permitidas</span>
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
            <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Prob. conjunta mín.</span>
            <span className="text-xs font-mono font-semibold text-white">
              ≥ {activeProfile.parlayMinProbPct}%
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#18181B] border border-[#27272A]">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Kelly Combinadas</span>
            <span className="text-xs font-mono font-semibold text-white">
              Desc. {Math.round(activeProfile.parlayKellyDiscount * 100)}% · Tope {activeProfile.parlayMaxStakePct}%
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* POOL DE PARTIDOS EVALUADOS */}
        <aside className="min-w-0 w-full lg:col-span-4 bg-[#111113] rounded-xl border border-[#27272A] overflow-hidden">
          <div className="p-3.5 border-b border-[#27272A] flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                Pool de Jornada ({matchPool.length})
              </h3>
              <p className="text-[11px] text-zinc-500">
                {optimization.eligibleMatchesCount} elegibles · {optimization.blockedMatchesCount} bloqueados
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToAnalyzer}
              className="apple-btn apple-btn-tinted !min-h-[30px] !px-2.5 !text-[11px]"
            >
              Analizar más
            </button>
          </div>

          {matchPool.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-xs text-zinc-400">
                Aún no hay partidos en el pool. Selecciona al menos {activeProfile.parlayMinLegs} partidos en el Analizador para incluirlos aquí.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#27272A] max-h-[60vh] overflow-y-auto">
              {matchPool.map((entry) => {
                const checked = selectedMatchIds.includes(entry.matchId);
                return (
                  <label
                    key={entry.matchId}
                    className={`flex items-start gap-3 p-3 cursor-pointer transition-colors ${
                      entry.isSafeModeLocked ? 'opacity-65' : 'hover:bg-[#18181B]/60'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={entry.isSafeModeLocked}
                      onChange={() => onToggleMatchId(entry.matchId)}
                      className="mt-1 accent-sky-500"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {entry.matchLabel}
                        </span>
                        {entry.isSafeModeLocked ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/30 shrink-0">
                            <Lock className="w-2.5 h-2.5" /> Modo Seguro
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 shrink-0">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Apto
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span className="truncate">{entry.leagueName}</span>
                        <span className="font-mono text-[10px] shrink-0">
                          {(entry.markets || []).filter((m) => m.hasRealOdds && m.hasRealStats).length} cuotas reales
                        </span>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </aside>

        {/* COMBINADAS ÓPTIMAS */}
        <section className="min-w-0 w-full lg:col-span-8 space-y-3">
          {optimization.parlays.length === 0 ? (
            <div className="space-y-4">
              <div className="bg-[#111113] rounded-xl border border-[#27272A] p-6 text-center space-y-3">
                <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto" />
                <h3 className="text-sm font-semibold text-white">
                  Sin combinadas óptimas bajo el perfil {activeProfile.name}
                </h3>
                <p className="text-xs text-zinc-400 max-w-lg mx-auto leading-relaxed">
                  {optimization.stats?.matchesWithoutRealOdds > 0 && optimization.eligibleMatchesCount < activeProfile.parlayMinLegs
                    ? `${optimization.stats.matchesWithoutRealOdds} partido(s) seleccionado(s) no tienen cuotas reales de The Odds API (o no se editaron manualmente). Necesitas al menos ${activeProfile.parlayMinLegs} partidos con stats y cuotas reales.`
                    : optimization.eligibleMatchesCount < activeProfile.parlayMinLegs
                    ? `Necesitas al menos ${activeProfile.parlayMinLegs} partidos aptos con cuotas reales en el pool (actualmente tienes ${optimization.eligibleMatchesCount}). Abre más encuentros en el Analizador.`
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
                            <span className="text-[10px] text-zinc-500 block">
                              {leg.leagueName} · Probabilidad modelo {leg.probPct}%
                            </span>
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
