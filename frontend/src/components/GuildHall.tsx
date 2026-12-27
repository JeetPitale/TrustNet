import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import type { AgentClass, AgentDNA, TaskDetailResponse } from '../types/trustnet';
import { AgentAvatar } from './AgentAvatar';

interface Props {
  agents: AgentDNA[];
  onOpenPassport: (agentId: string) => void;
  onMissionLaunched: (detail: TaskDetailResponse) => void;
}

const ALL_CLASSES: Array<AgentClass | 'all'> = [
  'all',
  'Scout',
  'Architect',
  'Engineer',
  'Guardian',
  'Analyst',
];

const CLASS_HEADER_BG: Record<AgentClass, string> = {
  Scout: '#00E5F0',
  Architect: '#D4BBFF',
  Engineer: '#F5FF00',
  Guardian: '#7BFFB1',
  Analyst: '#FFE066',
};

export const GuildHall: React.FC<Props> = ({ agents, onOpenPassport, onMissionLaunched }) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<AgentClass | 'all'>('all');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const [reconId, setReconId] = useState('agent-nova-scout');
  const [analystId, setAnalystId] = useState('agent-ledger-prime');
  const [guardianId, setGuardianId] = useState('agent-sentinel-verify');
  const [deploying, setDeploying] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (classFilter !== 'all' && a.agentClass !== classFilter) return false;
      if (onlyAvailable && (a.isQuarantined || a.availability !== 'available')) return false;
      if (
        q &&
        !a.name.toLowerCase().includes(q) &&
        !a.specialization.toLowerCase().includes(q) &&
        !a.capabilities.some((c) => c.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [agents, search, classFilter, onlyAvailable]);

  const reconCandidates = useMemo(
    () =>
      agents.filter(
        (a) =>
          !a.isQuarantined &&
          !a.isSyntheticAdversary &&
          a.permissions.includes('research:execute'),
      ),
    [agents],
  );
  const analystCandidates = useMemo(
    () =>
      agents.filter(
        (a) =>
          !a.isQuarantined && !a.isSyntheticAdversary && a.permissions.includes('budget:propose'),
      ),
    [agents],
  );
  const guardianCandidates = useMemo(
    () =>
      agents.filter(
        (a) =>
          !a.isQuarantined &&
          !a.isSyntheticAdversary &&
          a.permissions.includes('validation:certify'),
      ),
    [agents],
  );

  const handleDispatchSquad = async () => {
    setDeploying(true);
    setErrMsg(null);
    try {
      const detail = await api.createTask({
        title: 'Guild Squad Dispatch: Campus Event Budget Plan',
        objective:
          'Plan a 200-attendee Campus AI Summit within a hard $5,000 budget, vegetarian catering, full stage AV, and >=10% contingency reserve.',
        submittedBy: 'Guild Hall Squad Recruiter',
        difficulty: 'Standard',
        requiredClasses: ['Scout', 'Analyst', 'Guardian'],
        xpReward: 90,
        preferredAgentIds: {
          research: reconId,
          budgeting: analystId,
          verification: guardianId,
        },
        stepDelayMs: 650,
        constraints: {
          maxBudget: 5000,
          minAttendees: 200,
          minContingencyPct: 10,
          requiredCategories: ['venue', 'catering', 'av', 'marketing'],
          dietaryRequirements: ['vegetarian'],
          requireHumanApproval: false,
          taskTemplate: 'campus-event-planner',
        },
      });
      onMissionLaunched(detail);
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Guild Hall Hero & Squad Recruitment Box */}
      <div className="nb-card grid gap-5 bg-[#FFFDF4] p-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center gap-2">
            <span className="border-2 border-[#0A0A0A] bg-[#F5FF00] p-1.5">
              <Compass className="h-5 w-5 text-[#0A0A0A]" />
            </span>
            <h2 className="font-display text-2xl font-bold uppercase text-[#0A0A0A]">
              Guild Hall // Trading Deck
            </h2>
          </div>
          <p className="text-sm font-medium text-[#0A0A0A]">
            Inspect retro collectible agent profiles across all 5 classes, verify skill trees and permission boundaries, and dispatch a 3-agent mission squad.
          </p>
          <div className="border-2 border-[#0A0A0A] bg-[#00E5F0] p-3 font-mono text-[11px] font-bold text-[#0A0A0A]">
            RULE // XP &amp; Rank derive strictly from signed, verified receipts and never bypass access scopes.
          </div>
        </div>

        <div className="border-[3px] border-[#0A0A0A] bg-[#FAF8E6] p-4 shadow-[4px_4px_0px_#0A0A0A] lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0A0A0A] pb-2">
            <span className="flex items-center gap-1.5 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]">
              <Users className="h-4 w-4" /> Assemble 3-Agent Squad
            </span>
            <span className="border-2 border-[#0A0A0A] bg-[#7BFFB1] px-2 py-0.5 font-mono text-[11px] font-extrabold">
              +90 XP POOL
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-mono text-[11px] font-bold uppercase">
                1. Recon (Scout/Arch)
              </label>
              <select
                value={reconId}
                onChange={(e) => setReconId(e.target.value)}
                className="nb-input w-full px-2.5 py-2 font-mono text-xs font-bold"
              >
                {reconCandidates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.agentClass})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-mono text-[11px] font-bold uppercase">
                2. Analyst / Eng
              </label>
              <select
                value={analystId}
                onChange={(e) => setAnalystId(e.target.value)}
                className="nb-input w-full px-2.5 py-2 font-mono text-xs font-bold"
              >
                {analystCandidates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.agentClass})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-mono text-[11px] font-bold uppercase">
                3. Guardian
              </label>
              <select
                value={guardianId}
                onChange={(e) => setGuardianId(e.target.value)}
                className="nb-input w-full px-2.5 py-2 font-mono text-xs font-bold"
              >
                {guardianCandidates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.agentClass})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {errMsg && (
            <div className="mt-2 border-2 border-[#0A0A0A] bg-[#FF77BD] p-2 font-mono text-xs font-bold">
              {errMsg}
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              disabled={deploying}
              onClick={handleDispatchSquad}
              className="nb-btn inline-flex items-center gap-2 bg-[#F5FF00] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {deploying ? 'DISPATCHING...' : 'DEPLOY SQUAD TO MISSION ROOM →'}
            </button>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="nb-card flex flex-col gap-3 bg-[#FFFDF4] p-3.5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {ALL_CLASSES.map((cls) => (
            <button
              key={cls}
              onClick={() => setClassFilter(cls)}
              className={`nb-btn-sm px-3 py-1.5 font-mono text-xs font-bold uppercase ${
                classFilter === cls
                  ? 'bg-[#0A0A0A] text-[#F5FF00]'
                  : 'bg-[#FAF8E6] text-[#0A0A0A] hover:bg-[#00E5F0]'
              }`}
            >
              {cls === 'all' ? 'ALL CLASSES' : cls}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-xs font-bold">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
              className="h-4 w-4 accent-[#0A0A0A]"
            />
            AVAILABLE ONLY
          </label>
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#0A0A0A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="SEARCH AGENT OR SKILL..."
              className="nb-input w-full py-1.5 pl-8 pr-3 font-mono text-xs font-semibold"
            />
          </div>
        </div>
      </div>

      {/* Retro Collectible Trading Cards Grid */}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filteredAgents.map((agent, index) => {
          const nextRankThreshold =
            agent.xp < 100 ? 100 : agent.xp < 250 ? 250 : agent.xp < 500 ? 500 : 900;
          const pct = Math.min(100, Math.round((agent.xp / nextRankThreshold) * 100));
          const headerBg = agent.isQuarantined
            ? '#FF77BD'
            : CLASS_HEADER_BG[agent.agentClass] || '#00E5F0';

          return (
            <article
              key={agent.id}
              className="nb-card nb-card-hover flex flex-col justify-between overflow-hidden bg-[#FFFDF4]"
            >
              <div>
                {/* Trading Card Top Frame */}
                <div
                  className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] px-4 py-2 font-mono text-xs font-extrabold uppercase"
                  style={{ backgroundColor: headerBg }}
                >
                  <span>
                    #{String(index + 1).padStart(3, '0')} // {agent.agentClass}
                  </span>
                  <span className="border-2 border-[#0A0A0A] bg-[#0A0A0A] px-2 py-0.5 text-[10px] text-[#F5FF00]">
                    {agent.rank}
                  </span>
                </div>

                <div className="space-y-3 p-4">
                  {/* Avatar + Identity */}
                  <div className="flex items-start gap-3">
                    <div className="nb-graph-bg border-2 border-[#0A0A0A] p-1.5">
                      <AgentAvatar agent={agent} size={56} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate font-display text-lg font-bold uppercase text-[#0A0A0A]">
                          {agent.name}
                        </h3>
                        {agent.isQuarantined ? (
                          <ShieldAlert className="h-4 w-4 shrink-0 text-[#0A0A0A]" />
                        ) : (
                          <ShieldCheck className="h-4 w-4 shrink-0 text-[#0A0A0A]" />
                        )}
                      </div>
                      <div className="font-mono text-[11px] font-bold text-[#0A0A0A]/80">
                        OWNER: {agent.owner}
                      </div>
                      <div className="mt-1 truncate border border-[#0A0A0A] bg-[#FAF8E6] px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                        {agent.did}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs font-semibold leading-snug text-[#0A0A0A]">
                    {agent.specialization}
                  </p>

                  {/* Dual Trust & XP Meters */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="border-2 border-[#0A0A0A] bg-[#7BFFB1] p-2">
                      <div className="font-mono text-[10px] font-extrabold uppercase">
                        TRUST SCORE
                      </div>
                      <div className="font-mono text-lg font-extrabold">
                        {agent.reputation.toFixed(1)}
                        <span className="text-xs">/100</span>
                      </div>
                    </div>
                    <div className="border-2 border-[#0A0A0A] bg-[#F5FF00] p-2">
                      <div className="flex justify-between font-mono text-[10px] font-extrabold uppercase">
                        <span>VERIFIED XP</span>
                        <span>{agent.xp}</span>
                      </div>
                      <div className="mt-2 h-2.5 border-2 border-[#0A0A0A] bg-[#FFFDF4]">
                        <div
                          className="h-full bg-[#0A0A0A]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Skill Tree */}
                  <div className="space-y-1">
                    <div className="font-mono text-[10px] font-extrabold uppercase">
                      SKILL TREE NODES
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {agent.skillTree.map((sk) => (
                        <span
                          key={sk.id}
                          className={`inline-flex items-center gap-1 border-2 border-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold ${
                            sk.unlocked
                              ? 'bg-[#7BFFB1] text-[#0A0A0A]'
                              : 'bg-[#FAF8E6] text-[#0A0A0A]/50'
                          }`}
                        >
                          {sk.unlocked ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Lock className="h-3 w-3" />
                          )}
                          {sk.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Permission Scopes */}
                  <div className="flex flex-wrap gap-1">
                    {agent.permissions.map((p) => (
                      <span
                        key={p}
                        className="border border-[#0A0A0A] bg-[#FAF8E6] px-1.5 py-0.5 font-mono text-[10px] font-bold"
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t-[3px] border-[#0A0A0A] bg-[#FAF8E6] px-4 py-2.5">
                <span
                  className={`border-2 border-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                    agent.isQuarantined ? 'bg-[#FF77BD]' : 'bg-[#FFFDF4]'
                  }`}
                >
                  {agent.isQuarantined ? 'QUARANTINED' : agent.availability}
                </span>
                <button
                  onClick={() => onOpenPassport(agent.id)}
                  className="nb-btn-sm bg-[#00E5F0] px-3 py-1 font-mono text-[11px] font-extrabold uppercase text-[#0A0A0A]"
                >
                  TRUST PASSPORT →
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
