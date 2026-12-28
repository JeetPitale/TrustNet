import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FastForward,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  AgentDNA,
  SubtaskRecord,
  TaskDetailResponse,
  TaskRecord,
} from '../types/trustnet';
import { AgentAvatar } from './AgentAvatar';
import { TrustNetLogo } from './TrustNetLogo';

interface Props {
  agents: AgentDNA[];
  tasks: TaskRecord[];
  activeTaskDetail: TaskDetailResponse | null;
  selectedTaskId: string | null;
  autoReplaySignal?: number;
  supervisorAuthenticated: boolean;
  onSelectTask: (taskId: string) => void;
  onTaskUpdated: (detail: TaskDetailResponse) => void;
  onRequireLogin: () => void;
  onOpenPassport: (agentId: string) => void;
  onOpenMissionBoard: () => void;
}

function statusHeaderColor(status: string): string {
  switch (status) {
    case 'completed':
    case 'passed':
      return '#7BFFB1';
    case 'running':
    case 'forming_team':
      return '#00E5F0';
    case 'paused':
    case 'awaiting_approval':
    case 'pending':
      return '#F5FF00';
    case 'stopped':
    case 'failed':
    case 'failed_validation':
    case 'cancelled':
      return '#FF77BD';
    default:
      return '#FFFDF4';
  }
}

export const CommandCenter: React.FC<Props> = ({
  agents,
  tasks,
  activeTaskDetail,
  selectedTaskId,
  autoReplaySignal = 0,
  supervisorAuthenticated,
  onSelectTask,
  onTaskUpdated,
  onRequireLogin,
  onOpenPassport,
  onOpenMissionBoard,
}) => {
  const [controlBusy, setControlBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedSubtask, setExpandedSubtask] = useState<string | null>(null);
  const [expandedMsgs, setExpandedMsgs] = useState<Record<string, boolean>>({});

  const [replayActive, setReplayActive] = useState(false);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayStep, setReplayStep] = useState(0);

  const agentMap = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  const task = activeTaskDetail?.task;
  const subtasks = activeTaskDetail?.subtasks || [];
  const messages = activeTaskDetail?.messages || [];
  const pendingApprovals = (activeTaskDetail?.approvals || []).filter((a) => a.status === 'pending');

  useEffect(() => {
    setReplayActive(false);
    setReplayPlaying(false);
    setReplayStep(0);
  }, [selectedTaskId]);

  useEffect(() => {
    if (autoReplaySignal > 0 && messages.length > 0) {
      setReplayActive(true);
      setReplayStep(1);
      setReplayPlaying(true);
    }
  }, [autoReplaySignal, messages.length]);

  useEffect(() => {
    if (!replayActive || !replayPlaying) return;
    if (replayStep >= messages.length) {
      setReplayPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setReplayStep((s) => Math.min(messages.length, s + 1));
    }, 900);
    return () => clearTimeout(timer);
  }, [replayActive, replayPlaying, replayStep, messages.length]);

  const visibleMessages = useMemo(() => {
    if (!replayActive) return messages;
    return messages.slice(0, replayStep);
  }, [messages, replayActive, replayStep]);

  const handleTaskControl = async (action: 'pause' | 'resume' | 'stop') => {
    if (!activeTaskDetail) return;
    if (!supervisorAuthenticated) {
      onRequireLogin();
      return;
    }
    setControlBusy(true);
    setErrorMsg(null);
    try {
      if (action === 'pause') await api.pauseTask(activeTaskDetail.task.id);
      if (action === 'resume') await api.resumeTask(activeTaskDetail.task.id);
      if (action === 'stop') await api.stopTask(activeTaskDetail.task.id);
      const refreshed = await api.getTask(activeTaskDetail.task.id);
      onTaskUpdated(refreshed);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setControlBusy(false);
    }
  };

  const handleApprovalDecision = async (approvalId: string, decision: 'approved' | 'rejected') => {
    if (!supervisorAuthenticated) {
      onRequireLogin();
      return;
    }
    setControlBusy(true);
    setErrorMsg(null);
    try {
      await api.decideApproval(approvalId, decision, 'Decided in Live Mission Room');
      if (activeTaskDetail) {
        const refreshed = await api.getTask(activeTaskDetail.task.id);
        onTaskUpdated(refreshed);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setControlBusy(false);
    }
  };

  const startReplay = () => {
    setReplayActive(true);
    setReplayStep(1);
    setReplayPlaying(true);
  };

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="nb-card flex flex-col gap-3 bg-[#FFFDF4] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <span className="border-2 border-[#0A0A0A] bg-[#00E5F0] px-2.5 py-1 font-mono text-xs font-extrabold uppercase">
            MISSION_ROOM.EXE
          </span>
          <select
            value={selectedTaskId || ''}
            onChange={(e) => onSelectTask(e.target.value)}
            aria-label="Select active mission"
            className="nb-input max-w-md px-3 py-2 font-mono text-xs font-bold"
          >
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.status.toUpperCase()}] {t.title} ({t.id})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {task && messages.length > 0 && ['completed', 'stopped', 'failed'].includes(task.status) && (
            <div className="inline-flex items-center gap-1 border-2 border-[#0A0A0A] bg-[#D4BBFF] p-1 shadow-[3px_3px_0px_#0A0A0A]">
              {!replayActive ? (
                <button
                  onClick={startReplay}
                  className="inline-flex items-center gap-1.5 px-3 py-1 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" /> REPLAY MISSION
                </button>
              ) : (
                <>
                  <button
                    onClick={() => setReplayPlaying((p) => !p)}
                    className="border border-[#0A0A0A] bg-[#FFFDF4] px-2 py-1"
                    aria-label={replayPlaying ? 'Pause replay' : 'Play replay'}
                  >
                    {replayPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    onClick={() => setReplayStep((s) => Math.min(messages.length, s + 1))}
                    className="border border-[#0A0A0A] bg-[#FFFDF4] px-2 py-1"
                    title="Step forward"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-2 font-mono text-xs font-bold">
                    {replayStep}/{messages.length}
                  </span>
                  <button
                    onClick={() => {
                      setReplayActive(false);
                      setReplayPlaying(false);
                    }}
                    className="border border-[#0A0A0A] bg-[#FFFDF4] px-2 py-1"
                    title="Exit Replay"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          )}

          <button
            onClick={onOpenMissionBoard}
            className="nb-btn-sm bg-[#F5FF00] px-3.5 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]"
          >
            + NEW QUEST
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="nb-card bg-[#FF77BD] p-3 font-mono text-xs font-bold text-[#0A0A0A]">
          {errorMsg}
        </div>
      )}

      {!task ? (
        <div className="nb-card bg-[#FFFDF4] p-12 text-center font-mono text-sm font-bold">
          SELECT OR LAUNCH A QUEST FROM THE MISSION BOARD.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Mission Tactical Summary & Physical Control Buttons */}
          <div className="nb-card overflow-hidden bg-[#FFFDF4]">
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[#0A0A0A] px-5 py-2.5 font-mono text-xs font-extrabold uppercase"
              style={{ backgroundColor: statusHeaderColor(task.status) }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span>{task.id}</span>
                <span>//</span>
                <span>{task.difficulty}</span>
                <span>//</span>
                <span>+{task.xpReward} XP POOL</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="border-2 border-[#0A0A0A] bg-[#0A0A0A] px-2 py-0.5 text-[#F5FF00]">
                  {task.executionMode}
                </span>
                {task.status === 'completed' && (
                  <span className="nb-stamp bg-[#FFFDF4] px-2.5 py-0.5 text-[11px] text-[#0A0A0A]">
                    ★ VERIFIED COMPLETE
                  </span>
                )}
              </div>
            </div>

            <div className="p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-2">
                  <h2 className="font-display text-2xl font-bold uppercase text-[#0A0A0A]">
                    {task.title}
                  </h2>
                  <p className="max-w-3xl text-sm font-medium text-[#0A0A0A]">{task.objective}</p>
                </div>

                {/* Commander Pause / Resume / Stop Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {['running', 'forming_team', 'awaiting_approval'].includes(task.status) && (
                    <button
                      disabled={controlBusy}
                      onClick={() => handleTaskControl('pause')}
                      className="nb-btn inline-flex items-center gap-1.5 bg-[#F5FF00] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A] disabled:opacity-50"
                    >
                      <Pause className="h-3.5 w-3.5" /> PAUSE
                    </button>
                  )}
                  {task.status === 'paused' && (
                    <button
                      disabled={controlBusy}
                      onClick={() => handleTaskControl('resume')}
                      className="nb-btn inline-flex items-center gap-1.5 bg-[#7BFFB1] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A] disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" /> RESUME
                    </button>
                  )}
                  {!['completed', 'stopped', 'failed'].includes(task.status) && (
                    <button
                      disabled={controlBusy}
                      onClick={() => handleTaskControl('stop')}
                      className="nb-btn inline-flex items-center gap-1.5 bg-[#FF77BD] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A] disabled:opacity-50"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" /> EMERGENCY STOP
                    </button>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="mt-4">
                <div className="mb-1 flex justify-between font-mono text-xs font-bold">
                  <span>MISSION PROGRESS</span>
                  <span>{task.progressPct}%</span>
                </div>
                <div className="h-4 border-2 border-[#0A0A0A] bg-[#FAF8E6]">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${task.progressPct}%`,
                      backgroundColor: statusHeaderColor(task.status),
                    }}
                  />
                </div>
              </div>

              {pendingApprovals.map((apr) => (
                <div
                  key={apr.id}
                  className="mt-4 flex flex-col gap-3 border-[3px] border-[#0A0A0A] bg-[#F5FF00] p-4 shadow-[4px_4px_0px_#0A0A0A] md:flex-row md:items-center md:justify-between"
                >
                  <div>
                    <div className="font-mono text-xs font-extrabold uppercase">
                      [!! COMMANDER APPROVAL GATE !!]
                    </div>
                    <div className="mt-1 text-sm font-bold">{apr.summary}</div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      disabled={controlBusy}
                      onClick={() => handleApprovalDecision(apr.id, 'approved')}
                      className="nb-btn-sm bg-[#7BFFB1] px-4 py-2 font-mono text-xs font-extrabold uppercase"
                    >
                      APPROVE & CERTIFY
                    </button>
                    <button
                      disabled={controlBusy}
                      onClick={() => handleApprovalDecision(apr.id, 'rejected')}
                      className="nb-btn-sm bg-[#FF77BD] px-4 py-2 font-mono text-xs font-extrabold uppercase"
                    >
                      REJECT & HALT
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Interconnected Visual Workflow Board */}
          <div className="nb-card bg-[#FFFDF4] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0A0A0A] pb-2.5">
              <h3 className="flex items-center gap-2 font-display text-base font-bold uppercase">
                <Users className="h-4 w-4" />
                WORKFLOW BLUEPRINT // INTERCONNECTED AGENT CARDS
              </h3>
              <span className="font-mono text-xs font-bold">
                CLICK ANY STAGE TO INSPECT I/O PAYLOAD
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {subtasks.map((sub: SubtaskRecord, idx: number) => {
                const agent = sub.assignedAgentId ? agentMap.get(sub.assignedAgentId) : null;
                const prevAgent = sub.previousAgentId ? agentMap.get(sub.previousAgentId) : null;
                const isExpanded = expandedSubtask === sub.id;
                const hdrColor = statusHeaderColor(sub.status);

                return (
                  <div key={sub.id} className="relative flex flex-col">
                    <button
                      onClick={() => setExpandedSubtask(isExpanded ? null : sub.id)}
                      className="nb-card-sm nb-card-hover flex flex-1 flex-col justify-between overflow-hidden bg-[#FAF8E6] text-left"
                    >
                      <div
                        className="flex w-full items-center justify-between border-b-2 border-[#0A0A0A] px-3 py-2 font-mono text-[11px] font-extrabold uppercase"
                        style={{ backgroundColor: hdrColor }}
                      >
                        <span>
                          0{idx + 1} // {sub.missionRole}
                        </span>
                        <span className="border border-[#0A0A0A] bg-[#FFFDF4] px-1.5 py-0.5 text-[10px]">
                          {sub.status.replace(/_/g, ' ')}
                        </span>
                      </div>

                      <div className="w-full space-y-3 p-3.5">
                        <div className="font-display text-sm font-bold uppercase text-[#0A0A0A]">
                          {sub.title}
                        </div>

                        {prevAgent && (
                          <div className="flex items-center gap-1.5 border-2 border-[#0A0A0A] bg-[#F5FF00] px-2.5 py-1.5 font-mono text-[10px] font-bold">
                            <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              REPLACED <s>{prevAgent.name}</s> → {agent?.name}
                            </span>
                          </div>
                        )}

                        {agent && (
                          <div className="flex items-center gap-2.5 border-2 border-[#0A0A0A] bg-[#FFFDF4] p-2">
                            <AgentAvatar agent={agent} size={38} />
                            <div>
                              <div className="font-display text-xs font-bold uppercase">
                                {agent.name}
                              </div>
                              <div className="font-mono text-[10px] font-bold text-[#0A0A0A]/80">
                                {agent.agentClass} • {agent.rank} • TR:{agent.reputation.toFixed(0)}
                              </div>
                            </div>
                          </div>
                        )}

                        {sub.validationNotes && (
                          <p className="text-xs font-medium leading-snug text-[#0A0A0A]">
                            {sub.validationNotes}
                          </p>
                        )}

                        <div>
                          <div className="mb-1 flex justify-between font-mono text-[10px] font-bold">
                            <span>SUBTASK STATUS</span>
                            <span>
                              {sub.status === 'completed'
                                ? '100%'
                                : sub.status === 'running'
                                  ? '60%'
                                  : sub.status === 'failed_validation' || sub.status === 'cancelled'
                                    ? 'HALTED'
                                    : '0%'}
                            </span>
                          </div>
                          <div className="h-2.5 border-2 border-[#0A0A0A] bg-[#FFFDF4]">
                            <div
                              className="h-full"
                              style={{
                                width:
                                  sub.status === 'completed'
                                    ? '100%'
                                    : sub.status === 'running'
                                      ? '60%'
                                      : sub.status === 'failed_validation' || sub.status === 'cancelled'
                                        ? '100%'
                                        : '0%',
                                backgroundColor: hdrColor,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex w-full items-center justify-between border-t-2 border-[#0A0A0A] bg-[#FFFDF4] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase">
                        <span>
                          {sub.dependsOn.length ? `AFTER: ${sub.dependsOn.join(', ')}` : 'ROOT'}
                        </span>
                        <span>{isExpanded ? 'HIDE I/O ▲' : 'INSPECT I/O ▼'}</span>
                      </div>
                    </button>

                    {idx < subtasks.length - 1 && (
                      <div className="hidden items-center justify-center py-1 md:flex">
                        <ArrowRight className="h-5 w-5 stroke-[3] text-[#0A0A0A]" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {expandedSubtask && (
              <div className="mt-4 border-[3px] border-[#0A0A0A] bg-[#0A0A0A] p-4 text-xs text-[#7BFFB1]">
                {(() => {
                  const sub = subtasks.find((s) => s.id === expandedSubtask);
                  if (!sub) return null;
                  return (
                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <div className="mb-1.5 font-mono font-bold text-[#00E5F0]">
                          &gt; SCOPED_INPUT_PAYLOAD
                        </div>
                        <pre className="max-h-56 overflow-auto border border-[#7BFFB1]/40 bg-[#111318] p-3 font-mono text-[11px]">
                          {JSON.stringify(sub.inputPayload, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="mb-1.5 font-mono font-bold text-[#F5FF00]">
                          &gt; STRUCTURED_AGENT_OUTPUT
                        </div>
                        <pre className="max-h-56 overflow-auto border border-[#7BFFB1]/40 bg-[#111318] p-3 font-mono text-[11px]">
                          {JSON.stringify(sub.outputPayload, null, 2)}
                        </pre>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Checkpoints */}
            <div className="mt-5 border-2 border-[#0A0A0A] bg-[#FAF8E6] p-3.5">
              <div className="mb-2 flex items-center justify-between font-mono text-xs font-extrabold uppercase">
                <span>OBJECTIVES &amp; CHECKPOINTS</span>
                <span className="border border-[#0A0A0A] bg-[#7BFFB1] px-2 py-0.5">
                  {subtasks.filter((s) => s.validationStatus === 'passed').length}/{subtasks.length}{' '}
                  STAGES VERIFIED
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {task.completionCriteria.map((crit, i) => {
                  const passed = task.status === 'completed';
                  return (
                    <div
                      key={i}
                      className={`flex items-start gap-2 border-2 border-[#0A0A0A] px-2.5 py-2 font-mono text-[11px] font-bold ${
                        passed ? 'bg-[#7BFFB1]' : 'bg-[#FFFDF4]'
                      }`}
                    >
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{crit}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Terminal Communication Panel + Final Verified Report */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Retro CRT Terminal Communication Panel */}
            <div className="nb-card overflow-hidden bg-[#0A0A0A] text-[#FAF8E6] lg:col-span-7">
              <div className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] bg-[#F5FF00] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]">
                <span className="flex items-center gap-2">
                  <Terminal className="h-4 w-4" />
                  {replayActive ? 'MISSION_REPLAY_TERMINAL.LOG' : 'SQUAD_COMMS_STREAM.TTY'} (
                  {visibleMessages.length})
                </span>
                {replayActive && (
                  <span className="border-2 border-[#0A0A0A] bg-[#0A0A0A] px-2 py-0.5 text-[10px] text-[#00E5F0]">
                    STEP {replayStep}/{messages.length}
                  </span>
                )}
              </div>

              <div className="max-h-[500px] space-y-2.5 overflow-y-auto p-4 font-mono text-xs">
                {visibleMessages.map((msg) => {
                  const sender = agentMap.get(msg.senderId);
                  const open = Boolean(expandedMsgs[msg.id]);
                  const tagColor =
                    msg.kind === 'security_alert'
                      ? 'bg-[#FF77BD] text-[#0A0A0A]'
                      : msg.kind === 'handoff'
                        ? 'bg-[#F5FF00] text-[#0A0A0A]'
                        : msg.kind === 'final_synthesis'
                          ? 'bg-[#7BFFB1] text-[#0A0A0A]'
                          : msg.kind === 'human_control'
                            ? 'bg-[#00E5F0] text-[#0A0A0A]'
                            : 'bg-[#D4BBFF] text-[#0A0A0A]';

                  return (
                    <div
                      key={msg.id}
                      className="border-2 border-[#FAF8E6]/25 bg-[#12141A] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[#00E5F0]">&gt;</span>
                          <button
                            type="button"
                            onClick={() => sender && onOpenPassport(sender.id)}
                            className="font-bold text-[#F5FF00] hover:underline"
                          >
                            {msg.senderName}
                          </button>
                          <span className={`px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${tagColor}`}>
                            {msg.kind.replace(/_/g, ' ')}
                          </span>
                          {msg.signatureValid && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-[#7BFFB1]">
                              <ShieldCheck className="h-3 w-3" /> ED25519_OK
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-[#FAF8E6]/60">
                          {new Date(msg.createdAt).toLocaleTimeString()}
                        </span>
                      </div>

                      <p className="mt-1.5 font-sans text-xs leading-relaxed text-[#FAF8E6]">
                        {msg.summary}
                      </p>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMsgs((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="mt-2 inline-flex items-center gap-1 text-[11px] text-[#00E5F0] hover:underline"
                      >
                        {open ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        {open ? 'HIDE PAYLOAD' : 'INSPECT SIGNED PAYLOAD'}
                      </button>

                      {open && (
                        <div className="mt-2 space-y-1.5">
                          <div className="text-[10px] text-[#FAF8E6]/70">
                            SIG: {msg.signature.slice(0, 44)}… | MODE: {msg.executionMode}
                          </div>
                          <pre className="max-h-44 overflow-auto border border-[#FAF8E6]/20 bg-[#0A0A0A] p-2.5 text-[11px] text-[#7BFFB1]">
                            {JSON.stringify(msg.payload, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Verified Mission Report */}
            <div className="nb-card overflow-hidden bg-[#FFFDF4] lg:col-span-5">
              <div className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] bg-[#7BFFB1] px-4 py-2 font-mono text-xs font-extrabold uppercase">
                <span className="flex items-center gap-2">
                  <TrustNetLogo size={18} /> MISSION REPORT &amp; XP
                </span>
                {task.finalResult && (
                  <span className="border-2 border-[#0A0A0A] bg-[#FFFDF4] px-2 py-0.5 text-[10px]">
                    CERTIFIED
                  </span>
                )}
              </div>

              <div className="p-5">
                {task.finalResult ? (() => {
                  const fr = task.finalResult as Record<string, unknown>;
                  const isComparison = fr.resultType === 'comparison';
                  return (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="border-2 border-[#0A0A0A] bg-[#7BFFB1] p-2.5">
                        <div className="font-mono text-[10px] font-bold">
                          {isComparison ? 'WINNER SCORE' : 'ALLOCATED'}
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-extrabold">
                          {isComparison
                            ? `${Number(fr.winnerScore || fr.totalAllocated || 0)}/100`
                            : `$${Number(fr.totalAllocated || 0).toLocaleString()}`}
                        </div>
                      </div>
                      <div className="border-2 border-[#0A0A0A] bg-[#FAF8E6] p-2.5">
                        <div className="font-mono text-[10px] font-bold">
                          {isComparison ? 'SCALE MAX' : 'BUDGET CAP'}
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-extrabold">
                          {isComparison
                            ? `${Number(fr.maxBudget || 100)} PTS`
                            : `$${Number(fr.maxBudget || 0).toLocaleString()}`}
                        </div>
                      </div>
                      <div className="border-2 border-[#0A0A0A] bg-[#00E5F0] p-2.5">
                        <div className="font-mono text-[10px] font-bold">
                          {isComparison ? 'RUNNER-UP' : 'RESERVE'}
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-extrabold">
                          {isComparison
                            ? `${Number(fr.runnerUpScore || 0)}/100`
                            : `$${Number(fr.contingencyReserve || 0).toLocaleString()}`}
                        </div>
                      </div>
                    </div>

                    {isComparison && (
                      <div className="border-2 border-[#0A0A0A] bg-[#D4BBFF] p-2.5 font-mono text-[11px] font-bold">
                        WINNER: {String(fr.winningProposalName || '')} | CRITERION: {String(fr.criterionLabel || '')}
                      </div>
                    )}

                    {Array.isArray(task.finalResult.teamUsed) && (
                      <div>
                        <div className="mb-1.5 font-mono text-[11px] font-extrabold uppercase">
                          VERIFIED SQUAD XP REWARDS
                        </div>
                        <div className="space-y-1.5">
                          {(
                            task.finalResult.teamUsed as Array<{
                              stage: string;
                              agentId: string;
                              agentName: string;
                              agentClass?: string;
                              xpEarned?: number;
                            }>
                          ).map((member, i) => (
                            <div
                              key={i}
                              className="flex items-center justify-between border-2 border-[#0A0A0A] bg-[#F5FF00] px-3 py-1.5 font-mono font-bold"
                            >
                              <button
                                onClick={() => onOpenPassport(member.agentId)}
                                className="hover:underline"
                              >
                                {member.agentName} ({member.agentClass || member.stage})
                              </button>
                              <span>+{member.xpEarned || Math.round(task.xpReward / 3)} XP</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="mb-1.5 font-mono text-[11px] font-extrabold uppercase">
                        {isComparison ? 'CRITERION BREAKDOWN' : 'APPROVED LINE ITEMS'}
                      </div>
                      <div className="divide-y-2 divide-[#0A0A0A] border-2 border-[#0A0A0A] bg-[#FAF8E6]">
                        {((fr.lineItems as Array<{
                          category: string;
                          name: string;
                          cost: number;
                        }>) || []).map((item, i) => (
                          <div key={i} className="flex items-center justify-between gap-2 px-3 py-2">
                            <div>
                              <div className="font-bold">{item.name}</div>
                              <div className="font-mono text-[10px] uppercase">
                                {item.category}
                              </div>
                            </div>
                            <span className="font-mono font-extrabold">
                              {isComparison ? `${item.cost} pts` : `$${item.cost.toLocaleString()}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 font-mono text-[11px] font-extrabold uppercase">
                        VALIDATION CHECKS
                      </div>
                      <div className="space-y-1.5">
                        {((fr.constraintsChecked as Array<{
                          rule: string;
                          passed: boolean;
                          detail: string;
                        }>) || []).map((chk, i) => (
                          <div
                            key={i}
                            className="flex items-start gap-2 border-2 border-[#0A0A0A] bg-[#7BFFB1]/60 px-2.5 py-1.5"
                          >
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <div>
                              <div className="font-bold">{chk.rule}</div>
                              <div className="font-mono text-[10px]">{chk.detail}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  );
                })() : (
                  <div className="flex h-48 flex-col items-center justify-center border-2 border-dashed border-[#0A0A0A] bg-[#FAF8E6] p-6 text-center font-mono text-xs font-bold">
                    {task.status === 'stopped' || task.status === 'failed' ? (
                      <>
                        <AlertTriangle className="mb-2 h-6 w-6" />
                        <div>MISSION {task.status.toUpperCase()}</div>
                        <p className="mt-1 font-sans">{task.errorSummary}</p>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="mb-2 h-6 w-6" />
                        <div>EXECUTING SQUAD PIPELINE...</div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
