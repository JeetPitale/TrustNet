import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Lock,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { TrustPassport } from '../types/trustnet';
import { AgentAvatar } from './AgentAvatar';
import { TrustNetLogo } from './TrustNetLogo';

interface Props {
  agentId: string | null;
  onClose: () => void;
  onNavigateToTask?: (taskId: string) => void;
}

export const TrustPassportModal: React.FC<Props> = ({ agentId, onClose, onNavigateToTask }) => {
  const [passport, setPassport] = useState<TrustPassport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!agentId) {
      setPassport(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getPassport(agentId)
      .then((res) => {
        if (!cancelled) setPassport(res.passport);
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [agentId]);

  useEffect(() => {
    if (!agentId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [agentId, onClose]);

  if (!agentId) return null;

  const sparklinePoints = (() => {
    if (!passport) return '';
    const history = passport.reputationHistory;
    const scores =
      history.length > 0
        ? [history[0].previousScore, ...history.map((h) => h.newScore)]
        : [passport.agent.reputation, passport.agent.reputation];
    const width = 280;
    const height = 64;
    const min = Math.max(0, Math.min(...scores) - 8);
    const max = Math.min(100, Math.max(...scores) + 8);
    const span = Math.max(10, max - min);

    return scores
      .map((val, idx) => {
        const x = scores.length === 1 ? width / 2 : (idx / (scores.length - 1)) * width;
        const y = height - ((val - min) / span) * (height - 12) - 6;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0A]/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Digital Trust Passport"
      onClick={onClose}
    >
      <div
        className="nb-card relative max-h-[90vh] w-full max-w-4xl overflow-y-auto bg-[#FFFDF4]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Retro Credential Window Bar */}
        <div
          className="sticky top-0 z-10 flex items-center justify-between border-b-[3px] border-[#0A0A0A] px-5 py-3"
          style={{
            backgroundColor: passport?.agent.isQuarantined ? '#FF77BD' : '#7BFFB1',
          }}
        >
          <div className="flex items-center gap-2.5 font-mono text-xs font-extrabold uppercase">
            <TrustNetLogo size={22} />
            <span>DIGITAL_TRUST_PASSPORT.CRT</span>
            {passport && (
              <span className="nb-stamp bg-[#FFFDF4] px-2.5 py-0.5 text-[10px] -rotate-2">
                {passport.agent.isQuarantined ? 'QUARANTINED' : '★ VERIFIED CREDENTIAL'}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="nb-btn-sm bg-[#FFFDF4] p-1.5 text-[#0A0A0A]"
            aria-label="Close Trust Passport"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          {loading && (
            <div className="py-20 text-center font-mono text-sm font-bold">
              DECRYPTING ED25519 TRUST PASSPORT...
            </div>
          )}

          {error && (
            <div className="border-2 border-[#0A0A0A] bg-[#FF77BD] p-4 font-mono text-xs font-bold">
              {error}
            </div>
          )}

          {passport && !loading && (
            <div className="space-y-6">
              {/* Identity Header */}
              <div className="flex flex-col gap-5 border-b-[3px] border-[#0A0A0A] pb-6 md:flex-row md:items-start md:justify-between">
                <div className="flex items-start gap-4">
                  <div className="nb-graph-bg border-[3px] border-[#0A0A0A] p-2 shadow-[4px_4px_0px_#0A0A0A]">
                    <AgentAvatar agent={passport.agent} size={68} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-2xl font-bold uppercase">
                        {passport.agent.name}
                      </h2>
                      <span className="border-2 border-[#0A0A0A] bg-[#D4BBFF] px-2.5 py-0.5 font-mono text-xs font-extrabold uppercase">
                        {passport.agent.agentClass} // {passport.agent.rank}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-[#0A0A0A]">
                      {passport.agent.specialization}
                    </p>
                    <p className="mt-2 max-w-2xl text-xs font-medium leading-relaxed">
                      {passport.agent.bio}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3 font-mono text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 border border-[#0A0A0A] bg-[#FAF8E6] px-2 py-0.5">
                        <Fingerprint className="h-3.5 w-3.5" /> {passport.agent.did}
                      </span>
                      <span className="inline-flex items-center gap-1 border border-[#0A0A0A] bg-[#FAF8E6] px-2 py-0.5">
                        <KeyRound className="h-3.5 w-3.5" /> KEY {passport.agent.keyFingerprint}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Separate Trust & XP */}
                <div className="flex shrink-0 gap-3">
                  <div className="border-[3px] border-[#0A0A0A] bg-[#7BFFB1] px-4 py-3 text-right shadow-[3px_3px_0px_#0A0A0A]">
                    <div className="font-mono text-[10px] font-extrabold uppercase">
                      SECURITY TRUST
                    </div>
                    <div className="mt-1 font-mono text-2xl font-extrabold">
                      {passport.agent.reputation.toFixed(1)}
                    </div>
                    <div className="font-mono text-[10px] font-bold">ACCESS WEIGHT</div>
                  </div>

                  <div className="border-[3px] border-[#0A0A0A] bg-[#F5FF00] px-4 py-3 text-right shadow-[3px_3px_0px_#0A0A0A]">
                    <div className="font-mono text-[10px] font-extrabold uppercase">
                      VERIFIED XP
                    </div>
                    <div className="mt-1 font-mono text-2xl font-extrabold">
                      {passport.agent.xp}
                    </div>
                    <div className="font-mono text-[10px] font-bold">{passport.agent.rank}</div>
                  </div>
                </div>
              </div>

              {passport.agent.isQuarantined && passport.agent.quarantineReason && (
                <div className="border-[3px] border-[#0A0A0A] bg-[#FF77BD] p-4 font-mono text-xs font-bold">
                  [!! ACTIVE QUARANTINE !!] {passport.agent.quarantineReason}
                </div>
              )}

              {/* Skill Tree, Permissions & Blueprint Sparkline */}
              <div className="grid gap-4 md:grid-cols-3">
                <div className="border-2 border-[#0A0A0A] bg-[#FAF8E6] p-4">
                  <h3 className="font-mono text-xs font-extrabold uppercase">
                    SKILL TREE ({passport.agent.agentClass})
                  </h3>
                  <div className="mt-2.5 space-y-2">
                    {passport.agent.skillTree.map((node) => (
                      <div
                        key={node.id}
                        className={`border-2 border-[#0A0A0A] p-2 text-xs ${
                          node.unlocked ? 'bg-[#7BFFB1]' : 'bg-[#FFFDF4] opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between font-mono font-bold">
                          <span>
                            T{node.tier}: {node.name}
                          </span>
                          {node.unlocked ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] font-medium">{node.description}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-2 border-[#0A0A0A] bg-[#FAF8E6] p-4">
                  <h3 className="font-mono text-xs font-extrabold uppercase">
                    PERMISSION BOUNDARIES
                  </h3>
                  <p className="mt-1 text-[11px] font-semibold">
                    Enforced server-side regardless of Rank or XP.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {passport.agent.permissions.map((perm) => (
                      <span
                        key={perm}
                        className="border-2 border-[#0A0A0A] bg-[#D4BBFF] px-2 py-0.5 font-mono text-xs font-bold"
                      >
                        {perm}
                      </span>
                    ))}
                  </div>
                  <div className="mt-4 font-mono text-xs font-extrabold uppercase">
                    CAPABILITIES
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {passport.agent.capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="border-2 border-[#0A0A0A] bg-[#00E5F0] px-2 py-0.5 font-mono text-xs font-bold"
                      >
                        {cap}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="nb-graph-bg border-2 border-[#0A0A0A] p-4">
                  <h3 className="font-mono text-xs font-extrabold uppercase">
                    REPUTATION TRAJECTORY
                  </h3>
                  <svg viewBox="0 0 280 64" className="mt-2 h-16 w-full border-2 border-[#0A0A0A] bg-[#FFFDF4]">
                    <polyline
                      fill="none"
                      stroke="#0A0A0A"
                      strokeWidth="3"
                      strokeLinejoin="miter"
                      points={sparklinePoints}
                    />
                  </svg>
                  <div className="mt-3 font-mono text-xs font-extrabold uppercase">
                    VERIFIED XP LOG ({passport.xpHistory.length})
                  </div>
                  <div className="mt-1.5 max-h-24 space-y-1 overflow-y-auto font-mono text-[11px]">
                    {passport.xpHistory.length === 0 ? (
                      <div className="font-semibold opacity-60">0 VERIFIED XP YET</div>
                    ) : (
                      passport.xpHistory.slice(0, 4).map((xp) => (
                        <div key={xp.id} className="flex justify-between border border-[#0A0A0A] bg-[#F5FF00] px-1.5 py-0.5 font-bold">
                          <span className="truncate">{xp.reason}</span>
                          <span>+{xp.deltaXp} XP</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Achievements */}
              <div className="border-[3px] border-[#0A0A0A] bg-[#FAF8E6] p-4">
                <h3 className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase">
                  <Sparkles className="h-4 w-4" />
                  VERIFIED ACHIEVEMENTS ({passport.achievements.length})
                </h3>
                {passport.achievements.length === 0 ? (
                  <div className="mt-2 font-mono text-xs font-semibold">
                    NO BADGES UNLOCKED YET. BADGES REQUIRE SIGNED WORK RECEIPTS OR THREAT INTERCEPTIONS.
                  </div>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {passport.achievements.map((ach) => (
                      <div
                        key={ach.id}
                        className="border-2 border-[#0A0A0A] bg-[#F5FF00] p-3 text-xs shadow-[3px_3px_0px_#0A0A0A]"
                      >
                        <div className="flex items-center gap-1.5 font-display font-bold uppercase">
                          <Award className="h-4 w-4 shrink-0" />
                          {ach.title}
                        </div>
                        <p className="mt-1 text-[11px] font-medium">{ach.description}</p>
                        <div className="mt-2 border border-[#0A0A0A] bg-[#FFFDF4] px-2 py-1 font-mono text-[10px] font-bold">
                          PROOF: {ach.evidenceSummary}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Signed Receipts & Reputation History */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="border-2 border-[#0A0A0A] bg-[#FAF8E6] p-4">
                  <div className="flex items-center justify-between border-b-2 border-[#0A0A0A] pb-2 font-mono text-xs font-extrabold uppercase">
                    <span>SIGNED WORK RECEIPTS ({passport.recentReceipts.length})</span>
                    <span>ED25519</span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {passport.recentReceipts.length === 0 ? (
                      <div className="border-2 border-dashed border-[#0A0A0A] p-4 font-mono text-xs font-semibold">
                        NO WORK RECEIPTS RECORDED YET.
                      </div>
                    ) : (
                      passport.recentReceipts.map((rcp) => (
                        <div
                          key={rcp.id}
                          className="border-2 border-[#0A0A0A] bg-[#FFFDF4] p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono font-extrabold">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="h-3.5 w-3.5" /> {rcp.id}
                            </span>
                            <span className="bg-[#7BFFB1] px-1.5 py-0.5">
                              +{rcp.scoreDelta} TR • +{rcp.xpAwarded} XP
                            </span>
                          </div>
                          <p className="mt-1 font-medium">{rcp.summary}</p>
                          <details className="mt-1.5">
                            <summary className="cursor-pointer font-mono text-[10px] font-bold underline">
                              EXPAND CRYPTOGRAPHIC EVIDENCE
                            </summary>
                            <div className="mt-1 border border-[#0A0A0A] bg-[#FAF8E6] p-2 font-mono text-[10px]">
                              <div>ISSUER: {rcp.issuerId}</div>
                              <div>DIGEST: {rcp.outputHash}</div>
                              <div>SIG: {rcp.issuerSignature.slice(0, 32)}…</div>
                            </div>
                          </details>
                          {onNavigateToTask && (
                            <button
                              onClick={() => {
                                onClose();
                                onNavigateToTask(rcp.taskId);
                              }}
                              className="mt-2 font-mono text-[11px] font-extrabold underline"
                            >
                              INSPECT MISSION {rcp.taskId} →
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="border-2 border-[#0A0A0A] bg-[#FAF8E6] p-4">
                  <div className="border-b-2 border-[#0A0A0A] pb-2 font-mono text-xs font-extrabold uppercase">
                    EXPLAINABLE REPUTATION HISTORY ({passport.reputationHistory.length})
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {passport.reputationHistory.length === 0 ? (
                      <div className="border-2 border-dashed border-[#0A0A0A] p-4 font-mono text-xs font-semibold">
                        AT INITIAL BASELINE ({passport.agent.reputation}).
                      </div>
                    ) : (
                      [...passport.reputationHistory].reverse().map((ev) => (
                        <div
                          key={ev.id}
                          className="border-2 border-[#0A0A0A] bg-[#FFFDF4] p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-display font-bold uppercase">
                              {ev.delta >= 0 ? (
                                <TrendingUp className="h-3.5 w-3.5" />
                              ) : (
                                <TrendingDown className="h-3.5 w-3.5" />
                              )}
                              {ev.reason}
                            </span>
                            <span
                              className={`border border-[#0A0A0A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                                ev.delta >= 0 ? 'bg-[#7BFFB1]' : 'bg-[#FF77BD]'
                              }`}
                            >
                              {ev.delta >= 0 ? '+' : ''}
                              {ev.delta} ({ev.previousScore} → {ev.newScore})
                            </span>
                          </div>
                          <p className="mt-1 font-medium">{ev.evidenceSummary}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
