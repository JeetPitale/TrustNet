import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Square,
  Unlock,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  AgentClass,
  AgentDNA,
  AgentPermissionScope,
  ApprovalRequest,
  AuditEntry,
  SupervisorSessionInfo,
  TaskRecord,
  TimelineItem,
} from '../types/trustnet';
import { AgentAvatar } from './AgentAvatar';
import { TrustNetLogo } from './TrustNetLogo';

interface Props {
  agents: AgentDNA[];
  tasks: TaskRecord[];
  timeline: TimelineItem[];
  approvals: ApprovalRequest[];
  auditLogs: AuditEntry[];
  auditVerification: {
    valid: boolean;
    totalEntries: number;
    headHash: string;
    brokenAtSeq?: number;
    reason?: string;
  } | null;
  sessionInfo: SupervisorSessionInfo;
  onSessionChange: (info: SupervisorSessionInfo) => void;
  onRefreshAll: () => Promise<void>;
  onOpenPassport: (agentId: string) => void;
  onReplayMission: (taskId: string) => void;
}

const ALL_SCOPES: AgentPermissionScope[] = [
  'task:read',
  'research:execute',
  'budget:propose',
  'validation:certify',
  'approval:request',
  'security:probe',
];

export const ControlCenter: React.FC<Props> = ({
  agents,
  tasks,
  timeline,
  approvals,
  auditLogs,
  auditVerification,
  sessionInfo,
  onSessionChange,
  onRefreshAll,
  onOpenPassport,
  onReplayMission,
}) => {
  const [passkey, setPasskey] = useState(sessionInfo.demoPasskeyHint || '');
  const [supervisorName, setSupervisorName] = useState('Commander Elena Vance');

  useEffect(() => {
    if (!passkey && sessionInfo.demoPasskeyHint) {
      setPasskey(sessionInfo.demoPasskeyHint);
    }
  }, [sessionInfo.demoPasskeyHint, passkey]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showRegister, setShowRegister] = useState(false);

  const [newName, setNewName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newOwner, setNewOwner] = useState('Agentverse Vanguard');
  const [newClass, setNewClass] = useState<AgentClass>('Scout');
  const [newSpec, setNewSpec] = useState('');
  const [newBio, setNewBio] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('login');
    setFeedback(null);
    try {
      const res = await api.login(passkey, supervisorName);
      onSessionChange({
        authenticated: res.authenticated,
        session: res.session,
        demoPasskeyHint: sessionInfo.demoPasskeyHint,
      });
      setFeedback({ type: 'ok', text: `Authenticated as ${res.session?.supervisorName}` });
      await onRefreshAll();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleLogout = async () => {
    setBusyId('logout');
    await api.logout();
    onSessionChange({
      authenticated: false,
      session: null,
      demoPasskeyHint: sessionInfo.demoPasskeyHint,
    });
    setFeedback({ type: 'ok', text: 'Commander session closed.' });
    setBusyId(null);
  };

  const toggleScope = async (agent: AgentDNA, scope: AgentPermissionScope) => {
    setBusyId(`perm-${agent.id}`);
    setFeedback(null);
    try {
      const next = agent.permissions.includes(scope)
        ? agent.permissions.filter((p) => p !== scope)
        : [...agent.permissions, scope];
      await api.updatePermissions(agent.id, next);
      await onRefreshAll();
      setFeedback({ type: 'ok', text: `Updated permissions for ${agent.name}` });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const toggleQuarantine = async (agent: AgentDNA) => {
    setBusyId(`quar-${agent.id}`);
    setFeedback(null);
    try {
      if (agent.isQuarantined) {
        await api.releaseAgent(agent.id, 'Cleared by Network Commander');
        setFeedback({ type: 'ok', text: `Released ${agent.name} from quarantine` });
      } else {
        await api.quarantineAgent(agent.id, 'Quarantined via Network Commander Console');
        setFeedback({ type: 'ok', text: `Quarantined ${agent.name} and revoked active mission access` });
      }
      await onRefreshAll();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleTaskControl = async (taskId: string, action: 'pause' | 'resume' | 'stop') => {
    setBusyId(`task-${taskId}`);
    setFeedback(null);
    try {
      if (action === 'pause') await api.pauseTask(taskId);
      if (action === 'resume') await api.resumeTask(taskId);
      if (action === 'stop') await api.stopTask(taskId);
      await onRefreshAll();
      setFeedback({ type: 'ok', text: `Executed ${action} on mission ${taskId}` });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleApproval = async (approvalId: string, decision: 'approved' | 'rejected') => {
    setBusyId(`apr-${approvalId}`);
    setFeedback(null);
    try {
      await api.decideApproval(approvalId, decision, 'Verified in Commander Console');
      await onRefreshAll();
      setFeedback({ type: 'ok', text: `Approval ${decision}` });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyChain = async () => {
    setBusyId('verify-chain');
    try {
      const res = await api.verifyAudit();
      await onRefreshAll();
      setFeedback({
        type: res.verification.valid ? 'ok' : 'err',
        text: res.verification.valid
          ? `Audit chain verified (${res.verification.totalEntries} tamper-evident entries intact)`
          : `Audit chain integrity failure at #${res.verification.brokenAtSeq}`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleRegisterAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('register-agent');
    setFeedback(null);
    try {
      const roleCategory: 'research' | 'budgeting' | 'verification' =
        newClass === 'Guardian'
          ? 'verification'
          : newClass === 'Analyst' || newClass === 'Engineer'
            ? 'budgeting'
            : 'research';

      const defaultPerms: AgentPermissionScope[] =
        roleCategory === 'research'
          ? ['task:read', 'research:execute']
          : roleCategory === 'budgeting'
            ? ['task:read', 'budget:propose']
            : ['task:read', 'validation:certify'];
      const defaultCaps =
        roleCategory === 'research'
          ? ['research', 'sourcing']
          : roleCategory === 'budgeting'
            ? ['budgeting', 'analysis']
            : ['verification', 'validation'];

      await api.registerAgent({
        name: newName,
        handle: newHandle,
        owner: newOwner,
        agentClass: newClass,
        roleCategory,
        specialization: newSpec || `${newClass} specialist`,
        bio: newBio || `Autonomous ${newClass} registered by Network Commander.`,
        capabilities: defaultCaps,
        permissions: defaultPerms,
      });
      setNewName('');
      setNewHandle('');
      setNewSpec('');
      setNewBio('');
      setShowRegister(false);
      await onRefreshAll();
      setFeedback({ type: 'ok', text: `Enrolled ${newName} (${newClass}) with Ed25519 keys` });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const pendingApprovals = approvals.filter((a) => a.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Commander Authentication Bar */}
      <div className="nb-card bg-[#FFFDF4] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <TrustNetLogo size={28} />
              <span
                className={`border-2 border-[#0A0A0A] p-1.5 ${
                  sessionInfo.authenticated ? 'bg-[#7BFFB1]' : 'bg-[#F5FF00]'
                }`}
              >
                {sessionInfo.authenticated ? (
                  <Unlock className="h-4 w-4" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
              </span>
              <h2 className="font-display text-2xl font-bold uppercase">
                Network Commander Console
              </h2>
            </div>
            <p className="mt-1 text-sm font-medium">
              Server-enforced governance via HMAC-SHA256 sessions. Rank or XP never bypasses access controls.
            </p>
          </div>

          {sessionInfo.authenticated && sessionInfo.session ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="border-2 border-[#0A0A0A] bg-[#7BFFB1] px-3.5 py-2 font-mono text-xs font-bold">
                <div>{sessionInfo.session.supervisorName}</div>
                <div className="text-[10px]">CLEARANCE: COMMANDER</div>
              </div>
              <button
                onClick={handleLogout}
                disabled={busyId === 'logout'}
                className="nb-btn-sm inline-flex items-center gap-1.5 bg-[#FF77BD] px-3.5 py-2 font-mono text-xs font-extrabold uppercase"
              >
                <LogOut className="h-3.5 w-3.5" /> SIGN OUT
              </button>
            </div>
          ) : (
            <form onSubmit={handleLogin} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={supervisorName}
                onChange={(e) => setSupervisorName(e.target.value)}
                placeholder="Commander name"
                aria-label="Commander name"
                className="nb-input px-3 py-2 font-mono text-xs font-bold"
              />
              <input
                type="password"
                value={passkey}
                onChange={(e) => setPasskey(e.target.value)}
                placeholder="Passkey"
                aria-label="Commander passkey"
                className="nb-input px-3 py-2 font-mono text-xs font-bold"
              />
              <button
                type="submit"
                disabled={busyId === 'login'}
                className="nb-btn bg-[#F5FF00] px-4 py-2 font-mono text-xs font-extrabold uppercase"
              >
                AUTHENTICATE
              </button>
            </form>
          )}
        </div>

        {feedback && (
          <div
            className={`mt-4 border-2 border-[#0A0A0A] px-4 py-2.5 font-mono text-xs font-bold ${
              feedback.type === 'ok' ? 'bg-[#7BFFB1]' : 'bg-[#FF77BD]'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Approvals & Mission Oversight */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="nb-card overflow-hidden bg-[#FFFDF4]">
          <div className="border-b-[3px] border-[#0A0A0A] bg-[#F5FF00] px-4 py-2 font-mono text-xs font-extrabold uppercase">
            PENDING COMMANDER APPROVALS ({pendingApprovals.length})
          </div>
          <div className="space-y-3 p-4">
            {pendingApprovals.length === 0 ? (
              <div className="border-2 border-dashed border-[#0A0A0A] bg-[#FAF8E6] p-6 text-center font-mono text-xs font-bold">
                NO COMMITMENTS AWAITING APPROVAL.
              </div>
            ) : (
              pendingApprovals.map((apr) => (
                <div
                  key={apr.id}
                  className="border-2 border-[#0A0A0A] bg-[#FAF8E6] p-3.5 text-xs"
                >
                  <div className="font-mono font-extrabold uppercase">{apr.actionType}</div>
                  <p className="mt-1 font-medium">{apr.summary}</p>
                  <div className="mt-3 flex gap-2">
                    <button
                      disabled={busyId === `apr-${apr.id}`}
                      onClick={() => handleApproval(apr.id, 'approved')}
                      className="nb-btn-sm bg-[#7BFFB1] px-3 py-1.5 font-mono font-extrabold uppercase"
                    >
                      APPROVE
                    </button>
                    <button
                      disabled={busyId === `apr-${apr.id}`}
                      onClick={() => handleApproval(apr.id, 'rejected')}
                      className="nb-btn-sm bg-[#FF77BD] px-3 py-1.5 font-mono font-extrabold uppercase"
                    >
                      REJECT
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="nb-card overflow-hidden bg-[#FFFDF4]">
          <div className="border-b-[3px] border-[#0A0A0A] bg-[#00E5F0] px-4 py-2 font-mono text-xs font-extrabold uppercase">
            MISSION OVERSIGHT, STOP &amp; REPLAY
          </div>
          <div className="max-h-64 space-y-2.5 overflow-y-auto p-4">
            {tasks.slice(0, 8).map((task) => {
              const active = ['forming_team', 'running', 'paused', 'awaiting_approval'].includes(
                task.status,
              );
              return (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#0A0A0A] bg-[#FAF8E6] p-3 text-xs"
                >
                  <div>
                    <div className="font-display font-bold uppercase">{task.title}</div>
                    <div className="font-mono text-[10px] font-bold">
                      {task.id} • {task.status.toUpperCase()} ({task.progressPct}%)
                    </div>
                  </div>
                  {active ? (
                    <div className="flex gap-1.5">
                      {task.status === 'paused' ? (
                        <button
                          disabled={busyId === `task-${task.id}`}
                          onClick={() => handleTaskControl(task.id, 'resume')}
                          className="nb-btn-sm inline-flex items-center gap-1 bg-[#7BFFB1] px-2.5 py-1 font-mono font-bold"
                        >
                          <Play className="h-3 w-3" /> RESUME
                        </button>
                      ) : (
                        <button
                          disabled={busyId === `task-${task.id}`}
                          onClick={() => handleTaskControl(task.id, 'pause')}
                          className="nb-btn-sm inline-flex items-center gap-1 bg-[#F5FF00] px-2.5 py-1 font-mono font-bold"
                        >
                          <Pause className="h-3 w-3" /> PAUSE
                        </button>
                      )}
                      <button
                        disabled={busyId === `task-${task.id}`}
                        onClick={() => handleTaskControl(task.id, 'stop')}
                        className="nb-btn-sm inline-flex items-center gap-1 bg-[#FF77BD] px-2.5 py-1 font-mono font-bold"
                      >
                        <Square className="h-3 w-3" /> STOP
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => onReplayMission(task.id)}
                      className="nb-btn-sm inline-flex items-center gap-1 bg-[#D4BBFF] px-2.5 py-1 font-mono font-extrabold"
                    >
                      <Play className="h-3 w-3" /> REPLAY
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Permission & Quarantine Matrix */}
      <div className="nb-card bg-[#FFFDF4] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0A0A0A] pb-3">
          <div>
            <h3 className="font-display text-base font-bold uppercase">
              AGENT PERMISSION MATRIX &amp; QUARANTINE
            </h3>
            <p className="font-mono text-xs font-semibold">
              LEGEND RANK NEVER BYPASSES SCOPED BACKEND PERMISSIONS OR QUARANTINE LOCKS.
            </p>
          </div>
          <button
            onClick={() => setShowRegister((v) => !v)}
            className="nb-btn-sm inline-flex items-center gap-1.5 bg-[#00E5F0] px-3 py-1.5 font-mono text-xs font-extrabold uppercase"
          >
            <Plus className="h-3.5 w-3.5" /> ENROLL CITIZEN
          </button>
        </div>

        {showRegister && (
          <form
            onSubmit={handleRegisterAgent}
            className="mb-4 grid gap-3 border-2 border-[#0A0A0A] bg-[#FAF8E6] p-4 text-xs md:grid-cols-3"
          >
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Agent Name (e.g. Orion-Watch)"
              className="nb-input px-3 py-2 font-bold"
            />
            <input
              required
              value={newHandle}
              onChange={(e) => setNewHandle(e.target.value)}
              placeholder="Handle (e.g. orion-watch)"
              className="nb-input px-3 py-2 font-mono font-bold"
            />
            <select
              value={newClass}
              onChange={(e) => setNewClass(e.target.value as AgentClass)}
              className="nb-input px-3 py-2 font-mono font-bold"
            >
              <option value="Scout">CLASS: SCOUT</option>
              <option value="Architect">CLASS: ARCHITECT</option>
              <option value="Engineer">CLASS: ENGINEER</option>
              <option value="Analyst">CLASS: ANALYST</option>
              <option value="Guardian">CLASS: GUARDIAN</option>
            </select>
            <input
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              placeholder="Owner"
              className="nb-input px-3 py-2 font-bold"
            />
            <input
              value={newSpec}
              onChange={(e) => setNewSpec(e.target.value)}
              placeholder="Specialization"
              className="nb-input px-3 py-2 font-bold"
            />
            <div className="flex gap-2">
              <input
                value={newBio}
                onChange={(e) => setNewBio(e.target.value)}
                placeholder="Short bio"
                className="nb-input flex-1 px-3 py-2 font-bold"
              />
              <button
                type="submit"
                disabled={busyId === 'register-agent'}
                className="nb-btn-sm bg-[#F5FF00] px-4 py-2 font-mono font-extrabold uppercase"
              >
                MINT DID
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b-[3px] border-[#0A0A0A] bg-[#FAF8E6] font-mono text-[11px] font-extrabold uppercase">
              <tr>
                <th className="p-2.5">Citizen</th>
                <th className="p-2.5">Trust / XP</th>
                <th className="p-2.5">Scoped Permissions</th>
                <th className="p-2.5 text-right">Quarantine</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-[#0A0A0A]">
              {agents.map((agent) => (
                <tr key={agent.id} className="hover:bg-[#FAF8E6]">
                  <td className="p-2.5">
                    <button
                      onClick={() => onOpenPassport(agent.id)}
                      className="flex items-center gap-2.5 text-left hover:underline"
                    >
                      <AgentAvatar agent={agent} size={32} />
                      <div>
                        <div className="font-display font-bold uppercase">{agent.name}</div>
                        <div className="font-mono text-[10px] font-bold">
                          {agent.agentClass} • {agent.rank}
                        </div>
                      </div>
                    </button>
                  </td>
                  <td className="p-2.5 font-mono font-extrabold">
                    <div>{agent.reputation.toFixed(1)} TR</div>
                    <div className="text-[10px]">{agent.xp} XP</div>
                  </td>
                  <td className="p-2.5">
                    <div className="flex flex-wrap gap-1">
                      {ALL_SCOPES.map((scope) => {
                        const granted = agent.permissions.includes(scope);
                        return (
                          <button
                            key={scope}
                            disabled={busyId === `perm-${agent.id}`}
                            onClick={() => toggleScope(agent, scope)}
                            className={`border-2 border-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold ${
                              granted
                                ? 'bg-[#D4BBFF] text-[#0A0A0A]'
                                : 'bg-[#FFFDF4] text-[#0A0A0A]/40 hover:text-[#0A0A0A]'
                            }`}
                          >
                            {scope}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className="p-2.5 text-right">
                    <button
                      disabled={busyId === `quar-${agent.id}`}
                      onClick={() => toggleQuarantine(agent)}
                      className={`nb-btn-sm inline-flex items-center gap-1 px-3 py-1.5 font-mono font-extrabold uppercase ${
                        agent.isQuarantined ? 'bg-[#7BFFB1]' : 'bg-[#FF77BD]'
                      }`}
                    >
                      {agent.isQuarantined ? (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5" /> RELEASE
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-3.5 w-3.5" /> QUARANTINE
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reputation Explanations */}
      <div className="nb-card bg-[#FFFDF4] p-5">
        <h3 className="mb-3 border-b-2 border-[#0A0A0A] pb-2 font-display text-base font-bold uppercase">
          REPUTATION &amp; TRUST SCORE EXPLANATIONS
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          {timeline
            .filter((t) => t.category === 'reputation')
            .slice(0, 6)
            .map((rep) => (
              <div
                key={rep.id}
                className="flex items-start justify-between gap-3 border-2 border-[#0A0A0A] bg-[#FAF8E6] p-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => rep.agentId && onOpenPassport(rep.agentId)}
                      className="font-display font-bold uppercase hover:underline"
                    >
                      {rep.agentName || rep.agentId}
                    </button>
                    <span className="font-mono text-[10px] font-bold">• {rep.title}</span>
                  </div>
                  <p className="mt-1 font-medium">{rep.description}</p>
                </div>
                {rep.delta !== null && (
                  <span
                    className={`shrink-0 border-2 border-[#0A0A0A] px-2 py-0.5 font-mono font-extrabold ${
                      rep.delta >= 0 ? 'bg-[#7BFFB1]' : 'bg-[#FF77BD]'
                    }`}
                  >
                    {rep.delta >= 0 ? '+' : ''}
                    {rep.delta}
                  </span>
                )}
              </div>
            ))}
        </div>
      </div>

      {/* Tamper-Evident Audit Chain */}
      <div className="nb-card overflow-hidden bg-[#FFFDF4]">
        <div className="flex flex-col gap-3 border-b-[3px] border-[#0A0A0A] bg-[#7BFFB1] px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-bold uppercase">
              <KeyRound className="h-4 w-4" />
              TAMPER-EVIDENT AUDIT LEDGER
            </h3>
            {auditVerification && (
              <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] font-extrabold">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  {auditVerification.valid ? 'SHA-256 CHAIN INTACT' : 'CHAIN BROKEN'} •{' '}
                  {auditVerification.totalEntries} ENTRIES • HEAD{' '}
                  {auditVerification.headHash.slice(0, 14)}…
                </span>
              </div>
            )}
          </div>

          <button
            disabled={busyId === 'verify-chain'}
            onClick={handleVerifyChain}
            className="nb-btn-sm bg-[#0A0A0A] px-3.5 py-2 font-mono text-xs font-extrabold uppercase text-[#F5FF00]"
          >
            VERIFY SHA-256 CHAIN
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto bg-[#0A0A0A] text-[#FAF8E6]">
          <table className="w-full text-left font-mono text-[11px]">
            <thead className="sticky top-0 border-b-2 border-[#FAF8E6]/30 bg-[#14161D] text-[#00E5F0]">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">EVENT</th>
                <th className="px-3 py-2">ACTOR</th>
                <th className="px-3 py-2">SUMMARY</th>
                <th className="px-3 py-2">ENTRY HASH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF8E6]/15">
              {auditLogs.slice(0, 40).map((entry) => (
                <tr key={entry.id} className="hover:bg-[#1B1E28]">
                  <td className="px-3 py-2 text-[#FAF8E6]/60">{entry.seq}</td>
                  <td className="px-3 py-2 font-bold text-[#F5FF00]">{entry.eventType}</td>
                  <td className="px-3 py-2 text-[#00E5F0]">{entry.actorId}</td>
                  <td className="px-3 py-2 font-sans text-[#FAF8E6]">{entry.summary}</td>
                  <td className="px-3 py-2 text-[#7BFFB1]">{entry.entryHash.slice(0, 14)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
