import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Box,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Circle,
  Compass,
  Eye,
  FileText,
  FlaskConical,
  HelpCircle,
  Laptop,
  Lock,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  Star,
  Target,
  Unlock,
  Users,
  Vault,
  X,
} from 'lucide-react';
import { TrustNetLogo } from './components/TrustNetLogo';
import { api } from './api/client';
import type {
  AgentDNA,
  ApprovalRequest,
  AuditEntry,
  CollaborationEdge,
  SecurityEvent,
  StationId,
  SupervisorSessionInfo,
  TaskDetailResponse,
  TaskRecord,
  TimelineItem,
} from './types/trustnet';
import { VoxelCampusScene } from './components/VoxelCampusScene';
import { AgentAvatar } from './components/AgentAvatar';
import { GuildHall } from './components/GuildHall';
import { MissionBoard } from './components/MissionBoard';
import { CommandCenter } from './components/CommandCenter';
import { IdentityVault } from './components/IdentityVault';
import { CyberArena } from './components/CyberArena';
import { ControlCenter } from './components/ControlCenter';
import { TrustPassportModal } from './components/TrustPassportModal';
import { AGENTVERSE_TOUR_STEPS, GuidedTour, type TourStep } from './components/GuidedTour';

type NavTab = 'world' | 'missions' | 'agents' | 'vault' | 'arena' | 'commander';

const TOUR_STORAGE_KEY = 'trustnet_agentverse_tour_done_v1';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('world');
  const [missionSubView, setMissionSubView] = useState<'room' | 'board'>('board');
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [squadPanelOpen, setSquadPanelOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const hasAutoCheckedTourRef = useRef(false);

  const [agents, setAgents] = useState<AgentDNA[]>([]);
  const [edges, setEdges] = useState<CollaborationEdge[]>([]);
  const [executionMode, setExecutionMode] = useState('deterministic-local-adapter');
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [activeTaskDetail, setActiveTaskDetail] = useState<TaskDetailResponse | null>(null);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditVerification, setAuditVerification] = useState<{
    valid: boolean;
    totalEntries: number;
    headHash: string;
    brokenAtSeq?: number;
    reason?: string;
  } | null>(null);
  const [sessionInfo, setSessionInfo] = useState<SupervisorSessionInfo>({
    authenticated: false,
    session: null,
  });

  // Ask Paradox composer state
  const [askPrompt, setAskPrompt] = useState('');
  const [askInjectFault, setAskInjectFault] = useState(false);
  const [asking, setAsking] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [paradoxReply, setParadoxReply] = useState<{
    intent: 'greeting' | 'unsupported';
    prompt: string;
    title: string;
    reply: string;
    supportedExamples: string[];
    executionMode: string;
  } | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);
  const askSeqRef = useRef(0);

  // Modals & 3D interaction state
  const [passportAgentId, setPassportAgentId] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState<StationId | null>(null);
  const [teleportFlashStation, setTeleportFlashStation] = useState<StationId | null>(null);
  const [autoReplaySignal, setAutoReplaySignal] = useState(0);
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [briefingExpanded, setBriefingExpanded] = useState(false);
  const [quickPasskey, setQuickPasskey] = useState('trustnet-admin-2026');

  const refreshTaskDetail = useCallback(async (taskId: string | null) => {
    if (!taskId) return;
    try {
      const detail = await api.getTask(taskId);
      setActiveTaskDetail(detail);
    } catch {
      // ignore missing
    }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [netRes, tasksRes, timeRes, secRes, appRes, audRes, sessRes] = await Promise.all([
        api.getNetwork(),
        api.getTasks(),
        api.getTimeline(),
        api.getSecurityEvents(),
        api.getApprovals(),
        api.getAudit(),
        api.getSession(),
      ]);

      setAgents(netRes.agents);
      setEdges(netRes.edges);
      setExecutionMode(netRes.executionMode);
      setTasks(tasksRes.tasks);
      setTimeline(timeRes.events);
      setSecurityEvents(secRes.events);
      setApprovals(appRes.approvals);
      setAuditLogs(audRes.logs);
      setAuditVerification(audRes.verification);
      setSessionInfo(sessRes);
      if (sessRes.demoPasskeyHint) {
        setQuickPasskey(sessRes.demoPasskeyHint);
      }

      setSelectedTaskId((current) => {
        const nextId = current || tasksRes.tasks[0]?.id || null;
        if (nextId) void refreshTaskDetail(nextId);
        return nextId;
      });
      setBackendOffline(false);
      setErrorMsg(null);
    } catch (err) {
      setBackendOffline(true);
      setErrorMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [refreshTaskDetail]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (selectedTaskId) {
      void refreshTaskDetail(selectedTaskId);
    }
  }, [selectedTaskId, refreshTaskDetail]);

  // Real-time SSE stream driving 3D portals, character states, and squad progress
  useEffect(() => {
    const source = new EventSource('/api/events');

    const onTeleport = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as {
          data: { fromStation?: StationId; toStation?: StationId };
        };
        if (parsed.data.fromStation) {
          setTeleportFlashStation(parsed.data.fromStation);
        }
      } catch {
        // ignore
      }
      void refreshAll();
    };

    const onStateEvent = () => {
      void refreshAll();
    };

    source.addEventListener('connected', onStateEvent);
    source.addEventListener('agent:teleport', onTeleport);
    source.addEventListener('paradox:state', onStateEvent);
    source.addEventListener('agent:updated', onStateEvent);
    source.addEventListener('agent:quarantined', onStateEvent);
    source.addEventListener('agent:released', onStateEvent);
    source.addEventListener('agent:replaced', onStateEvent);
    source.addEventListener('task:created', onStateEvent);
    source.addEventListener('task:updated', onStateEvent);
    source.addEventListener('task:completed', onStateEvent);
    source.addEventListener('task:stopped', onStateEvent);
    source.addEventListener('message:created', onStateEvent);
    source.addEventListener('security:event', onStateEvent);
    source.addEventListener('reputation:changed', onStateEvent);
    source.addEventListener('approval:requested', onStateEvent);
    source.addEventListener('approval:decided', onStateEvent);

    const pollTimer = setInterval(() => {
      void refreshAll();
    }, 12000);

    return () => {
      source.close();
      clearInterval(pollTimer);
    };
  }, [refreshAll]);

  const totalNetworkXp = useMemo(
    () => agents.reduce((sum, a) => sum + (a.xp || 0), 0),
    [agents],
  );

  const paradoxAgent = useMemo(
    () => agents.find((a) => a.id === 'agent-paradox') || null,
    [agents],
  );

  const activeTask =
    !pendingPrompt && !paradoxReply ? activeTaskDetail?.task || tasks[0] || null : null;
  const activeSubtasks =
    !pendingPrompt && !paradoxReply ? activeTaskDetail?.subtasks || [] : [];
  const isMissionRunning = Boolean(
    activeTask && ['forming_team', 'running', 'paused', 'awaiting_approval'].includes(activeTask.status),
  );

  // Adaptive polling keeps state synced across both local SSE and stateless serverless deployments.
  useEffect(() => {
    const intervalMs = isMissionRunning || asking || backendOffline ? 750 : 12000;
    const timer = setInterval(() => {
      void refreshAll();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isMissionRunning, asking, backendOffline, refreshAll]);

  // Build Mission Squad list: Paradox (Coordinator) + 3 specialist agents
  const missionSquad = useMemo(() => {
    const list: Array<{ agent: AgentDNA; roleLabel: string; stageStatus: string }> = [];
    if (paradoxAgent) {
      list.push({
        agent: paradoxAgent,
        roleLabel: 'Mission Lead (Coordinator)',
        stageStatus:
          paradoxAgent.workflowState === 'idle'
            ? 'ONLINE & READY'
            : paradoxAgent.workflowState.toUpperCase(),
      });
    }
    for (const sub of activeSubtasks) {
      const ag = agents.find((a) => a.id === sub.assignedAgentId);
      if (ag) {
        list.push({
          agent: ag,
          roleLabel: sub.missionRole,
          stageStatus: ag.isQuarantined
            ? 'QUARANTINED'
            : sub.status === 'completed'
              ? 'VERIFIED'
              : ag.currentStation === 'paradox-hq'
                ? ag.workflowState.toUpperCase()
                : 'SUMMONED',
        });
      }
    }
    return list;
  }, [paradoxAgent, activeSubtasks, agents]);

  const handleAskParadox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tourOpen) return;
    const trimmed = askPrompt.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a prompt or mission for Paradox.');
      return;
    }
    const reqId = ++askSeqRef.current;
    setAsking(true);
    setErrorMsg(null);
    setParadoxReply(null);
    setBriefingExpanded(false);
    setPendingPrompt(trimmed);
    setActiveTab('world');
    try {
      const res = await api.askParadox({
        prompt: trimmed,
        injectFaultScenario: askInjectFault,
        stepDelayMs: 700,
      });
      if (reqId !== askSeqRef.current) return;
      if (res.kind === 'response') {
        setParadoxReply({
          intent: res.intent,
          prompt: res.prompt,
          title: res.title,
          reply: res.reply,
          supportedExamples: res.supportedExamples,
          executionMode: res.executionMode,
        });
        setAskPrompt('');
        return;
      }
      setSelectedTaskId(res.task.id);
      setActiveTaskDetail(res);
      setBriefingExpanded(true);
      setAskPrompt('');
      void refreshAll();
    } catch (err) {
      if (reqId === askSeqRef.current) {
        setErrorMsg((err as Error).message);
      }
    } finally {
      if (reqId === askSeqRef.current) {
        setAsking(false);
        setPendingPrompt(null);
      }
    }
  };

  const handleStopActiveMission = async () => {
    if (!activeTask) return;
    if (!sessionInfo.authenticated) {
      setShowAuthPrompt(true);
      return;
    }
    try {
      await api.stopTask(activeTask.id, 'Stopped from Ask Paradox control bar');
      void refreshAll();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handlePauseResumeActiveMission = async () => {
    if (!activeTask) return;
    if (!sessionInfo.authenticated) {
      setShowAuthPrompt(true);
      return;
    }
    try {
      if (activeTask.status === 'paused') {
        await api.resumeTask(activeTask.id);
      } else {
        await api.pauseTask(activeTask.id);
      }
      void refreshAll();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleQuickLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.login(quickPasskey, 'Commander Elena Vance');
      setSessionInfo({
        authenticated: res.authenticated,
        session: res.session,
        demoPasskeyHint: sessionInfo.demoPasskeyHint,
      });
      setShowAuthPrompt(false);
      void refreshAll();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const pendingAlerts =
    approvals.filter((a) => a.status === 'pending').length +
    agents.filter((a) => a.isQuarantined).length;

  const phaseOrder = ['analyzing', 'summoning', 'collaborating', 'verifying', 'completed'];
  const currentPhaseIdx = activeTask
    ? Math.max(0, phaseOrder.indexOf(activeTask.missionPhase))
    : 0;
  const discoverDone = Boolean(activeTask && (activeTask.status === 'completed' || currentPhaseIdx >= 1));
  const summonDone = Boolean(activeTask && (activeTask.status === 'completed' || currentPhaseIdx >= 2));
  const collabDone = Boolean(
    activeTask &&
      (activeTask.status === 'completed' ||
        activeSubtasks.filter((s) => s.stage !== 'verification' && s.validationStatus === 'passed')
          .length === 2),
  );
  const verifyDone = Boolean(activeTask && activeTask.status === 'completed');

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'world', label: 'WORLD', icon: Box },
    { id: 'missions', label: 'MISSIONS', icon: Target },
    { id: 'agents', label: 'AGENTS', icon: Users },
    { id: 'vault', label: 'ASSETS', icon: Vault },
    { id: 'arena', label: 'LOGS', icon: FileText },
  ];

  const stationedAtSelected = useMemo(() => {
    if (!selectedStation) return [];
    return agents.filter(
      (a) => (a.isQuarantined ? 'security-lab' : a.currentStation) === selectedStation,
    );
  }, [selectedStation, agents]);

  useEffect(() => {
    if (loading || agents.length === 0 || hasAutoCheckedTourRef.current) return;
    hasAutoCheckedTourRef.current = true;
    try {
      const done = localStorage.getItem(TOUR_STORAGE_KEY);
      if (done !== 'true') {
        const timer = window.setTimeout(() => {
          setActiveTab('world');
          setSquadPanelOpen(true);
          setTourStepIndex(0);
          setTourOpen(true);
        }, 320);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // ignore storage availability
    }
  }, [loading, agents.length]);

  const handleStartTour = useCallback(() => {
    setActiveTab('world');
    setSquadPanelOpen(true);
    setSelectedStation(null);
    setTourStepIndex(0);
    setTourOpen(true);
  }, []);

  const handleCloseTour = useCallback(() => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, 'true');
    } catch {
      // ignore storage availability
    }
    setTourOpen(false);
  }, []);

  const handlePrepareTourStep = useCallback((step: TourStep) => {
    if (step.targetId === 'security-lab' || step.targetId === 'final-result-logs') {
      setActiveTab('arena');
    } else {
      setActiveTab('world');
      setSquadPanelOpen(true);
    }
  }, []);

  const showSampleMissionControls =
    tourOpen && AGENTVERSE_TOUR_STEPS[tourStepIndex]?.targetId === 'mission-controls';

  return (
    <div className={`flex min-h-screen flex-col overflow-x-clip ${reducedMotion ? 'reduced-motion' : ''}`}>
      {/* TOP BRANDING, MISSION STATUS, XP & NAV */}
      <header className="sticky top-0 z-30 border-b-[3px] border-[#0A0A0A] bg-[#FAF8E6]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-4">
          {/* Official TrustNet Logo + Reference Wordmark */}
          <button
            onClick={() => setActiveTab('world')}
            className="agentverse-brand flex items-center gap-2 text-left"
          >
            <TrustNetLogo framed size={38} />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="agentverse-wordmark font-display text-xl font-bold tracking-tight text-[#0A0A0A] sm:text-2xl">
                TRUSTNET:
              </span>
              <span className="agentverse-brand-label border-[3px] border-[#0A0A0A] bg-[#7BFFB1] px-2.5 py-0.5 font-display text-base font-bold uppercase shadow-[3px_3px_0px_#0A0A0A] -rotate-1 sm:text-lg">
                AGENTVERSE
              </span>
              <svg
                width="14"
                height="20"
                viewBox="0 0 14 20"
                className="hidden text-[#0A0A0A] sm:block"
                aria-hidden="true"
              >
                <line x1="2" y1="6" x2="10" y2="2" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="4" y1="12" x2="12" y2="12" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="2" y1="18" x2="9" y2="19" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </div>
          </button>

          {/* Active Mission / Direct Reply Pill + XP + Bell + Commander Gear */}
          <div className="flex flex-wrap items-center gap-2">
            {(pendingPrompt || paradoxReply || activeTask) && (
              <button
                onClick={() => {
                  if (activeTask) {
                    setMissionSubView('room');
                    setActiveTab('missions');
                  } else {
                    setActiveTab('world');
                  }
                }}
                className="hidden border-2 border-[#0A0A0A] bg-[#FFFDF4] px-3 py-1 text-left shadow-[2px_2px_0px_#0A0A0A] md:block"
              >
                <div
                  className={`inline-block px-1.5 font-mono text-[9px] font-extrabold uppercase ${
                    paradoxReply ? 'bg-[#F5FF00]' : pendingPrompt ? 'bg-[#00E5F0]' : 'bg-[#7BFFB1]'
                  }`}
                >
                  {pendingPrompt
                    ? 'DISPATCHING'
                    : paradoxReply
                      ? `PARADOX ${paradoxReply.intent.toUpperCase()}`
                      : 'ACTIVE MISSION'}
                </div>
                <div className="max-w-[210px] truncate font-mono text-xs font-bold text-[#0A0A0A]">
                  ● {pendingPrompt || paradoxReply?.prompt || activeTask?.title}
                </div>
              </button>
            )}

            <div className="inline-flex items-center gap-1.5 border-[2.5px] border-[#0A0A0A] bg-[#00E5F0] px-2.5 py-1 font-mono text-xs font-extrabold shadow-[3px_3px_0px_#0A0A0A]">
              <Star className="h-4 w-4 fill-[#0A0A0A]" />
              <span>XP {totalNetworkXp.toLocaleString()}</span>
            </div>

            <button
              type="button"
              onClick={handleStartTour}
              data-testid="take-tour-btn"
              aria-label="Take a guided tour"
              className="nb-btn-sm inline-flex items-center gap-1 bg-[#F5FF00] px-2.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#0A0A0A]"
              title="Take interactive Agentverse tour"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">TAKE A TOUR</span>
              <span className="sm:hidden">TOUR</span>
            </button>

            <button
              onClick={() => setActiveTab('arena')}
              aria-label="Security Alerts and Logs"
              className="nb-btn-sm relative bg-[#FFFDF4] p-1.5"
            >
              <Bell className="h-4 w-4" />
              {pendingAlerts > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center border border-[#0A0A0A] bg-[#FF77BD] font-mono text-[9px] font-extrabold">
                  {pendingAlerts}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('commander')}
              aria-label="Network Commander Controls"
              className={`nb-btn-sm p-1.5 ${
                activeTab === 'commander'
                  ? 'bg-[#F5FF00]'
                  : sessionInfo.authenticated
                    ? 'bg-[#7BFFB1]'
                    : 'bg-[#FFFDF4]'
              }`}
              title="Network Commander Console"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Strip + Reduced Motion / Commander Badge */}
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 border-t-2 border-[#0A0A0A] bg-[#FFFDF4] px-3 py-1 sm:px-4">
          <nav aria-label="Primary Tabs" className="flex gap-1.5 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`nb-btn-sm inline-flex shrink-0 items-center gap-1.5 px-3 py-1 font-mono text-xs font-extrabold uppercase ${
                    active ? 'bg-[#F5FF00]' : 'bg-[#FAF8E6] hover:bg-[#00E5F0]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <button
              onClick={() => setReducedMotion((v) => !v)}
              aria-pressed={reducedMotion}
              title={`Execution mode: ${executionMode}`}
              className={`nb-btn-sm inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                reducedMotion ? 'bg-[#00E5F0]' : 'bg-[#FAF8E6]'
              }`}
            >
              <Eye className="h-3 w-3" /> {reducedMotion ? 'REDUCED' : 'MOTION'}
            </button>
            <button
              onClick={() =>
                sessionInfo.authenticated ? setActiveTab('commander') : setShowAuthPrompt(true)
              }
              className={`nb-btn-sm inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase ${
                sessionInfo.authenticated ? 'bg-[#7BFFB1]' : 'bg-[#F5FF00]'
              }`}
            >
              {sessionInfo.authenticated ? (
                <>
                  <Unlock className="h-3 w-3" />{' '}
                  {sessionInfo.session?.role === 'demo_tester' ? 'DEMO TESTER' : 'COMMANDER'}
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" /> SIGN IN
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-2 sm:px-4">
        {backendOffline && (
          <div className="nb-card mb-3 flex items-center justify-between bg-[#F5FF00] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]">
            <span>CONNECTION LOST // BACKEND API OFFLINE — RETRYING AUTOMATICALLY...</span>
          </div>
        )}

        {errorMsg && (
          <div className="nb-card mb-4 flex items-center justify-between bg-[#FF77BD] px-4 py-2.5 font-mono text-xs font-bold">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} aria-label="Dismiss error">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="nb-card flex h-72 flex-col items-center justify-center gap-3 bg-[#FFFDF4] font-mono text-sm font-extrabold">
            <TrustNetLogo size={54} className={reducedMotion ? '' : 'animate-bounce'} />
            <span>LOADING TRUSTNET: AGENTVERSE VOXEL CAMPUS...</span>
          </div>
        ) : (
          <div key={activeTab} className="animate-zone-enter">
            {/* TAB 1: WORLD (76% Dominant 3D Voxel Campus + 24% Collapsible Squad & Timeline) */}
            {activeTab === 'world' && (
              <div className="space-y-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
                  {/* Main 3D Voxel World Viewport (~76% desktop width) */}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="relative">
                      <VoxelCampusScene
                        agents={agents}
                        activeTask={activeTask}
                        reducedMotion={reducedMotion}
                        teleportFlashStation={teleportFlashStation}
                        onSelectAgent={(id) => setPassportAgentId(id)}
                        onSelectStation={(st) => setSelectedStation(st)}
                      />

                      {/* Desktop Collapse/Expand Squad Sidebar Button */}
                      <button
                        onClick={() => setSquadPanelOpen((v) => !v)}
                        className="nb-btn-sm absolute right-3 top-14 z-10 hidden bg-[#F5FF00] p-1.5 lg:inline-flex"
                        title={squadPanelOpen ? 'Collapse Mission Squad' : 'Expand Mission Squad'}
                        aria-label="Toggle Mission Squad panel"
                      >
                        {squadPanelOpen ? (
                          <PanelRightClose className="h-4 w-4" />
                        ) : (
                          <PanelRightOpen className="h-4 w-4" />
                        )}
                      </button>

                      {/* Collapsible Station Details Drawer floating cleanly over World (no push-down) */}
                      {selectedStation && (
                        <div className="nb-card absolute bottom-12 left-3 right-3 z-20 max-w-md bg-[#FFFDF4]/95 p-3">
                          <div className="flex items-center justify-between border-b-2 border-[#0A0A0A] pb-1.5">
                            <div className="font-mono text-[11px] font-extrabold uppercase">
                              STATION // {selectedStation.replace('-', ' ')} ({stationedAtSelected.length} UNITS)
                            </div>
                            <button
                              onClick={() => setSelectedStation(null)}
                              className="nb-btn-sm bg-[#FAF8E6] p-1"
                              aria-label="Close station inspector"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="mt-2 flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                            {stationedAtSelected.map((ag) => (
                              <button
                                key={ag.id}
                                onClick={() => setPassportAgentId(ag.id)}
                                className="nb-btn-sm flex items-center gap-2 bg-[#FAF8E6] px-2.5 py-1 text-left"
                              >
                                <AgentAvatar agent={ag} size={28} />
                                <div>
                                  <div className="font-display text-xs font-bold uppercase">
                                    {ag.name}
                                  </div>
                                  <div className="font-mono text-[10px] font-bold">
                                    {ag.agentClass} • {ag.workflowState.toUpperCase()}
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {/* Floating Paradox Direct Reply / Dispatching Card (visible immediately above fold) */}
                      {(pendingPrompt || paradoxReply) && (
                        <div className="nb-card absolute bottom-12 left-3 right-3 z-20 max-w-xl overflow-hidden bg-[#FFFDF4]/95">
                          {pendingPrompt ? (
                            <div className="bg-[#00E5F0] px-3 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]">
                              PARADOX ANALYZING &amp; VALIDATING REQUEST: &ldquo;{pendingPrompt}&rdquo;...
                            </div>
                          ) : (
                            paradoxReply && (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b-[2px] border-[#0A0A0A] bg-[#F5FF00] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase">
                                  <div className="flex items-center gap-2">
                                    <TrustNetLogo size={16} />
                                    <span>{paradoxReply.title}</span>
                                    <span className="border border-[#0A0A0A] bg-[#FFFDF4] px-1.5 py-0.5 text-[10px]">
                                      {paradoxReply.executionMode}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setParadoxReply(null)}
                                    className="nb-btn-sm bg-[#FFFDF4] px-2 py-0.5 text-[10px]"
                                  >
                                    DISMISS
                                  </button>
                                </div>
                                <div className="space-y-2 p-3">
                                  <div className="font-mono text-[11px] font-bold text-[#0A0A0A]/75">
                                    INPUT: &ldquo;{paradoxReply.prompt}&rdquo;
                                  </div>
                                  <p className="text-xs font-semibold text-[#0A0A0A]">
                                    {paradoxReply.reply}
                                  </p>
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {paradoxReply.supportedExamples.map((ex) => (
                                      <button
                                        key={ex}
                                        type="button"
                                        onClick={() => setAskPrompt(ex)}
                                        className="nb-btn-sm bg-[#FAF8E6] px-2 py-0.5 text-left font-mono text-[10px] font-bold hover:bg-[#00E5F0]"
                                      >
                                        TRY: {ex}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </>
                            )
                          )}
                        </div>
                      )}
                    </div>

                    {/* Compact / Expandable Paradox Final Result Bar */}
                    {!pendingPrompt && !paradoxReply && activeTask?.finalResult && activeTask.status === 'completed' && (
                      <div className="nb-card overflow-hidden bg-[#FFFDF4]">
                        {(() => {
                          const fr = activeTask.finalResult as Record<string, unknown>;
                          const isComparison = fr.resultType === 'comparison';
                          return (
                            <>
                              <div
                                className={`flex flex-wrap items-center justify-between gap-2 bg-[#7BFFB1] px-3 py-1 font-mono text-[11px] font-extrabold uppercase ${
                                  briefingExpanded ? 'border-b-[2px] border-[#0A0A0A]' : ''
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => setBriefingExpanded((v) => !v)}
                                  className="flex items-center gap-2 text-left hover:underline"
                                >
                                  <TrustNetLogo size={16} />
                                  <span>
                                    {isComparison
                                      ? 'PARADOX BRIEFING // VERIFIED COMPARISON'
                                      : 'PARADOX BRIEFING // VERIFIED FINAL PLAN'}
                                  </span>
                                  <span className="border border-[#0A0A0A] bg-[#F5FF00] px-1.5 py-0.5 text-[10px]">
                                    {isComparison
                                      ? `${Number(fr.winnerScore || fr.totalAllocated || 0)} / 100 PTS`
                                      : `$${Number(fr.totalAllocated || 0).toLocaleString()} / $${Number(fr.maxBudget || 0).toLocaleString()}`}
                                  </span>
                                </button>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setBriefingExpanded((v) => !v)}
                                    className="nb-btn-sm bg-[#FFFDF4] px-2 py-0.5 text-[10px]"
                                  >
                                    {briefingExpanded ? 'HIDE DETAILS' : 'VIEW BRIEFING'}
                                  </button>
                                  <button
                                    onClick={() => {
                                      setMissionSubView('room');
                                      setActiveTab('missions');
                                    }}
                                    className="nb-btn-sm bg-[#FFFDF4] px-2 py-0.5 text-[10px]"
                                  >
                                    FULL REPORT →
                                  </button>
                                </div>
                              </div>
                              {briefingExpanded && (
                                <div className="p-3">
                                  <p className="text-xs font-semibold text-[#0A0A0A] sm:text-sm">
                                    {activeTask.paradoxSummary || String(fr.conclusion || '')}
                                  </p>
                                  {isComparison ? (
                                    <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px] font-bold">
                                      <span className="border-2 border-[#0A0A0A] bg-[#F5FF00] px-2 py-0.5">
                                        WINNER: {String(fr.winningProposalName || '')} ({Number(fr.winnerScore || 0)}/100)
                                      </span>
                                      <span className="border-2 border-[#0A0A0A] bg-[#00E5F0] px-2 py-0.5">
                                        RUNNER-UP: {Number(fr.runnerUpScore || 0)}/100
                                      </span>
                                      <span className="border-2 border-[#0A0A0A] bg-[#7BFFB1] px-2 py-0.5">
                                        CRITERION: {String(fr.criterionLabel || '')}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px] font-bold">
                                      <span className="border-2 border-[#0A0A0A] bg-[#F5FF00] px-2 py-0.5">
                                        ALLOCATED: ${Number(fr.totalAllocated || 0).toLocaleString()}
                                      </span>
                                      <span className="border-2 border-[#0A0A0A] bg-[#00E5F0] px-2 py-0.5">
                                        CAP: ${Number(fr.maxBudget || 0).toLocaleString()}
                                      </span>
                                      <span className="border-2 border-[#0A0A0A] bg-[#7BFFB1] px-2 py-0.5">
                                        RESERVE: ${Number(fr.contingencyReserve || 0).toLocaleString()}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  {/* Right Collapsible MISSION SQUAD + MISSION TIMELINE (~24% desktop width) */}
                  {squadPanelOpen && (
                    <aside
                      className="w-full shrink-0 space-y-2.5 lg:w-[290px] xl:w-[325px]"
                      aria-label="Mission Squad and Timeline"
                    >
                      {/* MISSION SQUAD */}
                      <div data-tour-id="mission-squad" className="nb-card overflow-hidden bg-[#FFFDF4]">
                        <div className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] bg-[#F5FF00] px-3 py-1 font-mono text-xs font-extrabold uppercase">
                          <span className="flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5" /> MISSION SQUAD
                          </span>
                          <span>{missionSquad.length} UNITS</span>
                        </div>

                        <div className="space-y-1.5 p-2">
                          {missionSquad.map(({ agent, roleLabel, stageStatus }) => {
                            const RoleIcon =
                              agent.id === 'agent-paradox'
                                ? Laptop
                                : agent.agentClass === 'Scout'
                                  ? FlaskConical
                                  : agent.agentClass === 'Guardian'
                                    ? Shield
                                    : Calendar;
                            return (
                              <button
                                key={agent.id}
                                onClick={() => setPassportAgentId(agent.id)}
                                className="agentverse-squad-card nb-btn-sm flex w-full items-center justify-between gap-2 bg-[#FAF8E6] px-2 py-1.5 text-left"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <AgentAvatar agent={agent} size={36} />
                                  <div className="min-w-0">
                                    <div className="truncate font-display text-xs font-bold uppercase text-[#0A0A0A]">
                                      {agent.name}
                                    </div>
                                    <div className="truncate text-[10px] font-semibold text-[#0A0A0A]/80">
                                      {roleLabel}
                                    </div>
                                    <span
                                      className={`mt-0.5 inline-block border border-[#0A0A0A] px-1.5 py-0 font-mono text-[9px] font-extrabold ${
                                        agent.isQuarantined
                                          ? 'bg-[#FF77BD]'
                                          : stageStatus === 'VERIFIED' || stageStatus === 'ONLINE & READY'
                                            ? 'bg-[#7BFFB1]'
                                            : 'bg-[#00E5F0]'
                                      }`}
                                    >
                                      ✓ {stageStatus}
                                    </span>
                                  </div>
                                </div>
                                <RoleIcon className="h-4 w-4 shrink-0 text-[#0A0A0A]" />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* MISSION TIMELINE */}
                      <div data-tour-id="mission-timeline" className="nb-card overflow-hidden bg-[#FFFDF4]">
                        <div className="flex items-center justify-between border-b-[3px] border-[#0A0A0A] bg-[#FF77BD] px-3 py-1 font-mono text-xs font-extrabold uppercase">
                          <span>MISSION TIMELINE</span>
                          <span>{activeTask ? `${activeTask.progressPct}%` : '0%'}</span>
                        </div>

                        <div className="space-y-2 p-2.5">
                          {/* 4-Step Visual Pipeline */}
                          <div className="flex items-center justify-between gap-1 font-mono text-[9px] font-extrabold">
                            <div className="flex flex-col items-center gap-0.5">
                              <span
                                className={`border-2 border-[#0A0A0A] p-1 ${
                                  discoverDone ? 'bg-[#7BFFB1]' : 'bg-[#F5FF00]'
                                }`}
                              >
                                <Search className="h-3 w-3" />
                              </span>
                              <span>Discover</span>
                            </div>
                            <span className="font-bold">→</span>
                            <div className="flex flex-col items-center gap-0.5">
                              <span
                                className={`border-2 border-[#0A0A0A] p-1 ${
                                  summonDone ? 'bg-[#7BFFB1]' : 'bg-[#00E5F0]'
                                }`}
                              >
                                <Users className="h-3 w-3" />
                              </span>
                              <span>Summon</span>
                            </div>
                            <span className="font-bold">→</span>
                            <div className="flex flex-col items-center gap-0.5">
                              <span
                                className={`border-2 border-[#0A0A0A] p-1 ${
                                  collabDone ? 'bg-[#7BFFB1]' : 'bg-[#F5FF00]'
                                }`}
                              >
                                <Sparkles className="h-3 w-3" />
                              </span>
                              <span>Collaborate</span>
                            </div>
                            <span className="font-bold">→</span>
                            <div className="flex flex-col items-center gap-0.5">
                              <span
                                className={`border-2 border-[#0A0A0A] p-1 ${
                                  verifyDone ? 'bg-[#7BFFB1]' : 'bg-[#FAF8E6]'
                                }`}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                              </span>
                              <span>Verify</span>
                            </div>
                          </div>

                          {/* Compact Checklist */}
                          <div className="space-y-1 border-t-2 border-[#0A0A0A] pt-2 text-[11px]">
                            {[
                              {
                                label: 'Discover',
                                desc: 'Identify mission needs & squad',
                                done: discoverDone,
                              },
                              {
                                label: 'Summon',
                                desc: 'Teleport specialists into HQ',
                                done: summonDone,
                              },
                              {
                                label: 'Collaborate',
                                desc: 'Exchange & compute results',
                                done: collabDone,
                              },
                              {
                                label: 'Verify',
                                desc: 'Guardian validates & rewards XP',
                                done: verifyDone,
                              },
                            ].map((step) => (
                              <div key={step.label} className="flex items-center gap-2">
                                {step.done ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0A0A0A] fill-[#7BFFB1]" />
                                ) : (
                                  <Circle className="h-4 w-4 shrink-0 text-[#0A0A0A]/50" />
                                )}
                                <span className="font-bold">{step.label}:</span>
                                <span className="truncate font-medium text-[#0A0A0A]/80">
                                  {step.desc}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </aside>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: MISSIONS (Board + Live Mission Room) */}
            {activeTab === 'missions' && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setMissionSubView('board')}
                    className={`nb-btn-sm px-4 py-2 font-mono text-xs font-extrabold uppercase ${
                      missionSubView === 'board' ? 'bg-[#F5FF00]' : 'bg-[#FFFDF4]'
                    }`}
                  >
                    QUEST BOARD
                  </button>
                  <button
                    onClick={() => setMissionSubView('room')}
                    className={`nb-btn-sm px-4 py-2 font-mono text-xs font-extrabold uppercase ${
                      missionSubView === 'room' ? 'bg-[#00E5F0]' : 'bg-[#FFFDF4]'
                    }`}
                  >
                    LIVE MISSION ROOM &amp; REPLAY
                  </button>
                </div>

                {missionSubView === 'board' ? (
                  <MissionBoard
                    tasks={tasks}
                    onMissionStarted={(detail) => {
                      setParadoxReply(null);
                      setSelectedTaskId(detail.task.id);
                      setActiveTaskDetail(detail);
                      setMissionSubView('room');
                      void refreshAll();
                    }}
                    onInspectMission={(taskId) => {
                      setParadoxReply(null);
                      setSelectedTaskId(taskId);
                      setMissionSubView('room');
                    }}
                  />
                ) : (
                  <CommandCenter
                    agents={agents}
                    tasks={tasks}
                    activeTaskDetail={activeTaskDetail}
                    selectedTaskId={selectedTaskId}
                    autoReplaySignal={autoReplaySignal}
                    supervisorAuthenticated={sessionInfo.authenticated}
                    onSelectTask={(id) => {
                      setParadoxReply(null);
                      setSelectedTaskId(id);
                    }}
                    onTaskUpdated={(detail) => {
                      setParadoxReply(null);
                      setSelectedTaskId(detail.task.id);
                      setActiveTaskDetail(detail);
                      void refreshAll();
                    }}
                    onRequireLogin={() => setShowAuthPrompt(true)}
                    onOpenPassport={(id) => setPassportAgentId(id)}
                    onOpenMissionBoard={() => setMissionSubView('board')}
                  />
                )}
              </div>
            )}

            {/* TAB 3: AGENTS (Guild Hall Trading Cards & Squad Builder) */}
            {activeTab === 'agents' && (
              <GuildHall
                agents={agents}
                onOpenPassport={(id) => setPassportAgentId(id)}
                onMissionLaunched={(detail) => {
                  setSelectedTaskId(detail.task.id);
                  setActiveTaskDetail(detail);
                  setActiveTab('world');
                  void refreshAll();
                }}
              />
            )}

            {/* TAB 4: ASSETS / VAULT (Identity Vault & Passports) */}
            {activeTab === 'vault' && (
              <IdentityVault
                agents={agents}
                timeline={timeline}
                onOpenPassport={(id) => setPassportAgentId(id)}
              />
            )}

            {/* TAB 5: LOGS / ARENA (Cyber Arena 3 Scenarios + Immune Timeline) */}
            {activeTab === 'arena' && (
              <CyberArena
                agents={agents}
                tasks={tasks}
                timeline={timeline}
                securityEvents={securityEvents}
                onChallengeComplete={() => {
                  void refreshAll();
                }}
                onInspectTask={(taskId) => {
                  setSelectedTaskId(taskId);
                  setAutoReplaySignal((n) => n + 1);
                  setMissionSubView('room');
                  setActiveTab('missions');
                }}
                onOpenPassport={(id) => setPassportAgentId(id)}
              />
            )}

            {/* COMMANDER CONSOLE */}
            {activeTab === 'commander' && (
              <ControlCenter
                agents={agents}
                tasks={tasks}
                timeline={timeline}
                approvals={approvals}
                auditLogs={auditLogs}
                auditVerification={auditVerification}
                sessionInfo={sessionInfo}
                onSessionChange={setSessionInfo}
                onRefreshAll={refreshAll}
                onOpenPassport={(id) => setPassportAgentId(id)}
                onReplayMission={(taskId) => {
                  setSelectedTaskId(taskId);
                  setAutoReplaySignal((n) => n + 1);
                  setMissionSubView('room');
                  setActiveTab('missions');
                }}
              />
            )}
          </div>
        )}
      </main>

      {/* PERSISTENT BOTTOM "ASK PARADOX" COMPOSER & RUN/STOP CONTROLS */}
      <footer className="sticky bottom-0 z-30 border-t-[3px] border-[#0A0A0A] bg-[#FAF8E6] px-3 py-2 sm:px-4">
        <form
          onSubmit={handleAskParadox}
          className="mx-auto flex max-w-[1440px] flex-col gap-2 md:flex-row md:items-center"
        >
          <div
            data-tour-id="ask-paradox"
            className="flex flex-1 items-stretch border-[3px] border-[#0A0A0A] bg-[#FFFDF4] shadow-[4px_4px_0px_#0A0A0A]"
          >
            <span className="flex shrink-0 items-center gap-1.5 border-r-[3px] border-[#0A0A0A] bg-[#F5FF00] px-3 py-2 font-mono text-xs font-extrabold uppercase">
              <MessageSquare className="h-4 w-4" /> Ask Paradox
            </span>
            <input
              type="text"
              value={askPrompt}
              onChange={(e) => setAskPrompt(e.target.value)}
              placeholder="Ask Paradox (e.g. Plan a campus event for 200 attendees within $5,000, or compare proposals)"
              aria-label="Ask Paradox mission prompt"
              className="min-w-0 flex-1 bg-transparent px-3 py-2 font-mono text-xs font-bold text-[#0A0A0A] placeholder:text-[#0A0A0A]/45 focus:outline-none sm:text-sm"
            />
            <label
              className="hidden cursor-pointer items-center gap-1.5 border-l-2 border-[#0A0A0A] bg-[#FAF8E6] px-2.5 font-mono text-[10px] font-bold sm:inline-flex"
              title="Simulate a bad-work agent fault for Security Lab recovery"
            >
              <input
                type="checkbox"
                checked={askInjectFault}
                onChange={(e) => setAskInjectFault(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#0A0A0A]"
              />
              FAULT_TEST
            </label>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isMissionRunning && (
              <div data-tour-id="mission-controls" className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePauseResumeActiveMission}
                  className="nb-btn inline-flex min-h-[42px] items-center gap-1.5 bg-[#00E5F0] px-3.5 py-2 font-mono text-xs font-extrabold uppercase"
                >
                  {activeTask?.status === 'paused' ? (
                    <>
                      <Play className="h-4 w-4 fill-current" /> RESUME
                    </>
                  ) : (
                    <>
                      <Pause className="h-4 w-4" /> PAUSE
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleStopActiveMission}
                  className="nb-btn inline-flex min-h-[42px] items-center gap-1.5 bg-[#FF77BD] px-3.5 py-2 font-mono text-xs font-extrabold uppercase"
                >
                  <Square className="h-4 w-4 fill-current" /> STOP MISSION
                </button>
              </div>
            )}

            {!isMissionRunning && showSampleMissionControls && (
              <div
                data-tour-id="mission-controls"
                className="flex items-center gap-1.5 border-[2.5px] border-dashed border-[#0A0A0A] bg-[#FF77BD] px-3 py-2 font-mono text-[11px] font-extrabold uppercase shadow-[3px_3px_0px_#0A0A0A]"
              >
                <Square className="h-3.5 w-3.5 fill-current" /> SAMPLE: PAUSE / STOP
              </div>
            )}

            <button
              type="submit"
              disabled={asking}
              data-tour-id="run-mission"
              className="nb-btn inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 bg-[#F5FF00] px-5 py-2 font-mono text-xs font-extrabold uppercase text-[#0A0A0A] disabled:opacity-50 md:flex-initial"
            >
              <Play className="h-4 w-4 fill-current" />
              {asking ? 'DISPATCHING...' : 'RUN MISSION'}
            </button>
          </div>
        </form>
      </footer>

      {/* Commander Login Modal */}
      {showAuthPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0A]/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Commander Authentication"
          onClick={() => setShowAuthPrompt(false)}
        >
          <form
            onSubmit={handleQuickLogin}
            onClick={(e) => e.stopPropagation()}
            className="nb-card w-full max-w-md space-y-4 bg-[#FFFDF4] p-6"
          >
            <div className="flex items-center gap-2.5 border-b-2 border-[#0A0A0A] pb-3">
              <TrustNetLogo size={26} />
              <Lock className="h-4 w-4" />
              <h3 className="font-display text-lg font-bold uppercase">
                NETWORK COMMANDER LOGIN
              </h3>
            </div>
            <p className="text-xs font-semibold">
              Emergency stops, permissions, and quarantines are strictly authenticated on the backend.
            </p>
            <div>
              <label className="mb-1 block font-mono text-xs font-extrabold uppercase">
                COMMANDER PASSKEY
              </label>
              <input
                type="password"
                value={quickPasskey}
                onChange={(e) => setQuickPasskey(e.target.value)}
                className="nb-input w-full px-3 py-2 font-mono text-sm font-bold"
              />
              {sessionInfo.demoPasskeyHint && (
                <div className="mt-2 inline-block border border-[#0A0A0A] bg-[#F5FF00] px-2 py-0.5 font-mono text-[11px] font-bold">
                  DEMO KEY: {sessionInfo.demoPasskeyHint}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAuthPrompt(false)}
                className="nb-btn-sm bg-[#FAF8E6] px-4 py-2 font-mono text-xs font-bold uppercase"
              >
                CANCEL
              </button>
              <button
                type="submit"
                className="nb-btn bg-[#7BFFB1] px-4 py-2 font-mono text-xs font-extrabold uppercase"
              >
                AUTHENTICATE
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Trust Passport Modal */}
      <TrustPassportModal
        agentId={passportAgentId}
        onClose={() => setPassportAgentId(null)}
        onNavigateToTask={(taskId) => {
          setSelectedTaskId(taskId);
          setMissionSubView('room');
          setActiveTab('missions');
        }}
      />

      {/* Interactive First-Time Spotlight Guided Tour */}
      <GuidedTour
        isOpen={tourOpen}
        stepIndex={tourStepIndex}
        reducedMotion={reducedMotion}
        onStepChange={(next) => setTourStepIndex(next)}
        onPrepareStep={handlePrepareTourStep}
        onSkip={handleCloseTour}
        onComplete={handleCloseTour}
      />
    </div>
  );
}

export default App;
