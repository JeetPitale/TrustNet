import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flame,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  AgentClass,
  QuestDifficulty,
  TaskConstraints,
  TaskDetailResponse,
  TaskRecord,
} from '../types/trustnet';

interface Props {
  tasks: TaskRecord[];
  onMissionStarted: (detail: TaskDetailResponse) => void;
  onInspectMission: (taskId: string) => void;
}

interface QuestTemplate {
  id: 'campus-event-planner' | 'cloud-cost-optimization' | 'vendor-security-triage';
  code: string;
  title: string;
  objective: string;
  difficulty: QuestDifficulty;
  requiredClasses: AgentClass[];
  estimatedEffort: string;
  verificationRequirements: string;
  xpReward: number;
  completionCriteria: string[];
  constraints: TaskConstraints;
}

const QUEST_TEMPLATES: QuestTemplate[] = [
  {
    id: 'campus-event-planner',
    code: 'QST-001',
    title: 'Campus Event Budget Planner',
    objective:
      'Plan a 200-attendee Campus AI & Innovation Summit under a hard $5,000 budget with vegetarian catering, full stage AV, marketing, and >=10% contingency reserve.',
    difficulty: 'Standard',
    requiredClasses: ['Scout', 'Analyst', 'Guardian'],
    estimatedEffort: '3 Stages • Squad Co-op',
    verificationRequirements: 'Independent Guardian arithmetic reconciliation + Ed25519 receipts',
    xpReward: 90,
    completionCriteria: [
      'Venue capacity >= 200 attendees',
      'Total cost <= $5,000 cap',
      'Contingency reserve >= 10%',
      'Vegetarian dietary compliance verified',
    ],
    constraints: {
      maxBudget: 5000,
      minAttendees: 200,
      minContingencyPct: 10,
      requiredCategories: ['venue', 'catering', 'av', 'marketing'],
      dietaryRequirements: ['vegetarian'],
      requireHumanApproval: false,
      injectFaultScenario: false,
      taskTemplate: 'campus-event-planner',
    },
  },
  {
    id: 'cloud-cost-optimization',
    code: 'QST-002',
    title: 'Cloud Fleet FinOps Optimization',
    objective:
      'Optimize multi-AZ compute, intelligent tiered storage, OpenTelemetry tracing, and PrivateLink network egress under $12,000/mo with >=15% burst reserve.',
    difficulty: 'High-Stakes',
    requiredClasses: ['Scout', 'Analyst', 'Guardian'],
    estimatedEffort: '3 Stages • High-Stakes FinOps',
    verificationRequirements: 'Independent cost recomputation + Guardian signed receipts',
    xpReward: 120,
    completionCriteria: [
      'Cover compute, storage, observability & network',
      'Monthly spend <= $12,000',
      'Maintain >= 15% burst reserve',
    ],
    constraints: {
      maxBudget: 12000,
      minAttendees: 200,
      minContingencyPct: 15,
      requiredCategories: ['compute', 'storage', 'observability', 'network'],
      dietaryRequirements: [],
      requireHumanApproval: false,
      injectFaultScenario: false,
      taskTemplate: 'cloud-cost-optimization',
    },
  },
  {
    id: 'vendor-security-triage',
    code: 'QST-003',
    title: 'Zero-Trust Hardening Stack',
    objective:
      'Architect and implement zero-trust OIDC identity, continuous SBOM scanning, PII redaction proxy, and SIEM audit vault under $8,500 budget.',
    difficulty: 'Critical',
    requiredClasses: ['Architect', 'Engineer', 'Guardian'],
    estimatedEffort: '3 Stages • Critical SecOps',
    verificationRequirements: 'Zero-trust Guardian audit + output SHA-256 digest proof',
    xpReward: 150,
    completionCriteria: [
      'Cover identity, appsec, data-guard & audit',
      'Total allocation <= $8,500',
      'Reserve >= 10%',
    ],
    constraints: {
      maxBudget: 8500,
      minAttendees: 200,
      minContingencyPct: 10,
      requiredCategories: ['identity', 'appsec', 'data-guard', 'audit'],
      dietaryRequirements: [],
      requireHumanApproval: false,
      injectFaultScenario: false,
      taskTemplate: 'vendor-security-triage',
    },
  },
];

function statusCardBg(status: TaskRecord['status']): string {
  if (status === 'completed') return '#7BFFB1';
  if (['running', 'forming_team', 'paused', 'awaiting_approval'].includes(status)) {
    return '#00E5F0';
  }
  if (status === 'stopped' || status === 'failed') return '#FF77BD';
  return '#F5FF00';
}

export const MissionBoard: React.FC<Props> = ({
  tasks,
  onMissionStarted,
  onInspectMission,
}) => {
  const [showCustom, setShowCustom] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<QuestTemplate>(QUEST_TEMPLATES[0]);
  const [title, setTitle] = useState(QUEST_TEMPLATES[0].title);
  const [objective, setObjective] = useState(QUEST_TEMPLATES[0].objective);
  const [maxBudget, setMaxBudget] = useState(5000);
  const [minAttendees, setMinAttendees] = useState(200);
  const [minContingencyPct, setMinContingencyPct] = useState(10);
  const [requireHumanApproval, setRequireHumanApproval] = useState(false);
  const [injectFaultScenario, setInjectFaultScenario] = useState(false);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const launchPreset = async (q: QuestTemplate, withFault = false) => {
    setLaunchingId(q.id);
    setErrorMsg(null);
    try {
      const detail = await api.createTask({
        title: withFault ? `${q.title} (Fault Test)` : q.title,
        objective: q.objective,
        submittedBy: 'Mission Board',
        difficulty: q.difficulty,
        requiredClasses: q.requiredClasses,
        xpReward: q.xpReward,
        stepDelayMs: 650,
        constraints: {
          ...q.constraints,
          injectFaultScenario: withFault,
        },
      });
      onMissionStarted(detail);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLaunchingId(null);
    }
  };

  const handleLaunchCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setLaunchingId('custom');
    setErrorMsg(null);
    try {
      const detail = await api.createTask({
        title,
        objective,
        submittedBy: 'Network Commander',
        difficulty: selectedTemplate.difficulty,
        requiredClasses: selectedTemplate.requiredClasses,
        xpReward: selectedTemplate.xpReward,
        stepDelayMs: 650,
        constraints: {
          ...selectedTemplate.constraints,
          maxBudget: Number(maxBudget),
          minAttendees: Number(minAttendees),
          minContingencyPct: Number(minContingencyPct),
          requireHumanApproval,
          injectFaultScenario,
        },
      });
      setShowCustom(false);
      onMissionStarted(detail);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLaunchingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mission Board Header */}
      <div className="nb-card flex flex-col gap-4 bg-[#FFFDF4] p-5 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="border-2 border-[#0A0A0A] bg-[#D4BBFF] p-1.5">
              <Sparkles className="h-5 w-5 text-[#0A0A0A]" />
            </span>
            <h2 className="font-display text-2xl font-bold uppercase text-[#0A0A0A]">
              Mission Board // Collectible Quests
            </h2>
          </div>
          <p className="mt-1 text-sm font-medium text-[#0A0A0A]">
            Yellow = Available Quests • Cyan = Active Missions • Mint Green = Verified Complete.
          </p>
        </div>

        <button
          onClick={() => setShowCustom((v) => !v)}
          className="nb-btn inline-flex shrink-0 items-center gap-2 bg-[#00E5F0] px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]"
        >
          <PlusCircle className="h-4 w-4" />
          {showCustom ? 'CLOSE QUEST FORGE' : 'CREATE CUSTOM QUEST'}
        </button>
      </div>

      {errorMsg && (
        <div className="nb-card bg-[#FF77BD] p-3 font-mono text-xs font-bold text-[#0A0A0A]">
          {errorMsg}
        </div>
      )}

      {/* Custom Quest Builder */}
      {showCustom && (
        <form
          onSubmit={handleLaunchCustom}
          className="nb-card space-y-4 bg-[#FFFDF4] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0A0A0A] pb-3">
            <h3 className="font-display text-base font-bold uppercase">
              CUSTOM QUEST CONTRACT BUILDER
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {QUEST_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setSelectedTemplate(tpl);
                    setTitle(tpl.title);
                    setObjective(tpl.objective);
                    setMaxBudget(tpl.constraints.maxBudget);
                    setMinAttendees(tpl.constraints.minAttendees);
                    setMinContingencyPct(tpl.constraints.minContingencyPct);
                  }}
                  className={`nb-btn-sm px-2.5 py-1 font-mono text-xs font-bold ${
                    selectedTemplate.id === tpl.id ? 'bg-[#F5FF00]' : 'bg-[#FAF8E6]'
                  }`}
                >
                  {tpl.code}: {tpl.title}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block font-mono text-xs font-bold uppercase">
                Quest Title
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="nb-input w-full px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-mono text-xs font-bold uppercase">
                  Cap ($)
                </label>
                <input
                  type="number"
                  min={500}
                  max={500000}
                  required
                  value={maxBudget}
                  onChange={(e) => setMaxBudget(Number(e.target.value))}
                  className="nb-input w-full px-3 py-2 font-mono text-sm font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-xs font-bold uppercase">
                  Capacity
                </label>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  required
                  value={minAttendees}
                  onChange={(e) => setMinAttendees(Number(e.target.value))}
                  className="nb-input w-full px-3 py-2 font-mono text-sm font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-xs font-bold uppercase">
                  Reserve %
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  required
                  value={minContingencyPct}
                  onChange={(e) => setMinContingencyPct(Number(e.target.value))}
                  className="nb-input w-full px-3 py-2 font-mono text-sm font-bold"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold uppercase">
              Mission Objective
            </label>
            <textarea
              rows={2}
              required
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="nb-input w-full px-3 py-2 text-sm font-medium"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[#0A0A0A] pt-3 font-mono text-xs font-bold">
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={requireHumanApproval}
                  onChange={(e) => setRequireHumanApproval(e.target.checked)}
                  className="h-4 w-4 accent-[#0A0A0A]"
                />
                REQUIRE COMMANDER GATE
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={injectFaultScenario}
                  onChange={(e) => setInjectFaultScenario(e.target.checked)}
                  className="h-4 w-4 accent-[#0A0A0A]"
                />
                INJECT CORRUPTED AGENT FAULT
              </label>
            </div>
            <button
              type="submit"
              disabled={launchingId !== null}
              className="nb-btn bg-[#F5FF00] px-5 py-2 font-extrabold uppercase text-[#0A0A0A] disabled:opacity-50"
            >
              {launchingId === 'custom' ? 'DEPLOYING...' : 'LAUNCH QUEST →'}
            </button>
          </div>
        </form>
      )}

      {/* Available Quests (Yellow Header Collectible Cards) */}
      <div>
        <div className="mb-3 flex items-center gap-2">
          <span className="nb-stamp bg-[#F5FF00] px-2.5 py-0.5 text-xs">
            AVAILABLE QUEST CONTRACTS ({QUEST_TEMPLATES.length})
          </span>
        </div>
        <div className="grid gap-5 lg:grid-cols-3">
          {QUEST_TEMPLATES.map((q) => (
            <div
              key={q.id}
              className="nb-card nb-card-hover flex flex-col justify-between overflow-hidden bg-[#FFFDF4]"
            >
              <div>
                <div className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] bg-[#F5FF00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase">
                  <span>
                    {q.code} // {q.difficulty}
                  </span>
                  <span className="border-2 border-[#0A0A0A] bg-[#0A0A0A] px-2 py-0.5 text-[#F5FF00]">
                    +{q.xpReward} XP
                  </span>
                </div>

                <div className="space-y-3 p-4">
                  <h3 className="font-display text-lg font-bold uppercase text-[#0A0A0A]">
                    {q.title}
                  </h3>
                  <p className="text-xs font-medium leading-relaxed text-[#0A0A0A]">
                    {q.objective}
                  </p>

                  <div className="border-2 border-[#0A0A0A] bg-[#FAF8E6] p-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase">
                      <Users className="h-3.5 w-3.5" /> REQUIRED CLASSES
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {q.requiredClasses.map((cls, i) => (
                        <span
                          key={i}
                          className="border-2 border-[#0A0A0A] bg-[#D4BBFF] px-2 py-0.5 font-mono text-[11px] font-bold"
                        >
                          {cls}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="font-mono text-[10px] font-extrabold uppercase">
                      COMPLETION CRITERIA
                    </div>
                    {q.completionCriteria.map((crit, i) => (
                      <div key={i} className="flex items-start gap-1.5 text-xs font-medium">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0A0A0A]" />
                        <span>{crit}</span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1 border-t-2 border-[#0A0A0A] pt-2 font-mono text-[11px] font-semibold">
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" /> {q.estimatedEffort}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5" /> {q.verificationRequirements}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t-[3px] border-[#0A0A0A] bg-[#FAF8E6] p-4">
                <button
                  disabled={launchingId !== null}
                  onClick={() => launchPreset(q, false)}
                  className="nb-btn inline-flex w-full items-center justify-center gap-2 bg-[#F5FF00] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A] disabled:opacity-50"
                >
                  <Flame className="h-4 w-4" />
                  {launchingId === q.id ? 'DISPATCHING...' : 'ACCEPT & LAUNCH QUEST'}
                </button>
                {q.id === 'campus-event-planner' && (
                  <button
                    disabled={launchingId !== null}
                    onClick={() => launchPreset(q, true)}
                    className="nb-btn-sm w-full bg-[#FF77BD] px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-[#0A0A0A]"
                  >
                    TEST CORRUPTED AGENT (AUTO-REPLACE)
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Active & Completed Mission Quest Cards */}
      <div>
        <div className="mb-3 flex items-center gap-2">
          <span className="nb-stamp bg-[#00E5F0] px-2.5 py-0.5 text-xs">
            MISSION LEDGER ({tasks.length})
          </span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {tasks.slice(0, 10).map((t) => {
            const bg = statusCardBg(t.status);
            return (
              <div
                key={t.id}
                className="nb-card nb-card-hover flex flex-col justify-between bg-[#FFFDF4]"
              >
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[#0A0A0A] px-4 py-2 font-mono text-xs font-extrabold uppercase"
                  style={{ backgroundColor: bg }}
                >
                  <span>
                    {t.id} // {t.difficulty}
                  </span>
                  <span className="border-2 border-[#0A0A0A] bg-[#FFFDF4] px-2 py-0.5 text-[10px]">
                    {t.status === 'completed' ? 'VERIFIED COMPLETE' : t.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-bold uppercase text-[#0A0A0A]">
                      {t.title}
                    </h3>
                    <span className="shrink-0 border-2 border-[#0A0A0A] bg-[#F5FF00] px-2 py-0.5 font-mono text-[11px] font-extrabold">
                      +{t.xpReward} XP
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[#0A0A0A]/85">{t.objective}</p>

                  {/* Progress Bar */}
                  <div>
                    <div className="mb-1 flex justify-between font-mono text-[10px] font-bold">
                      <span>CLASSES: {t.requiredClasses.join(' → ')}</span>
                      <span>{t.progressPct}%</span>
                    </div>
                    <div className="h-3 border-2 border-[#0A0A0A] bg-[#FAF8E6]">
                      <div
                        className="h-full transition-all duration-300"
                        style={{ width: `${t.progressPct}%`, backgroundColor: bg }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t-2 border-[#0A0A0A] bg-[#FAF8E6] px-4 py-2">
                  <span className="font-mono text-[10px] font-bold">
                    BY: {t.submittedBy}
                  </span>
                  <button
                    onClick={() => onInspectMission(t.id)}
                    className="nb-btn-sm bg-[#00E5F0] px-3 py-1 font-mono text-[11px] font-extrabold uppercase text-[#0A0A0A]"
                  >
                    OPEN MISSION ROOM →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
