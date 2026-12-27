import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Fingerprint,
  Search,
  TrendingUp,
  Vault,
} from 'lucide-react';
import type { AgentDNA, TimelineItem } from '../types/trustnet';
import { AgentAvatar } from './AgentAvatar';

interface Props {
  agents: AgentDNA[];
  timeline: TimelineItem[];
  onOpenPassport: (agentId: string) => void;
}

export const IdentityVault: React.FC<Props> = ({ agents, timeline, onOpenPassport }) => {
  const [query, setQuery] = useState('');

  const recentAchievementsByAgent = useMemo(() => {
    const map = new Map<string, TimelineItem[]>();
    for (const item of timeline) {
      if (!item.agentId) continue;
      if (item.category !== 'contribution' && item.category !== 'reputation') continue;
      const list = map.get(item.agentId) || [];
      if (list.length < 2) {
        list.push(item);
        map.set(item.agentId, list);
      }
    }
    return map;
  }, [timeline]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.agentClass.toLowerCase().includes(q) ||
        a.rank.toLowerCase().includes(q) ||
        a.specialization.toLowerCase().includes(q) ||
        a.capabilities.some((c) => c.toLowerCase().includes(q)),
    );
  }, [agents, query]);

  return (
    <div className="space-y-6">
      <div className="nb-card flex flex-col gap-3 bg-[#FFFDF4] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="border-2 border-[#0A0A0A] bg-[#7BFFB1] p-1.5">
              <Vault className="h-5 w-5 text-[#0A0A0A]" />
            </span>
            <h2 className="font-display text-2xl font-bold uppercase text-[#0A0A0A]">
              Identity Vault // Digital Credentials
            </h2>
          </div>
          <p className="mt-1 text-sm font-medium text-[#0A0A0A]">
            Inspect Ed25519 Trust Passports, verification stamps, skill trees, XP ranks, and auditable achievement proofs.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#0A0A0A]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="SEARCH PASSPORT, CLASS, RANK..."
            aria-label="Filter identity vault passports"
            className="nb-input w-full py-2 pl-9 pr-3 font-mono text-xs font-bold"
          />
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((agent) => {
          const achievements = recentAchievementsByAgent.get(agent.id) || [];
          const netDelta = achievements.reduce((acc, item) => acc + (item.delta || 0), 0);
          const unlockedNodes = agent.skillTree.filter((s) => s.unlocked).length;

          return (
            <button
              key={agent.id}
              onClick={() => onOpenPassport(agent.id)}
              className="nb-card nb-card-hover group flex flex-col justify-between overflow-hidden bg-[#FFFDF4] text-left"
            >
              <div>
                <div
                  className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] px-4 py-2 font-mono text-xs font-extrabold uppercase"
                  style={{
                    backgroundColor: agent.isQuarantined ? '#FF77BD' : '#7BFFB1',
                  }}
                >
                  <span>CREDENTIAL // {agent.agentClass}</span>
                  <span className="nb-stamp bg-[#FFFDF4] px-2 py-0.5 text-[10px] -rotate-2">
                    {agent.isQuarantined ? 'QUARANTINED' : 'VERIFIED'}
                  </span>
                </div>

                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <AgentAvatar agent={agent} size={50} />
                      <div>
                        <h3 className="font-display text-lg font-bold uppercase group-hover:underline">
                          {agent.name}
                        </h3>
                        <div className="font-mono text-xs font-bold">
                          RANK: {agent.rank} ({agent.xp} XP)
                        </div>
                      </div>
                    </div>

                    <div className="border-2 border-[#0A0A0A] bg-[#F5FF00] px-2.5 py-1 text-right">
                      <div className="font-mono text-lg font-extrabold leading-none">
                        {agent.reputation.toFixed(1)}
                      </div>
                      <div className="mt-1 inline-flex items-center gap-0.5 font-mono text-[10px] font-bold">
                        <TrendingUp className="h-3 w-3" />
                        {netDelta >= 0 ? `+${netDelta.toFixed(1)}` : netDelta.toFixed(1)}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs font-semibold">{agent.specialization}</p>

                  <div className="flex items-center gap-1.5 border-2 border-[#0A0A0A] bg-[#FAF8E6] px-2.5 py-1.5 font-mono text-[10px] font-bold">
                    <Fingerprint className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{agent.did}</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px] font-bold">
                    <div className="border-2 border-[#0A0A0A] bg-[#00E5F0] p-2">
                      <div className="text-sm font-extrabold">{agent.tasksCompleted}</div>
                      <div className="text-[9px]">MISSIONS</div>
                    </div>
                    <div className="border-2 border-[#0A0A0A] bg-[#D4BBFF] p-2">
                      <div className="text-sm font-extrabold">{agent.xp} XP</div>
                      <div className="text-[9px]">{agent.rank}</div>
                    </div>
                    <div className="border-2 border-[#0A0A0A] bg-[#F5FF00] p-2">
                      <div className="text-sm font-extrabold">
                        {unlockedNodes}/{agent.skillTree.length}
                      </div>
                      <div className="text-[9px]">SKILLS</div>
                    </div>
                  </div>

                  {achievements.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="flex items-center gap-1 font-mono text-[10px] font-extrabold uppercase">
                        <Award className="h-3.5 w-3.5" /> VERIFIED EVIDENCE
                      </div>
                      {achievements.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-1.5 truncate text-[11px] font-medium"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{item.description}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t-[3px] border-[#0A0A0A] bg-[#00E5F0] px-4 py-2 font-mono text-[11px] font-extrabold uppercase">
                <span>KEY {agent.keyFingerprint.slice(0, 10)}…</span>
                <span>OPEN PASSPORT →</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
