import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, X } from 'lucide-react';

export interface TourStep {
  id: string;
  targetId: string;
  title: string;
  description: string;
  preferredPlacement?: 'top' | 'bottom' | 'left' | 'right';
  sampleNotice?: string;
}

export const AGENTVERSE_TOUR_STEPS: TourStep[] = [
  {
    id: 'world-map',
    targetId: 'world-map',
    title: 'WORLD MAP',
    description: 'Explore the AI campus and discover specialist agents.',
    preferredPlacement: 'bottom',
  },
  {
    id: 'paradox-hq',
    targetId: 'station-paradox-hq',
    title: 'PARADOX HQ',
    description: 'Your personal AI coordinator receives tasks and manages the mission.',
    preferredPlacement: 'right',
  },
  {
    id: 'ask-paradox',
    targetId: 'ask-paradox',
    title: 'ASK PARADOX',
    description: 'Describe any supported task in natural language.',
    preferredPlacement: 'top',
  },
  {
    id: 'run-mission',
    targetId: 'run-mission',
    title: 'RUN MISSION',
    description: 'Launch the task and let Paradox discover suitable specialists.',
    preferredPlacement: 'top',
    sampleNotice: 'Sample tour preview — does not run a live mission.',
  },
  {
    id: 'teleport-portals',
    targetId: 'teleport-portals',
    title: 'TELEPORT PORTALS',
    description: 'Selected agents arrive at HQ to collaborate.',
    preferredPlacement: 'left',
  },
  {
    id: 'mission-squad',
    targetId: 'mission-squad',
    title: 'MISSION SQUAD',
    description: 'See identities, capabilities, trust status and individual contributions.',
    preferredPlacement: 'left',
  },
  {
    id: 'mission-timeline',
    targetId: 'mission-timeline',
    title: 'MISSION TIMELINE',
    description: 'Track discovery, collaboration and independent verification.',
    preferredPlacement: 'left',
  },
  {
    id: 'stop-mission',
    targetId: 'mission-controls',
    title: 'STOP MISSION',
    description: 'Pause or stop agent activity whenever needed.',
    preferredPlacement: 'top',
    sampleNotice: 'Sample preview control — Pause/Stop enforces backend cancellation.',
  },
  {
    id: 'security-lab',
    targetId: 'security-lab',
    title: 'SECURITY LAB',
    description: 'Explore controlled attack demonstrations and security defenses.',
    preferredPlacement: 'bottom',
  },
  {
    id: 'final-result-logs',
    targetId: 'final-result-logs',
    title: 'FINAL RESULT / LOGS',
    description: 'Review the verified outcome and transparent audit history.',
    preferredPlacement: 'top',
  },
];

interface GuidedTourProps {
  isOpen: boolean;
  stepIndex: number;
  steps?: TourStep[];
  reducedMotion?: boolean;
  onStepChange: (nextIndex: number) => void;
  onPrepareStep?: (step: TourStep, index: number) => void;
  onSkip: () => void;
  onComplete: () => void;
}

interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

type ArrowSide = 'top' | 'bottom' | 'left' | 'right' | 'none';

interface TooltipLayout {
  left: number;
  top: number;
  arrowSide: ArrowSide;
  arrowOffset: number;
  maxWidth: number;
}

const VIEWPORT_MARGIN = 12;
const SPOTLIGHT_PAD = 8;
const TOOLTIP_GAP = 14;

function rectsOverlap(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
): boolean {
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

export const GuidedTour: React.FC<GuidedTourProps> = ({
  isOpen,
  stepIndex,
  steps = AGENTVERSE_TOUR_STEPS,
  reducedMotion = false,
  onStepChange,
  onPrepareStep,
  onSkip,
  onComplete,
}) => {
  const step = steps[stepIndex];
  const tooltipRef = useRef<HTMLDivElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [tooltipSize, setTooltipSize] = useState<{ width: number; height: number }>({
    width: 320,
    height: 190,
  });
  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  });

  // Restore focus cleanly when tour closes
  useEffect(() => {
    if (isOpen) {
      if (!previousFocusRef.current && document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus?.();
      previousFocusRef.current = null;
    }
  }, [isOpen]);

  // Prepare view (e.g., switch tab or open Mission Squad) before measuring target
  useEffect(() => {
    if (!isOpen || !step) return;
    onPrepareStep?.(step, stepIndex);
  }, [isOpen, step, stepIndex, onPrepareStep]);

  const measureTarget = useCallback(() => {
    if (!isOpen || !step) return;
    setViewport({ width: window.innerWidth, height: window.innerHeight });

    const el = document.querySelector<HTMLElement>(`[data-tour-id="${step.targetId}"]`);
    if (!el) {
      setTargetRect(null);
      return;
    }

    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setTargetRect(null);
      return;
    }

    const pad = Math.min(SPOTLIGHT_PAD, Math.max(2, Math.floor(Math.min(r.width, r.height) * 0.12)));
    const left = Math.max(4, r.left - pad);
    const top = Math.max(4, r.top - pad);
    const right = Math.min(window.innerWidth - 4, r.right + pad);
    const bottom = Math.min(window.innerHeight - 4, r.bottom + pad);

    setTargetRect({
      left,
      top,
      right,
      bottom,
      width: Math.max(24, right - left),
      height: Math.max(24, bottom - top),
    });
  }, [isOpen, step]);

  // Scroll target smoothly into view when changing steps and track reflows
  useEffect(() => {
    if (!isOpen || !step) return;

    let cancelled = false;
    let scrollTimer: number | undefined;
    let rafId = 0;

    const tryLocateAndScroll = (attempt = 0) => {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(`[data-tour-id="${step.targetId}"]`);
      if (!el) {
        if (attempt < 14) {
          scrollTimer = window.setTimeout(() => tryLocateAndScroll(attempt + 1), 40);
        } else {
          setTargetRect(null);
        }
        return;
      }

      const rect = el.getBoundingClientRect();
      const outOfView =
        rect.top < 16 ||
        rect.bottom > window.innerHeight - 16 ||
        rect.left < 8 ||
        rect.right > window.innerWidth - 8;

      if (outOfView) {
        el.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      }

      measureTarget();
      // Re-measure several times as smooth scroll & tab layouts settle
      const settleDelays = reducedMotion ? [30, 120] : [60, 180, 340, 520];
      settleDelays.forEach((ms) => {
        window.setTimeout(() => {
          if (!cancelled) measureTarget();
        }, ms);
      });
    };

    rafId = window.requestAnimationFrame(() => tryLocateAndScroll(0));

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (scrollTimer) window.clearTimeout(scrollTimer);
    };
  }, [isOpen, step, stepIndex, reducedMotion, measureTarget]);

  // Keep spotlight aligned on scroll / resize / DOM mutations while open
  useEffect(() => {
    if (!isOpen) return;
    const handleUpdate = () => measureTarget();
    window.addEventListener('resize', handleUpdate);
    window.addEventListener('scroll', handleUpdate, true);
    const interval = window.setInterval(handleUpdate, 250);
    return () => {
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('scroll', handleUpdate, true);
      window.clearInterval(interval);
    };
  }, [isOpen, measureTarget]);

  // Measure actual tooltip box dimensions whenever step updates
  useLayoutEffect(() => {
    if (!isOpen || !tooltipRef.current) return;
    const rect = tooltipRef.current.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setTooltipSize((prev) =>
        Math.abs(prev.width - rect.width) > 1 || Math.abs(prev.height - rect.height) > 1
          ? { width: rect.width, height: rect.height }
          : prev,
      );
    }
  }, [isOpen, stepIndex, targetRect]);

  // Focus management for keyboard accessibility
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      nextBtnRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(t);
  }, [isOpen, stepIndex]);

  // Keyboard shortcuts: Escape to skip, Left/Right arrows when not editing inputs
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (stepIndex < steps.length - 1) onStepChange(stepIndex + 1);
        else onComplete();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (stepIndex > 0) onStepChange(stepIndex - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, stepIndex, steps.length, onStepChange, onSkip, onComplete]);

  // Smart tooltip placement that avoids viewport clipping and avoids covering targetRect
  const layout = useMemo<TooltipLayout>(() => {
    const maxWidth = Math.min(300, Math.max(255, viewport.width - VIEWPORT_MARGIN * 2));
    const w = Math.min(tooltipSize.width || 295, maxWidth);
    const h = tooltipSize.height || 185;

    if (!targetRect) {
      return {
        left: Math.max(VIEWPORT_MARGIN, Math.round((viewport.width - w) / 2)),
        top: Math.max(VIEWPORT_MARGIN, Math.round((viewport.height - h) / 2)),
        arrowSide: 'none',
        arrowOffset: 0,
        maxWidth,
      };
    }

    const clampLeft = (val: number) =>
      Math.max(VIEWPORT_MARGIN, Math.min(viewport.width - VIEWPORT_MARGIN - w, val));
    const clampTop = (val: number) =>
      Math.max(VIEWPORT_MARGIN, Math.min(viewport.height - VIEWPORT_MARGIN - h, val));

    const targetCenterX = targetRect.left + targetRect.width / 2;
    const targetCenterY = targetRect.top + targetRect.height / 2;

    const preferred = step?.preferredPlacement ?? 'bottom';
    const order: Array<'bottom' | 'top' | 'right' | 'left'> = [
      preferred,
      'bottom',
      'top',
      'right',
      'left',
    ].filter((dir, idx, arr) => arr.indexOf(dir) === idx) as Array<
      'bottom' | 'top' | 'right' | 'left'
    >;

    const candidates: Array<{
      dir: 'bottom' | 'top' | 'right' | 'left';
      left: number;
      top: number;
      arrowSide: ArrowSide;
    }> = [
      {
        dir: 'bottom',
        left: clampLeft(targetCenterX - w / 2),
        top: targetRect.bottom + TOOLTIP_GAP,
        arrowSide: 'top',
      },
      {
        dir: 'top',
        left: clampLeft(targetCenterX - w / 2),
        top: targetRect.top - TOOLTIP_GAP - h,
        arrowSide: 'bottom',
      },
      {
        dir: 'right',
        left: targetRect.right + TOOLTIP_GAP,
        top: clampTop(targetCenterY - h / 2),
        arrowSide: 'left',
      },
      {
        dir: 'left',
        left: targetRect.left - TOOLTIP_GAP - w,
        top: clampTop(targetCenterY - h / 2),
        arrowSide: 'right',
      },
    ];

    for (const dir of order) {
      const c = candidates.find((item) => item.dir === dir);
      if (!c) continue;
      const inViewport =
        c.left >= VIEWPORT_MARGIN &&
        c.left + w <= viewport.width - VIEWPORT_MARGIN &&
        c.top >= VIEWPORT_MARGIN &&
        c.top + h <= viewport.height - VIEWPORT_MARGIN;
      const box = { left: c.left, top: c.top, right: c.left + w, bottom: c.top + h };
      if (inViewport && !rectsOverlap(box, targetRect)) {
        const arrowOffset =
          c.arrowSide === 'top' || c.arrowSide === 'bottom'
            ? Math.max(24, Math.min(w - 24, targetCenterX - c.left))
            : Math.max(24, Math.min(h - 24, targetCenterY - c.top));
        return {
          left: Math.round(c.left),
          top: Math.round(c.top),
          arrowSide: c.arrowSide,
          arrowOffset: Math.round(arrowOffset),
          maxWidth,
        };
      }
    }

    // Fallback when target fills most of the viewport (e.g., world-map on mobile 390px):
    // Place cleanly at whichever vertical edge leaves maximum free room or unobtrusive bottom dock.
    const spaceBelow = viewport.height - targetRect.bottom;
    const spaceAbove = targetRect.top;
    const topPos =
      spaceBelow >= spaceAbove
        ? clampTop(viewport.height - VIEWPORT_MARGIN - h)
        : clampTop(VIEWPORT_MARGIN);

    return {
      left: Math.round(clampLeft(targetCenterX - w / 2)),
      top: Math.round(topPos),
      arrowSide: 'none',
      arrowOffset: 0,
      maxWidth,
    };
  }, [step, targetRect, tooltipSize, viewport]);

  if (!isOpen || !step) return null;

  // Polygon with an even-odd hole cuts out ONLY the sharp spotlight window inside the blurred backdrop
  const cutoutClipPath = targetRect
    ? `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${targetRect.left}px ${targetRect.top}px, ${targetRect.left}px ${targetRect.bottom}px, ${targetRect.right}px ${targetRect.bottom}px, ${targetRect.right}px ${targetRect.top}px, ${targetRect.left}px ${targetRect.top}px)`
    : undefined;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  return (
    <div
      className="fixed inset-0 z-[70]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`tour-title-${step.id}`}
      aria-describedby={`tour-desc-${step.id}`}
      data-testid="guided-tour-overlay"
    >
      {/* Blurred & softly dimmed backdrop covering EVERYTHING EXCEPT the cutout rectangle */}
      <div
        data-testid="tour-blur-backdrop"
        onClick={(e) => e.stopPropagation()}
        style={{ clipPath: cutoutClipPath }}
        className={`fixed inset-0 bg-[#0A0A0A]/45 backdrop-blur-[5px] ${
          reducedMotion ? '' : 'transition-all duration-300 ease-out'
        }`}
      />

      {/* Crisp Neo-Brutalist spotlight frame around the sharp target element */}
      {targetRect && (
        <div
          data-testid="tour-spotlight-ring"
          aria-hidden="true"
          style={{
            left: targetRect.left,
            top: targetRect.top,
            width: targetRect.width,
            height: targetRect.height,
          }}
          className={`pointer-events-none fixed z-[71] border-[3px] border-[#F5FF00] shadow-[0_0_0_2px_#0A0A0A,6px_6px_0px_#0A0A0A] ${
            reducedMotion ? '' : 'transition-all duration-300 ease-out'
          }`}
        />
      )}

      {/* Compact Neo-Brutalist Coach-Mark Tooltip */}
      <div
        ref={tooltipRef}
        data-testid="tour-tooltip"
        style={{
          left: layout.left,
          top: layout.top,
          maxWidth: layout.maxWidth,
          width: layout.maxWidth,
        }}
        className={`fixed z-[72] border-[3px] border-[#0A0A0A] bg-[#FAF8E6] p-3.5 text-[#0A0A0A] shadow-[6px_6px_0px_#0A0A0A] ${
          reducedMotion ? '' : 'transition-all duration-200 ease-out'
        }`}
      >
        {/* Pointing Arrow */}
        {layout.arrowSide === 'top' && (
          <div
            aria-hidden="true"
            style={{ left: layout.arrowOffset - 8 }}
            className="absolute -top-[10px] h-4 w-4 rotate-45 border-l-[3px] border-t-[3px] border-[#0A0A0A] bg-[#F5FF00]"
          />
        )}
        {layout.arrowSide === 'bottom' && (
          <div
            aria-hidden="true"
            style={{ left: layout.arrowOffset - 8 }}
            className="absolute -bottom-[10px] h-4 w-4 rotate-45 border-b-[3px] border-r-[3px] border-[#0A0A0A] bg-[#FAF8E6]"
          />
        )}
        {layout.arrowSide === 'left' && (
          <div
            aria-hidden="true"
            style={{ top: layout.arrowOffset - 8 }}
            className="absolute -left-[10px] h-4 w-4 rotate-45 border-b-[3px] border-l-[3px] border-[#0A0A0A] bg-[#FAF8E6]"
          />
        )}
        {layout.arrowSide === 'right' && (
          <div
            aria-hidden="true"
            style={{ top: layout.arrowOffset - 8 }}
            className="absolute -right-[10px] h-4 w-4 rotate-45 border-r-[3px] border-t-[3px] border-[#0A0A0A] bg-[#FAF8E6]"
          />
        )}

        {/* Header Strip: Step Counter + Skip */}
        <div className="-mx-3.5 -mt-3.5 mb-2.5 flex items-center justify-between border-b-[2px] border-[#0A0A0A] bg-[#F5FF00] px-3 py-1.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider">
            <Compass className="h-3.5 w-3.5" />
            STEP {stepIndex + 1} / {steps.length}
          </span>
          <button
            type="button"
            onClick={onSkip}
            data-testid="tour-skip-btn"
            className="inline-flex items-center gap-1 border border-[#0A0A0A] bg-[#FFFDF4] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase hover:bg-[#FF77BD]"
          >
            SKIP <X className="h-3 w-3" />
          </button>
        </div>

        {/* Title & Concise 1-sentence Explanation */}
        <h3
          id={`tour-title-${step.id}`}
          className="font-display text-base font-extrabold uppercase tracking-tight"
        >
          {step.title}
        </h3>
        <p
          id={`tour-desc-${step.id}`}
          className="mt-1 font-mono text-xs leading-relaxed text-[#141414]"
        >
          {step.description}
        </p>

        {step.sampleNotice && (
          <div className="mt-2 border-[2px] border-[#0A0A0A] bg-[#00E5F0] px-2 py-1 font-mono text-[10px] font-extrabold uppercase">
            {step.sampleNotice}
          </div>
        )}

        {/* Controls: Back / Next or Finish */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t-[2px] border-[#0A0A0A] pt-2.5">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => onStepChange(stepIndex - 1)}
            data-testid="tour-back-btn"
            className="nb-btn inline-flex min-h-[38px] items-center gap-1 bg-[#FFFDF4] px-3 py-1.5 font-mono text-xs font-extrabold uppercase text-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> BACK
          </button>

          {isLast ? (
            <button
              ref={nextBtnRef}
              type="button"
              onClick={onComplete}
              data-testid="tour-finish-btn"
              className="nb-btn inline-flex min-h-[38px] items-center gap-1 bg-[#52FA98] px-4 py-1.5 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]"
            >
              FINISH TOUR
            </button>
          ) : (
            <button
              ref={nextBtnRef}
              type="button"
              onClick={() => onStepChange(stepIndex + 1)}
              data-testid="tour-next-btn"
              className="nb-btn inline-flex min-h-[38px] items-center gap-1 bg-[#00E5F0] px-4 py-1.5 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]"
            >
              NEXT <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
