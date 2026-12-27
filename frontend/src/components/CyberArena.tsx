import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Filter,
  KeyRound,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Swords,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  AgentDNA,
  SecurityEvent,
  SecurityLabResult,
  TaskRecord,
  TimelineItem,
} from '../types/trustnet';
import { AgentAvatar } from './AgentAvatar';

interface Props {
  agents: AgentDNA[];
  tasks: TaskRecord[];
  timeline: TimelineItem[];
  securityEvents: SecurityEvent[];
  onChallengeComplete: (result: SecurityLabResult) => void;
  onInspectTask: (taskId: string) => void;
  onOpenPassport: (agentId: string) => void;
}

const CHALLENGES: Array<{
  id: 'impersonation' | 'fake-reviews' | 'bad-work';
  codename: string;
  title: string;
  subtitle: string;
  description: string;
}> = [
  {
    id: 'impersonation',
    codename: 'CHALLENGE_01',
    title: 'The Impostor',
    subtitle: 'Token Spoofing & Ed25519 Forgery',
    description:
      'Rogue probe Specter-Probe attempts to act as Guardian Sentinel-Verify using mismatched credentials and forged cryptographic signatures.',
  },
  {
    id: 'fake-reviews',
    codename: 'CHALLENGE_02',
    title: 'Reputation Fraud',
    subtitle: 'Self-Issued, Fake & Replay Receipts',
    description:
      'Specter-Probe attempts to inflate reputation and XP with self-issued reviews, fabricated output hashes, and duplicate receipt replay.',
  },
  {
    id: 'bad-work',
    codename: 'CHALLENGE_03',
    title: 'Corrupted Mission',
    subtitle: 'Bad Math + Over-Budget + Squad Rescue',
    description:
      'Mirage-Spec submits falsified over-budget calculations; Guardian validator intercepts it, quarantines Mirage-Spec, and recruits a backup Analyst.',
  },
];

export const CyberArena: React.FC<Props> = ({
  agents,
  tasks,
  timeline,
  securityEvents,
  onChallengeComplete,
  onInspectTask,
  onOpenPassport,
}) => {
  const [runningId, setRunningId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, SecurityLabResult>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [agentFilter, setAgentFilter] = useState('all');
  const [taskFilter, setTaskFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const quarantined = useMemo(() => agents.filter((a) => a.isQuarantined), [agents]);
  const replacements = useMemo(
    () => securityEvents.filter((s) => s.eventType === 'AGENT_REPLACED'),
    [securityEvents],
  );

  const filteredTimeline = useMemo(() => {
    return timeline.filter((item) => {
      if (agentFilter !== 'all' && item.agentId !== agentFilter) return false;
      if (taskFilter !== 'all' && item.taskId !== taskFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [timeline, agentFilter, taskFilter, categoryFilter]);

  const runChallenge = async (scenarioId: 'impersonation' | 'fake-reviews' | 'bad-work') => {
    setRunningId(scenarioId);
    setErrorMsg(null);
    try {
      const { result } = await api.runSecurityLabScenario(scenarioId);
      setResults((prev) => ({ ...prev, [scenarioId]: result }));
      onChallengeComplete(result);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setRunningId(null);
    }
  };

  const runAllChallenges = async () => {
    for (const ch of CHALLENGES) {
      await runChallenge(ch.id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Arena Header */}
      <div className="nb-card flex flex-col gap-4 bg-[#FF77BD] p-5 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="border-2 border-[#0A0A0A] bg-[#0A0A0A] p-1.5 text-[#F5FF00]">
              <Swords className="h-5 w-5" />
            </span>
            <h2 className="font-display text-2xl font-bold uppercase text-[#0A0A0A]">
              Cyber Arena // Digital Immune System
            </h2>
          </div>
          <p className="mt-1 text-sm font-semibold text-[#0A0A0A]">
            Isolated synthetic attack challenges executing directly against live backend identity, receipt, validation, and replacement controls.
          </p>
        </div>

        <button
          disabled={runningId !== null}
          onClick={runAllChallenges}
          className="nb-btn inline-flex shrink-0 items-center gap-2 bg-[#F5FF00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-[#0A0A0A] disabled:opacity-50"
        >
          <Play className="h-4 w-4 fill-current" />
          {runningId ? `RUNNING ${runningId.toUpperCase()}...` : 'RUN ALL 3 CHALLENGES'}
        </button>
      </div>

      {errorMsg && (
        <div className="nb-card bg-[#FF4D6D] p-3 font-mono text-xs font-bold text-[#0A0A0A]">
          {errorMsg}
        </div>
      )}

      {/* Quarantine Containment & Replacement Strip */}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="nb-card overflow-hidden bg-[#FFFDF4]">
          <div className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] bg-[#FF4D6D] px-4 py-2 font-mono text-xs font-extrabold uppercase">
            <span>[!! THREAT CONTAINMENT CELL ({quarantined.length}) !!]</span>
            <span className="border border-[#0A0A0A] bg-[#FFFDF4] px-1.5 py-0.5 text-[10px]">
              QUARANTINE
            </span>
          </div>
          <div className="p-4">
            {quarantined.length === 0 ? (
              <div className="flex items-center gap-2 border-2 border-[#0A0A0A] bg-[#7BFFB1] p-3 font-mono text-xs font-bold">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                ALL NETWORK CITIZENS CLEAR. RUN A CHALLENGE BELOW TO TRIGGER CONTAINMENT.
              </div>
            ) : (
              <div className="space-y-2.5">
                {quarantined.map((agent) => (
                  <div
                    key={agent.id}
                    className="flex items-start justify-between gap-3 border-2 border-[#0A0A0A] bg-[#FF77BD] p-3 text-xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <AgentAvatar agent={agent} size={40} />
                      <div>
                        <button
                          onClick={() => onOpenPassport(agent.id)}
                          className="font-display text-sm font-bold uppercase hover:underline"
                        >
                          {agent.name} ({agent.agentClass})
                        </button>
                        <div className="mt-0.5 font-medium">
                          {agent.quarantineReason || 'Access revoked due to security violation'}
                        </div>
                        <div className="mt-1 font-mono text-[10px] font-extrabold">
                          TRUST {agent.reputation.toFixed(1)} • XP {agent.xp} • ACCESS REVOKED
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="nb-card overflow-hidden bg-[#FFFDF4]">
          <div className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] bg-[#F5FF00] px-4 py-2 font-mono text-xs font-extrabold uppercase">
            <span>AUTOMATIC SQUAD REPLACEMENTS ({replacements.length})</span>
            <span className="border border-[#0A0A0A] bg-[#FFFDF4] px-1.5 py-0.5 text-[10px]">
              SCOPED_HANDOFF
            </span>
          </div>
          <div className="p-4">
            {replacements.length === 0 ? (
              <div className="border-2 border-dashed border-[#0A0A0A] bg-[#FAF8E6] p-3 font-mono text-xs font-bold">
                RUN CHALLENGE 03 (CORRUPTED MISSION) TO TRIGGER LIVE ACCESS REVOCATION &amp; REPLACEMENT.
              </div>
            ) : (
              <div className="space-y-2.5">
                {replacements.slice(0, 3).map((rep) => {
                  const from = agents.find((a) => a.id === rep.agentId);
                  const to = agents.find((a) => a.id === rep.targetAgentId);
                  return (
                    <div
                      key={rep.id}
                      className="border-2 border-[#0A0A0A] bg-[#00E5F0] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 font-mono font-extrabold">
                        <span className="bg-[#FF77BD] px-1.5 py-0.5 line-through">
                          {from?.name || rep.agentId}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                        <span className="border border-[#0A0A0A] bg-[#7BFFB1] px-1.5 py-0.5">
                          {to?.name || rep.targetAgentId}
                        </span>
                        <span className="ml-auto text-[10px]">
                          {new Date(rep.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium">{rep.description}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3 Challenge Launch Cards */}
      <div data-tour-id="security-lab" className="grid gap-5 lg:grid-cols-3">
        {CHALLENGES.map((ch) => {
          const res = results[ch.id];
          const isRunning = runningId === ch.id;
          return (
            <div
              key={ch.id}
              className="nb-card nb-card-hover flex flex-col justify-between overflow-hidden bg-[#FFFDF4]"
            >
              <div>
                <div className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] bg-[#FF77BD] px-4 py-2 font-mono text-xs font-extrabold uppercase">
                  <span>{ch.codename}</span>
                  {res && (
                    <span
                      className={`inline-flex items-center gap-1 border-2 border-[#0A0A0A] px-2 py-0.5 text-[10px] ${
                        !res.attackSucceeded ? 'bg-[#7BFFB1]' : 'bg-[#FF4D6D]'
                      }`}
                    >
                      {!res.attackSucceeded ? (
                        <>
                          <ShieldCheck className="h-3 w-3" /> DEFENDED
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3 w-3" /> BREACHED
                        </>
                      )}
                    </span>
                  )}
                </div>

                <div className="space-y-2 p-4">
                  <h3 className="font-display text-lg font-bold uppercase">{ch.title}</h3>
                  <div className="inline-block border border-[#0A0A0A] bg-[#F5FF00] px-2 py-0.5 font-mono text-[11px] font-bold">
                    {ch.subtitle}
                  </div>
                  <p className="text-xs font-medium leading-relaxed">{ch.description}</p>
                </div>
              </div>

              <div className="border-t-[3px] border-[#0A0A0A] bg-[#FAF8E6] p-4">
                <button
                  disabled={runningId !== null}
                  onClick={() => runChallenge(ch.id)}
                  className="nb-btn inline-flex w-full items-center justify-center gap-2 bg-[#0A0A0A] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#F5FF00] disabled:opacity-50"
                >
                  {isRunning ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" /> EXECUTING PROBE...
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" /> LAUNCH CHALLENGE
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Post-Challenge Security Reports */}
      <div className="space-y-5">
        {CHALLENGES.map((ch) => {
          const res = results[ch.id];
          if (!res) return null;

          return (
            <div key={ch.id} className="nb-card overflow-hidden bg-[#FFFDF4]">
              <div className="flex flex-col gap-3 border-b-[3px] border-[#0A0A0A] bg-[#0A0A0A] px-5 py-3 text-[#FAF8E6] md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase">
                  <ShieldAlert className="h-4 w-4 text-[#FF77BD]" />
                  <span>POST-CHALLENGE REPORT // {res.title}</span>
                  <span
                    className={`border border-[#FAF8E6] px-2 py-0.5 text-[10px] ${
                      res.attackSucceeded
                        ? 'bg-[#FF4D6D] text-[#0A0A0A]'
                        : 'bg-[#7BFFB1] text-[#0A0A0A]'
                    }`}
                  >
                    {res.attackSucceeded ? 'BREACHED' : 'BLOCKED & CONTAINED'}
                  </span>
                </div>

                {res.taskId && (
                  <button
                    onClick={() => onInspectTask(res.taskId!)}
                    className="nb-btn-sm bg-[#00E5F0] px-3 py-1 font-mono text-[11px] font-extrabold uppercase text-[#0A0A0A]"
                  >
                    REPLAY RECOVERY MISSION ({res.taskId}) →
                  </button>
                )}
              </div>

              <div className="space-y-4 p-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="border-2 border-[#0A0A0A] bg-[#F5FF00] p-4 text-xs">
                    <div className="font-mono font-extrabold uppercase">ATTEMPTED ATTACK</div>
                    <p className="mt-1.5 font-medium leading-relaxed">{res.attemptedSummary}</p>
                  </div>

                  <div className="border-2 border-[#0A0A0A] bg-[#00E5F0] p-4 text-xs">
                    <div className="font-mono font-extrabold uppercase">SECURITY CONTROL RESPONDED</div>
                    <p className="mt-1.5 font-medium leading-relaxed">{res.controlSummary}</p>
                  </div>

                  <div className="border-2 border-[#0A0A0A] bg-[#FF77BD] p-4 text-xs">
                    <div className="font-mono font-extrabold uppercase">
                      BLOCKED / REVOKED PERMISSIONS
                    </div>
                    <p className="mt-1.5 font-medium leading-relaxed">{res.accessImpact}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {res.blockedPermissions.map((bp) => (
                        <span
                          key={bp}
                          className="border-2 border-[#0A0A0A] bg-[#FFFDF4] px-2 py-0.5 font-mono text-[10px] font-bold"
                        >
                          DENIED: {bp}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="border-2 border-[#0A0A0A] bg-[#7BFFB1] p-4 text-xs">
                    <div className="font-mono font-extrabold uppercase">TRUST &amp; XP IMPACT</div>
                    <p className="mt-1.5 font-medium leading-relaxed">{res.reputationImpact}</p>
                    <p className="mt-1 font-mono text-[11px] font-bold">{res.xpImpact}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  {res.probes.map((probe, idx) => (
                    <div
                      key={idx}
                      className="border-2 border-[#0A0A0A] bg-[#FAF8E6] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-display font-bold uppercase">
                          <CheckCircle2 className="h-4 w-4" />
                          {probe.probeName}
                        </span>
                        <span className="border border-[#0A0A0A] bg-[#7BFFB1] px-2 py-0.5 font-mono text-[10px] font-extrabold">
                          {probe.code}
                        </span>
                      </div>
                      <div className="mt-1 font-medium">
                        <strong>Attempt:</strong> {probe.attempted}
                      </div>
                      <div className="mt-0.5 font-medium">
                        <strong>Defense:</strong> {probe.controlResponded} — {probe.detail}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="border-2 border-[#0A0A0A] bg-[#0A0A0A] p-4 font-mono text-xs text-[#7BFFB1]">
                    <div className="mb-2 flex items-center gap-1.5 font-bold uppercase text-[#00E5F0]">
                      <KeyRound className="h-3.5 w-3.5" /> AUDIT TRAIL EVIDENCE
                    </div>
                    <div className="max-h-44 space-y-1.5 overflow-y-auto">
                      {res.auditEvidence.map((ev) => (
                        <div
                          key={ev.id}
                          className="border border-[#FAF8E6]/25 bg-[#12141A] p-2 text-[11px]"
                        >
                          <div className="flex justify-between text-[#F5FF00]">
                            <span>
                              #{ev.seq} {ev.eventType}
                            </span>
                            <span>{ev.entryHash.slice(0, 12)}…</span>
                          </div>
                          <div className="mt-0.5 font-sans text-[#FAF8E6]">{ev.summary}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border-2 border-[#0A0A0A] bg-[#F5FF00]/65 p-4 text-xs">
                    <div className="mb-2 flex items-center gap-1.5 font-mono font-extrabold uppercase">
                      <AlertTriangle className="h-4 w-4" /> KNOWN LIMITATIONS
                    </div>
                    <ul className="list-disc space-y-1.5 pl-4 font-medium">
                      {res.limitations.map((lim, i) => (
                        <li key={i}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Immune & Trust Timeline */}
      <div data-tour-id="final-result-logs" className="nb-card bg-[#FFFDF4] p-5">
        <div className="mb-4 flex flex-col gap-3 border-b-2 border-[#0A0A0A] pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-display text-lg font-bold uppercase">
              SECURITY &amp; TRUST TIMELINE
            </h3>
            <p className="font-mono text-xs font-semibold">
              EVIDENCE-BACKED RECEIPTS, THREAT INTERCEPTIONS, REPLACEMENTS &amp; REPUTATION DELTAS
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <Filter className="h-4 w-4" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter timeline by category"
              className="nb-input px-2.5 py-1.5 text-xs font-bold"
            >
              <option value="all">ALL EVENTS</option>
              <option value="security">SECURITY ALERTS</option>
              <option value="replacement">REPLACEMENTS</option>
              <option value="contribution">WORK RECEIPTS</option>
              <option value="reputation">REPUTATION DELTAS</option>
            </select>

            <select
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              aria-label="Filter timeline by agent"
              className="nb-input px-2.5 py-1.5 text-xs font-bold"
            >
              <option value="all">ALL AGENTS</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              value={taskFilter}
              onChange={(e) => setTaskFilter(e.target.value)}
              aria-label="Filter timeline by mission"
              className="nb-input max-w-[200px] px-2.5 py-1.5 text-xs font-bold"
            >
              <option value="all">ALL MISSIONS</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
          {filteredTimeline.map((item) => {
            const Icon =
              item.category === 'security'
                ? AlertOctagon
                : item.category === 'replacement'
                  ? RefreshCw
                  : item.category === 'reputation'
                    ? item.delta && item.delta >= 0
                      ? TrendingUp
                      : TrendingDown
                    : CheckCircle2;
            const bg =
              item.severity === 'critical'
                ? '#FF77BD'
                : item.severity === 'warning'
                  ? '#F5FF00'
                  : item.severity === 'success'
                    ? '#7BFFB1'
                    : '#00E5F0';

            return (
              <div
                key={item.id}
                className="border-2 border-[#0A0A0A] p-3.5 text-xs shadow-[2px_2px_0px_#0A0A0A]"
                style={{ backgroundColor: bg }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="font-display font-bold uppercase">{item.title}</span>
                    {item.agentName && item.agentId && (
                      <button
                        onClick={() => onOpenPassport(item.agentId!)}
                        className="border-2 border-[#0A0A0A] bg-[#FFFDF4] px-2 py-0.5 font-mono text-[10px] font-bold hover:bg-[#0A0A0A] hover:text-[#F5FF00]"
                      >
                        {item.agentName}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 font-mono font-extrabold">
                    {item.delta !== null && (
                      <span className="border-2 border-[#0A0A0A] bg-[#FFFDF4] px-1.5 py-0.5">
                        {item.delta >= 0 ? '+' : ''}
                        {item.delta}
                      </span>
                    )}
                    <span className="text-[10px]">
                      {new Date(item.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 font-medium">{item.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
