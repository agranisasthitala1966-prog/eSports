import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  SportEvent, 
  Club, 
  Candidate, 
  SportsMeetSettings 
} from '../types';
import { api } from '../services/api';
import { isEventCardEnabled, parseHeightToInches, isClubAllowedForEvent0, hasExactMasterCombination, isDirectEvent } from '../utils/heightRules';
import { 
  UserPlus, 
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  Copy,
  Check,
  X,
  List,
  Send,
  Building2,
  DollarSign,
  Users,
  Pencil,
  ExternalLink,
  Eye,
  History,
  Lock,
  Trophy,
  Flame,
  Award,
  Clock,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Plus,
  WifiOff,
  Pointer,
} from 'lucide-react';
import { EventHeat, EventResult } from '../types';
import {
  getServerEventEnrollmentDisableReason,
  isEventHitRequired,
  isEventFinalListPrepared,
  isEventRankingCompleted,
} from '../utils/qualificationRules';
import { isExcludedClubForRanking } from '../utils/clubRankingFilter';
import { ClientEnrollOrganogram } from './ClientEnrollOrganogram';

interface CandidateEnrollProps {
  events: SportEvent[];
  clubs: Club[];
  settings: SportsMeetSettings;
  mode: 'client' | 'server';
  onSaveCandidate: (candidateData: any) => Promise<void> | void;
  candidateToEdit?: Candidate | null;
  onCancelEdit?: () => void;
  suggestedChestNo: number;
  candidates: Candidate[];
  serverCandidates?: Candidate[];
  heats?: EventHeat[];
  results?: EventResult[];
  onNavigateToCandidates: () => void;
  onSyncTrigger: () => void;
  isSyncing?: boolean;
  isOnline?: boolean;
  onEditCandidate?: (cand: Candidate) => void;
  onDeleteCandidate?: (id: string) => Promise<void> | void;
  onCancelChest?: (id: string) => Promise<void> | void;
  onSaveClub?: (clubData: Partial<Club>) => Promise<void> | void;
  onRefreshLiveStatus?: () => Promise<void> | void;
  registerBackHandler?: (handler: (() => boolean) | null) => void;
}

interface LastTwoEntriesDisplayProps {
  candidates: Candidate[];
  events: SportEvent[];
  onEditCandidate?: (cand: Candidate) => void;
}

const AnimatedCounter: React.FC<{ value: number; className?: string }> = ({ value, className }) => {
  const [displayValue, setDisplayValue] = useState<number>(0);
  const prevValueRef = useRef<number>(0);

  useEffect(() => {
    const startValue = prevValueRef.current;
    const endValue = Number.isFinite(value) ? value : 0;
    if (startValue === endValue) {
      setDisplayValue(endValue);
      return;
    }

    const duration = 650;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(startValue + (endValue - startValue) * eased);
      setDisplayValue(current);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevValueRef.current = endValue;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      prevValueRef.current = endValue;
    };
  }, [value]);

  return (
    <span key={value} className={`animate-live-num-pop tabular-nums ${className || ''}`}>
      {displayValue}
    </span>
  );
};

interface PieSlice {
  label: string;
  value: number;
  color: string;
  textColor?: string;
  isLeading?: boolean;
}

const MiniPieChart: React.FC<{
  slices: PieSlice[];
  emptyColor?: string;
}> = ({ slices, emptyColor = '#e2e8f0' }) => {
  const validSlices = slices.filter((s) => s.value > 0);
  const total = validSlices.reduce((sum, s) => sum + s.value, 0);
  const cx = 24;
  const cy = 24;
  const r = 21;

  const polarToCartesian = (angleDeg: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  let currentAngle = 0;

  return (
    <div
      aria-hidden="true"
      className="relative shrink-0 w-11 h-11 sm:w-12 sm:h-12 p-1 rounded-full bg-white/95 border border-slate-300/80 shadow-[0_2px_6px_rgba(15,23,42,0.14)] ring-1 ring-white group-hover:scale-105 transition-transform duration-150 flex items-center justify-center live-status-card-enter"
    >
      <svg viewBox="0 0 48 48" className="w-full h-full overflow-visible">
        {total <= 0 ? (
          <circle cx={cx} cy={cy} r={r} fill={emptyColor} stroke="#ffffff" strokeWidth="1.5" />
        ) : validSlices.length === 1 ? (
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill={validSlices[0].color}
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        ) : (
          validSlices.map((slice, idx) => {
            const sliceAngle = (slice.value / total) * 360;
            const startAngle = currentAngle;
            const endAngle = currentAngle + sliceAngle;
            currentAngle = endAngle;

            const start = polarToCartesian(startAngle);
            const end = polarToCartesian(endAngle);
            const largeArcFlag = sliceAngle > 180 ? 1 : 0;
            const d = [
              `M ${cx} ${cy}`,
              `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
              `A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
              'Z',
            ].join(' ');

            return (
              <path
                key={`${slice.label}-${idx}`}
                d={d}
                fill={slice.color}
                stroke="#ffffff"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            );
          })
        )}
      </svg>
    </div>
  );
};

const LastTwoEntriesDisplay: React.FC<LastTwoEntriesDisplayProps> = ({
  candidates,
  events,
  onEditCandidate,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevLatestIdRef = useRef<string | null>(null);
  const prevLatestChestRef = useRef<number | null>(null);
  const isInitialMountRef = useRef<boolean>(true);

  // Take the last two enrolled entries from the candidates list and order them by chest number descending
  const lastTwo = useMemo(() => {
    const valid = [...candidates].filter(
      (c) => !c.isCancelled && c.status !== 'cancelled' && Number(c.chestNo) > 0
    );
    // Take the last 2 enrolled entries:
    const lastTwoEnrolled = valid.slice(-2);
    // Order them by chest number descending:
    return [...lastTwoEnrolled].sort((a, b) => Number(b.chestNo) - Number(a.chestNo));
  }, [candidates]);

  // Requirement 1 & 2 Helper: accurately determine gender code (B, G, C)
  const getGenderCode = (cand: Candidate): string => {
    const rawG = (cand.gender || '').trim().toUpperCase();
    if (rawG === 'BOYS' || rawG === 'BOY' || rawG === 'B') return 'B';
    if (rawG === 'GIRLS' || rawG === 'GIRL' || rawG === 'G') return 'G';
    if (rawG === 'CHILDRENS' || rawG === 'CHILDREN' || rawG === 'C') return 'C';

    // If candidate gender is empty or 'ALL', determine from their selected events
    if (cand.selectedEvents && cand.selectedEvents.length > 0) {
      for (const evNo of cand.selectedEvents) {
        const ev = events.find((e) => Number(e.Evt_No) === Number(evNo));
        const evG = (ev?.Gender || '').trim().toUpperCase();
        if (evG === 'BOYS' || evG === 'BOY' || evG === 'B') return 'B';
        if (evG === 'GIRLS' || evG === 'GIRL' || evG === 'G') return 'G';
        if (evG === 'CHILDRENS' || evG === 'CHILDREN' || evG === 'C') return 'C';
      }
    }
    return 'B'; // default fallback
  };

  // Requirement 2 Helper: format height
  const getHeightStr = (cand: Candidate): string => {
    let h = (cand.height || '').trim();
    if (!h || h === 'ALL') {
      if (cand.selectedEvents && cand.selectedEvents.length > 0) {
        for (const evNo of cand.selectedEvents) {
          const ev = events.find((e) => Number(e.Evt_No) === Number(evNo));
          if (ev?.Height && ev.Height !== 'ALL') {
            h = ev.Height;
            break;
          }
        }
      }
    }
    return h || '—';
  };

  // Auto scroll DOWN when a new candidate is enrolled such that the last item (previous entry at bottom) becomes visible
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || lastTwo.length === 0) return;

    const latestCand = lastTwo[0]; // New entry is at index 0 (top)
    const latestId = latestCand?.id || (latestCand?.chestNo ? String(latestCand.chestNo) : '');
    const latestChest = Number(latestCand?.chestNo) || 0;

    const getMaxScroll = () => Math.max(0, el.scrollHeight - el.clientHeight);

    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      prevLatestIdRef.current = latestId;
      prevLatestChestRef.current = latestChest;
      el.scrollTop = 0;
      return;
    }

    // Trigger auto-scroll down ONLY when a new candidate is enrolled
    const isNewEnrollment =
      (prevLatestIdRef.current !== null && latestId !== prevLatestIdRef.current) ||
      (prevLatestChestRef.current !== null && latestChest > prevLatestChestRef.current);

    if (isNewEnrollment && lastTwo.length > 1) {
      prevLatestIdRef.current = latestId;
      prevLatestChestRef.current = latestChest;

      // Position at top showing the new entry first
      el.scrollTop = 0;

      let animId: number;
      // Pause briefly (200ms) matching the initial still frame in the mp4 video, then auto scroll down smoothly to the last item
      const timer = setTimeout(() => {
        const startTop = 0;
        const targetTop = getMaxScroll();
        const distance = targetTop - startTop;
        if (distance <= 0) return;

        const duration = 1400; // 1.4s smooth downward scroll cadence matching mp4 video
        const startTime = performance.now();

        // Ease-in-out cubic: gentle start, smooth cruise, soft decelerating landing
        const easeInOutCubic = (t: number) => {
          return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        };

        const step = (currentTime: number) => {
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const eased = easeInOutCubic(progress);

          el.scrollTop = startTop + distance * eased;

          if (progress < 1) {
            animId = requestAnimationFrame(step);
          }
        };

        animId = requestAnimationFrame(step);
      }, 200);

      return () => {
        clearTimeout(timer);
        if (animId) cancelAnimationFrame(animId);
      };
    } else {
      prevLatestIdRef.current = latestId;
      prevLatestChestRef.current = latestChest;
    }
  }, [lastTwo]);

  if (lastTwo.length === 0) {
    return null;
  }

  return (
    <div className="w-full">
      {/* Exactly one record visible at a time (58px container with 54px cards), contains last 2 entries with mini scrollbar */}
      <div
        ref={scrollRef}
        className="mini-scrollbar h-[58px] overflow-y-auto rounded-xl border border-[#123d75] bg-[#00142e] p-0.5 shadow-inner transition-colors focus-within:border-amber-400/50"
        title="Last 2 enrolled entries. Scroll to view previous entry."
      >
        <div className="space-y-1">
          {lastTwo.map((cand, idx) => {
            const gCode = getGenderCode(cand);
            const hStr = getHeightStr(cand);
            const eventNums = (cand.selectedEvents || []).sort((a, b) => a - b).join(', ');

            return (
              <div
                key={cand.id || `${cand.chestNo}_${idx}`}
                className="h-[54px] px-2.5 py-1.5 sm:py-2 rounded-lg bg-[#002857] border border-[#174a8a] hover:border-amber-400/50 transition-all shadow-2xs flex flex-col justify-between shrink-0"
              >
                {/* Row 1: Chest & Name on left; Gender+Height, Merged Due+Amount, Edit button on right */}
                <div className="flex items-center justify-between gap-1.5 leading-none">
                  {/* Left: Chest # & Candidate Name */}
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 font-mono font-black text-[11px] shrink-0 shadow-xs">
                      #{cand.chestNo}
                    </span>
                    <span className="font-extrabold text-slate-100 text-xs truncate uppercase tracking-tight">
                      {cand.name}
                    </span>
                  </div>

                  {/* Right: Gender+Height, Merged Fee Status with Amount, Edit button */}
                  <div className="flex items-center gap-1 shrink-0">
                    {/* Requirement 2: Gender and height together in format like B (4`-2``) at gender position */}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold leading-none ${
                        gCode === 'B'
                          ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                          : gCode === 'G'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {gCode} ({hStr})
                    </span>

                    {/* Requirement 3: Merged display of Due label with amount */}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold leading-none ${
                        (cand.feeStatus || '').toUpperCase().includes('PAID')
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : (cand.feeStatus || '').toUpperCase().includes('FREE')
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {(cand.feeStatus || 'Due').toUpperCase().includes('PAID')
                        ? `Paid ₹${cand.totalFees ?? 0}`
                        : (cand.feeStatus || '').toUpperCase().includes('FREE')
                        ? 'Free'
                        : `Due ₹${cand.totalFees ?? 0}`}
                    </span>

                    {/* Edit button */}
                    {onEditCandidate && (
                      <button
                        type="button"
                        onClick={() => onEditCandidate(cand)}
                        className="p-1 rounded bg-[#003570] hover:bg-[#00448f] text-slate-200 hover:text-amber-400 transition-colors cursor-pointer"
                        title={`Edit #${cand.chestNo} ${cand.name}`}
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Row 2: Club name on left; comma-separated event numbers on right below edit button */}
                <div className="flex items-center justify-between text-[10.5px] leading-none pt-0.5">
                  {/* Left: Club Name */}
                  <div className="flex items-center gap-1 truncate max-w-[70%]">
                    <span className="text-slate-500 text-[10px]">Club:</span>
                    <span className="font-medium text-slate-300 truncate">
                      {cand.club || 'Independent'}
                    </span>
                  </div>

                  {/* Requirement 4: Event numbers with comma separated placed below edit button with right alignment */}
                  <div className="text-right shrink-0">
                    <span className="font-mono font-bold text-amber-400 text-[10.5px]">
                      {eventNums || '—'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

let hasCompletedReloadClubBlink = false;

const getEditDistance = (a: string, b: string): number => {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
};

const isFreeClubAliasOrSasthitalaAgrani = (raw: string): boolean => {
  const collapsed = raw.replace(/[^A-Za-z ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (!collapsed) return false;
  if (
    collapsed === 'SA' ||
    collapsed === 'AGRANI' ||
    collapsed === 'SASTHITALA' ||
    collapsed === 'SASTITALA' ||
    collapsed === 'SASTHITALA AGRANI' ||
    collapsed === 'SASTITALA AGRANI' ||
    collapsed === 'AGRANI SASTHITALA'
  ) {
    return true;
  }

  const words = collapsed.split(' ');
  if (words.length === 1) {
    if (collapsed.length >= 5 && getEditDistance(collapsed, 'AGRANI') <= 1) return true;
    if (collapsed.length >= 8 && getEditDistance(collapsed, 'SASTHITALA') <= 2) return true;
    return false;
  }

  if (words.length === 2) {
    if (getEditDistance(collapsed, 'SASTHITALA AGRANI') <= 3) return true;
    if (getEditDistance(words[0], 'SASTHITALA') <= 2 && getEditDistance(words[1], 'AGRANI') <= 1) return true;
    if (getEditDistance(words[0], 'AGRANI') <= 1 && getEditDistance(words[1], 'SASTHITALA') <= 2) return true;
  }

  return false;
};

const normalizeSpecialClientClubName = (raw: string): string => {
  const cleaned = raw.replace(/[^A-Za-z ]/g, '').toUpperCase();
  if (isFreeClubAliasOrSasthitalaAgrani(cleaned)) {
    return 'SASTHITALA AGRANI';
  }
  return cleaned;
};

export const CandidateEnroll: React.FC<CandidateEnrollProps> = ({
  events,
  clubs,
  settings,
  mode,
  onSaveCandidate,
  candidateToEdit,
  onCancelEdit,
  suggestedChestNo,
  candidates,
  serverCandidates = [],
  heats = [],
  results = [],
  onNavigateToCandidates,
  onSyncTrigger,
  isSyncing = false,
  isOnline = true,
  onEditCandidate,
  onDeleteCandidate,
  onCancelChest,
  onSaveClub,
  onRefreshLiveStatus,
  registerBackHandler,
}) => {
  // Client's Club Name: persisted in localStorage so mobile install & QR reopen remember it
  const [clientClubName, setClientClubName] = useState<string>(() => {
    try {
      const savedRaw = (
        localStorage.getItem('esports_client_club_name') ||
        sessionStorage.getItem('esports_client_club_name') ||
        ''
      ).trim().toUpperCase();
      const saved = savedRaw ? normalizeSpecialClientClubName(savedRaw).trim() : '';
      if (saved) {
        localStorage.setItem('esports_client_club_name', saved);
        sessionStorage.setItem('esports_client_club_name', saved);
      }
      return saved;
    } catch {
      return '';
    }
  });
  const clientClubNameRef = useRef<string>(clientClubName);
  clientClubNameRef.current = clientClubName;

  const getClubMobileValidationError = (mobile: string): string | null => {
    const trimmed = mobile.trim();
    if (!trimmed) return null;
    if (/^[0-5]/.test(trimmed)) {
      return 'Mobile number cannot start with 0, 1, 2, 3, 4, or 5.';
    }
    if (trimmed.length !== 10) {
      return 'Mobile number must be exactly 10 digits.';
    }
    return null;
  };

  // Client's Club Mobile: persisted in localStorage, strictly allows 10 digits starting with 6-9 (restricts 0-5)
  const [clientClubMobile, setClientClubMobile] = useState<string>(() => {
    try {
      const saved =
        localStorage.getItem('esports_client_club_mobile') ||
        sessionStorage.getItem('esports_client_club_mobile') ||
        '';
      const cleaned = saved.replace(/\D/g, '').replace(/^[0-5]+/, '').slice(0, 10);
      if (cleaned) {
        localStorage.setItem('esports_client_club_mobile', cleaned);
        sessionStorage.setItem('esports_client_club_mobile', cleaned);
      } else {
        localStorage.removeItem('esports_client_club_mobile');
        sessionStorage.removeItem('esports_client_club_mobile');
      }
      return cleaned;
    } catch {
      return '';
    }
  });

  const clientClubMobileRef = useRef<string>(clientClubMobile);
  clientClubMobileRef.current = clientClubMobile;

  const [clientClubMobileError, setClientClubMobileError] = useState<string | null>(() => {
    try {
      const saved =
        localStorage.getItem('esports_client_club_mobile') ||
        sessionStorage.getItem('esports_client_club_mobile') ||
        '';
      const cleaned = saved.replace(/\D/g, '').replace(/^[0-5]+/, '').slice(0, 10);
      if (cleaned && cleaned.length !== 10) {
        return 'Mobile number must be exactly 10 digits.';
      }
      return null;
    } catch {
      return null;
    }
  });

  // Client Echo ON collapsible section states:
  // Preserves the currently expanded section across navigation to Candidate Edit Window and back.
  // On first session visit: if club name exists & mobile is valid, expand Enrollment; otherwise expand Club & Mobile.
  const getInitialClientSections = (): { club: boolean; enroll: boolean } => {
    try {
      const savedClub = (
        localStorage.getItem('esports_client_club_name') ||
        sessionStorage.getItem('esports_client_club_name') ||
        ''
      ).trim();
      const savedMobile = (
        localStorage.getItem('esports_client_club_mobile') ||
        sessionStorage.getItem('esports_client_club_mobile') ||
        ''
      ).replace(/\D/g, '');
      const hasInvalidSavedMobile =
        savedMobile.length > 0 && (savedMobile.length !== 10 || /^[0-5]/.test(savedMobile));

      if (hasInvalidSavedMobile) {
        return { club: true, enroll: false };
      }

      const rememberedSection = sessionStorage.getItem('esports_client_open_section');
      if (rememberedSection === 'enroll') {
        return { club: false, enroll: true };
      }
      if (rememberedSection === 'club') {
        return { club: true, enroll: false };
      }
      if (rememberedSection === 'none') {
        return { club: false, enroll: false };
      }

      return {
        club: savedClub.length === 0,
        enroll: savedClub.length > 0,
      };
    } catch {
      return { club: true, enroll: false };
    }
  };

  const [isClubSectionExpanded, setIsClubSectionExpanded] = useState<boolean>(() => getInitialClientSections().club);
  const [isEnrollSectionExpanded, setIsEnrollSectionExpanded] = useState<boolean>(() => getInitialClientSections().enroll);
  const [shouldBlinkClubOnReload, setShouldBlinkClubOnReload] = useState<boolean>(false);
  const [blinkEnrollRowTwice, setBlinkEnrollRowTwice] = useState<boolean>(false);
  const [enrollStep, setEnrollStep] = useState<0 | 1 | 2>(0);
  const [isDirectEventSelection, setIsDirectEventSelection] = useState<boolean>(false);
  const [step2ReturnStep, setStep2ReturnStep] = useState<0 | 1>(1);

  const enrollStepRef = useRef(enrollStep);
  enrollStepRef.current = enrollStep;
  const step2ReturnStepRef = useRef<0 | 1>(step2ReturnStep);
  step2ReturnStepRef.current = step2ReturnStep;
  const isEnrollExpandedRef = useRef(isEnrollSectionExpanded);
  isEnrollExpandedRef.current = isEnrollSectionExpanded;

  const advanceEnrollStep = (nextStep: 1 | 2, fromStep?: 0 | 1) => {
    if (nextStep === 2) {
      const origin: 0 | 1 = fromStep ?? (enrollStepRef.current === 0 ? 0 : 1);
      step2ReturnStepRef.current = origin;
      setStep2ReturnStep(origin);
    }
    setEnrollStep(nextStep);
    if (typeof window !== 'undefined') {
      try {
        const st = (window.history.state || {}) as Record<string, unknown>;
        window.history.pushState(
          { ...st, __enrollWizardStep: nextStep, __exitGuard: true, __activated: true },
          '',
          window.location.href
        );
      } catch {
        // ignore history errors if sandboxed
      }
    }
  };

  useEffect(() => {
    if (mode !== 'client') return;
    try {
      const openSection = isClubSectionExpanded
        ? 'club'
        : isEnrollSectionExpanded
        ? 'enroll'
        : 'none';
      sessionStorage.setItem('esports_client_open_section', openSection);
    } catch {
      // ignore
    }
  }, [mode, isClubSectionExpanded, isEnrollSectionExpanded]);

  const autoCollapseClubTimerRef = useRef<number | null>(null);
  const postClubMinimizeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (autoCollapseClubTimerRef.current !== null) {
        window.clearTimeout(autoCollapseClubTimerRef.current);
      }
      if (postClubMinimizeTimerRef.current !== null) {
        window.clearTimeout(postClubMinimizeTimerRef.current);
      }
    };
  }, []);

  const validateClientClubMobileForLeave = (mobileOverride?: string): boolean => {
    if (mode !== 'client' || isClientEchoOff) return true;
    const mobileToCheck = typeof mobileOverride === 'string' ? mobileOverride : clientClubMobileRef.current;
    const err = getClubMobileValidationError(mobileToCheck);
    if (err) {
      setClientClubMobileError(err);
      setIsClubSectionExpanded(true);
      setIsEnrollSectionExpanded(false);
      setTimeout(() => {
        const mobileInput = document.getElementById('client-club-mobile-input') as HTMLInputElement | null;
        mobileInput?.focus();
        mobileInput?.select();
      }, 40);
      return false;
    }
    return true;
  };

  const collapseClubAndExpandEnroll = (mobileOverride?: string) => {
    if (autoCollapseClubTimerRef.current !== null) {
      window.clearTimeout(autoCollapseClubTimerRef.current);
      autoCollapseClubTimerRef.current = null;
    }
    if (postClubMinimizeTimerRef.current !== null) {
      window.clearTimeout(postClubMinimizeTimerRef.current);
      postClubMinimizeTimerRef.current = null;
    }
    commitNormalizedClientClubName();
    if (!validateClientClubMobileForLeave(mobileOverride)) {
      return;
    }
    setClientClubMobileError(null);
    setIsClubSectionExpanded(false);
    setIsEnrollSectionExpanded(false);
    setEnrollStep(0);
    setBlinkEnrollRowTwice(true);
    postClubMinimizeTimerRef.current = window.setTimeout(() => {
      postClubMinimizeTimerRef.current = null;
      setBlinkEnrollRowTwice(false);
      setEnrollStep(0);
      setIsEnrollSectionExpanded(true);
      setTimeout(() => {
        const candNameInput = document.getElementById('candidate-name') as HTMLInputElement | null;
        candNameInput?.focus();
      }, 60);
    }, 1120);
  };

  const handleClientClubMobileChange = (val: string) => {
    if (autoCollapseClubTimerRef.current !== null) {
      window.clearTimeout(autoCollapseClubTimerRef.current);
      autoCollapseClubTimerRef.current = null;
    }
    // Strictly allow only numbers, restrict leading 0-5 (only 6-9 allowed to start), and maximum 10 digits
    const digitsOnly = val.replace(/\D/g, '').slice(0, 10);
    const hadInvalidLeadingDigit = /^[0-5]/.test(digitsOnly);
    const cleaned = hadInvalidLeadingDigit
      ? digitsOnly.replace(/^[0-5]+/, '').slice(0, 10)
      : digitsOnly;

    clientClubMobileRef.current = cleaned;
    setClientClubMobile(cleaned);
    if (hadInvalidLeadingDigit) {
      setClientClubMobileError('Mobile number cannot start with 0, 1, 2, 3, 4, or 5.');
    } else if (cleaned.length > 0 && cleaned.length !== 10) {
      setClientClubMobileError('Mobile number must be exactly 10 digits.');
    } else {
      setClientClubMobileError(null);
    }

    try {
      if (cleaned) {
        localStorage.setItem('esports_client_club_mobile', cleaned);
      } else {
        localStorage.removeItem('esports_client_club_mobile');
      }
      sessionStorage.setItem('esports_client_club_mobile', cleaned);
    } catch {
      // ignore
    }
    // Auto-minimize Club & Mobile section once both Club Name and valid 10-digit Mobile are filled
    if (
      mode === 'client' &&
      cleaned.length === 10 &&
      !/^[0-5]/.test(cleaned) &&
      clientClubName.trim().length > 0 &&
      isClubSectionExpanded
    ) {
      autoCollapseClubTimerRef.current = window.setTimeout(() => {
        collapseClubAndExpandEnroll(cleaned);
      }, 180);
    }
  };

  const handleResetClientClubFields = () => {
    if (autoCollapseClubTimerRef.current !== null) {
      window.clearTimeout(autoCollapseClubTimerRef.current);
      autoCollapseClubTimerRef.current = null;
    }
    handleClientClubChange('');
    handleClientClubMobileChange('');
    setClientClubMobileError(null);
    setTimeout(() => {
      const clubInput = document.getElementById('client-club-input') as HTMLInputElement | null;
      clubInput?.focus();
    }, 30);
  };

  const [name, setName] = useState('');
  const [clubName, setClubName] = useState('');
  const [height, setHeight] = useState('');
  const [gender, setGender] = useState('');
  const [feeStatus, setFeeStatus] = useState<string>(() => {
    if (mode === 'client' && isFreeClubAliasOrSasthitalaAgrani(clientClubName)) {
      return 'Free';
    }
    return 'Due';
  });
  const [selectedEvents, setSelectedEvents] = useState<number[]>([]);
  const [keypadInput, setKeypadInput] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Effective club name for active enrollment / edit form:
  // In client mode it's clientClubName, in server mode it's clubName (or candidateToEdit club)
  const effectiveClubForEvent0 = useMemo(() => {
    if (mode === 'client') return clientClubName;
    return (clubName || candidateToEdit?.club || '').trim();
  }, [mode, clientClubName, clubName, candidateToEdit]);

  // Always disable and deselect Event #0 if current club is not in Sasthitala Agrani or Agrani or SA or Sasthitala
  useEffect(() => {
    if (!isClubAllowedForEvent0(effectiveClubForEvent0) && selectedEvents.includes(0)) {
      setSelectedEvents(prev => prev.filter(n => n !== 0));
    }
  }, [effectiveClubForEvent0, selectedEvents]);

  // Keypad focus tracker and auto-scroll anchor ref
  const isKeypadFocusedRef = React.useRef(false);
  const bottomScrollAnchorRef = React.useRef<HTMLDivElement>(null);

  // Previously enrolled clubs populated from database (for server mode auto-suggestions)
  const enrolledClubSuggestions = useMemo(() => {
    const clubSet = new Set<string>();
    // Clubs registered in DB
    clubs.forEach((c) => {
      if (c.name && c.name.trim()) clubSet.add(c.name.trim().toUpperCase());
    });
    // Candidates enrolled in DB
    candidates.forEach((cand) => {
      if (cand.club && cand.club.trim()) clubSet.add(cand.club.trim().toUpperCase());
    });
    return Array.from(clubSet).sort();
  }, [clubs, candidates]);

  // Client provisional serial number (next/upcoming running serial number for this local device across all clubs)
  const clientProvisionalChestNo = useMemo(() => {
    if (candidateToEdit) {
      return candidateToEdit.localRecordNo || candidateToEdit.chestNo || 1;
    }
    let maxSerial = 0;
    (candidates || []).forEach(c => {
      const rec = Number(c.localRecordNo);
      if (rec && rec > 0 && rec > maxSerial) {
        maxSerial = rec;
      }
      const ch = Number(c.chestNo);
      if (ch && ch > 0 && ch < 100 && ch > maxSerial) {
        maxSerial = ch;
      }
    });
    return maxSerial > 0 ? maxSerial + 1 : 1;
  }, [candidates, candidateToEdit]);

  // Auto-dismiss popup message after 3.5 seconds
  useEffect(() => {
    if (feedbackMsg) {
      const timer = setTimeout(() => {
        setFeedbackMsg(null);
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [feedbackMsg]);

  // Summary Modal State
  const [showSummaryPopup, setShowSummaryPopup] = useState(false);
  const [summaryFeeDetail, setSummaryFeeDetail] = useState<'paid' | 'due' | null>(null);
  const [activeSummaryRowPopup, setActiveSummaryRowPopup] = useState<{ key: string; placement: 'above' | 'below' } | null>(null);
  const summaryListContainerRef = useRef<HTMLDivElement | null>(null);

  // Client Club Echo OFF state: only on client's enroll page
  const isClientEchoOff = mode === 'client' && settings?.clientResponseEnabled === false;
  const isClubEchoOffRef = useRef(isClientEchoOff);
  isClubEchoOffRef.current = isClientEchoOff;

  useEffect(() => {
    if (!registerBackHandler) return;
    const handler = (): boolean => {
      if (mode !== 'client' || isClubEchoOffRef.current || !isEnrollExpandedRef.current) {
        return false;
      }
      if (enrollStepRef.current === 2) {
        const returnStep = step2ReturnStepRef.current;
        setEnrollStep(returnStep);
        if (returnStep === 0) {
          setTimeout(() => {
            const candNameInput = document.getElementById('candidate-name') as HTMLInputElement | null;
            candNameInput?.focus();
          }, 60);
        }
        return true;
      }
      if (enrollStepRef.current === 1) {
        setEnrollStep(0);
        setTimeout(() => {
          const candNameInput = document.getElementById('candidate-name') as HTMLInputElement | null;
          candNameInput?.focus();
        }, 60);
        return true;
      }
      return false;
    };
    registerBackHandler(handler);
    return () => registerBackHandler(null);
  }, [mode, registerBackHandler]);
  const [activePieModalKey, setActivePieModalKey] = useState<
    'totalCandidates' | 'hitPending' | 'hitCompleted' | 'finalPrepared' | 'resultDeclared' | 'totalClubs' | null
  >(null);
  const [isRefreshingLiveStatus, setIsRefreshingLiveStatus] = useState(false);

  const handleRefreshLiveStatus = async () => {
    if (isRefreshingLiveStatus) return;
    setIsRefreshingLiveStatus(true);
    try {
      await Promise.all([
        Promise.resolve(onRefreshLiveStatus?.()),
        new Promise((resolve) => setTimeout(resolve, 450)),
      ]);
    } finally {
      setIsRefreshingLiveStatus(false);
    }
  };

  useEffect(() => {
    if (!isClientEchoOff) {
      setActivePieModalKey(null);
    }
  }, [isClientEchoOff]);

  useEffect(() => {
    if (hasCompletedReloadClubBlink) return;
    if (
      mode !== 'client' ||
      isClientEchoOff ||
      isClubSectionExpanded ||
      !clientClubName.trim()
    ) {
      return;
    }

    let cancelled = false;
    let startTimer: number | null = null;
    let endTimer: number | null = null;

    const startBlinkSequence = () => {
      if (cancelled || hasCompletedReloadClubBlink) return;
      setShouldBlinkClubOnReload(true);
      endTimer = window.setTimeout(() => {
        if (cancelled) return;
        hasCompletedReloadClubBlink = true;
        setShouldBlinkClubOnReload(false);
      }, 2100);
    };

    const bootShell = typeof document !== 'undefined' ? document.getElementById('esports-boot-shell') : null;
    if (bootShell) {
      const waitForSplash = (attempts = 0) => {
        if (cancelled || hasCompletedReloadClubBlink) return;
        const el = document.getElementById('esports-boot-shell');
        if (!el || attempts >= 25) {
          startTimer = window.setTimeout(startBlinkSequence, 80);
        } else {
          startTimer = window.setTimeout(() => waitForSplash(attempts + 1), 100);
        }
      };
      waitForSplash();
    } else {
      startTimer = window.setTimeout(startBlinkSequence, 120);
    }

    return () => {
      cancelled = true;
      if (startTimer !== null) window.clearTimeout(startTimer);
      if (endTimer !== null) window.clearTimeout(endTimer);
    };
  }, [mode, isClientEchoOff, isClubSectionExpanded, clientClubName]);

  useEffect(() => {
    if (!activePieModalKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePieModalKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePieModalKey]);

  // Save client club name to localStorage & sessionStorage on change
  const persistClientClubAndSyncFee = (nextClub: string) => {
    clientClubNameRef.current = nextClub;
    setClientClubName(nextClub);
    try {
      const trimmed = nextClub.trim();
      if (trimmed) {
        localStorage.setItem('esports_client_club_name', trimmed);
        sessionStorage.setItem('esports_client_club_name', trimmed);
      } else {
        localStorage.removeItem('esports_client_club_name');
        sessionStorage.removeItem('esports_client_club_name');
      }
    } catch {
      // ignore
    }

    if (mode === 'client') {
      if (nextClub.trim().toUpperCase() === 'SASTHITALA AGRANI') {
        setFeeStatus('Free');
      } else {
        setFeeStatus((prev) => (prev === 'Free' ? 'Due' : prev));
      }
    }
  };

  const commitNormalizedClientClubName = (): string => {
    const current = clientClubNameRef.current;
    const normalized = normalizeSpecialClientClubName(current);
    const trimmedNormalized = normalized !== current ? normalized.trim() : normalized;
    if (trimmedNormalized !== current) {
      persistClientClubAndSyncFee(trimmedNormalized);
      return trimmedNormalized;
    }
    if (mode === 'client' && current.trim().toUpperCase() === 'SASTHITALA AGRANI') {
      setFeeStatus('Free');
    }
    return current;
  };

  const handleClientClubChange = (val: string) => {
    // Allow uninterrupted typing (letters and spaces only); misspelled/alias conversion runs only when lost focus
    const sanitized = val.replace(/[^A-Za-z ]/g, '').toUpperCase();
    persistClientClubAndSyncFee(sanitized);
  };

  // Available Heights from events
  const availableHeights = useMemo(() => {
    const set = new Set<string>();
    events.forEach(e => {
      if (e.Height && e.Height !== 'ALL') set.add(e.Height);
    });
    return Array.from(set).sort((a, b) => parseHeightToInches(a) - parseHeightToInches(b));
  }, [events]);

  // Available Genders from events
  const availableGenders = useMemo(() => {
    const set = new Set<string>();
    events.forEach(e => {
      if (e.Gender && e.Gender !== 'ALL') set.add(e.Gender);
    });
    return Array.from(set);
  }, [events]);

  // Populate when editing
  useEffect(() => {
    if (candidateToEdit) {
      setName(candidateToEdit.name || '');
      setClubName(candidateToEdit.club || '');
      if (candidateToEdit.club) {
        const rawUpperClub = candidateToEdit.club.trim().toUpperCase();
        const upperClub = mode === 'client' ? normalizeSpecialClientClubName(rawUpperClub).trim() : rawUpperClub;
        if (upperClub && upperClub !== 'SELF') {
          clientClubNameRef.current = upperClub;
          setClientClubName(upperClub);
          try {
            localStorage.setItem('esports_client_club_name', upperClub);
            sessionStorage.setItem('esports_client_club_name', upperClub);
          } catch {
            // ignore
          }
        }
      }
      setIsClubSectionExpanded(false);
      setIsEnrollSectionExpanded(true);
      setEnrollStep(0);
      setIsDirectEventSelection(false);
      setHeight(candidateToEdit.height === 'ALL' ? (mode === 'client' ? 'ALL' : '') : (candidateToEdit.height || ''));
      setGender(candidateToEdit.gender === 'ALL' ? (mode === 'client' ? 'ALL' : '') : (candidateToEdit.gender || ''));
      
      // Normalize feeStatus
      const rawStatus = candidateToEdit.feeStatus || 'Paid';
      const editClubForFree = mode === 'client'
        ? isFreeClubAliasOrSasthitalaAgrani(candidateToEdit.club || clientClubNameRef.current)
        : true;
      if (rawStatus.startsWith('Paid')) setFeeStatus('Paid');
      else if (rawStatus.startsWith('Unpaid') || rawStatus.startsWith('Due')) setFeeStatus('Due');
      else if ((rawStatus.startsWith('Exempted') || rawStatus.startsWith('Free')) && editClubForFree) setFeeStatus('Free');
      else if (mode === 'client' && (rawStatus.startsWith('Exempted') || rawStatus.startsWith('Free'))) setFeeStatus('Due');
      else setFeeStatus(rawStatus);

      const evts = candidateToEdit.selectedEvents || [];
      setSelectedEvents(evts);
      setKeypadInput(evts.join(', '));
    }
  }, [candidateToEdit]);

  // Keep keypad input in sync with selectedEvents ONLY when keypad input is not actively focused
  useEffect(() => {
    if (!isKeypadFocusedRef.current) {
      setKeypadInput(selectedEvents.join(', '));
    }
  }, [selectedEvents]);

  // Calculate total fees
  const totalFees = useMemo(() => {
    if (feeStatus === 'Free' || feeStatus === 'Exempted [E]') return 0;
    return selectedEvents.reduce((acc, evtNo) => {
      const evt = events.find(e => Number(e.Evt_No) === Number(evtNo));
      return acc + (evt ? Number(evt.Fees) || 0 : 0);
    }, 0);
  }, [selectedEvents, events, feeStatus]);

  // Format shorthand category for thumbnail: e.g. "C 3'-4'", "B 4'-2'", "C ALL"
  const getEventShorthand = (evt: SportEvent): string => {
    let gChar = 'C';
    if (evt.Gender === 'BOYS') gChar = 'B';
    else if (evt.Gender === 'GIRLS') gChar = 'G';
    else if (evt.Gender === 'ALL' || evt.Gender === 'CHILDRENS') gChar = 'C';

    const hClean = evt.Height.replace(/`/g, "'");
    return `${gChar} ${hClean}`;
  };

  // Thumbnail click handler
  const handleToggleEvent = (evt: SportEvent) => {
    const isSelected = selectedEvents.includes(evt.Evt_No);

    if (isSelected) {
      const nextSelected = selectedEvents.filter(no => no !== evt.Evt_No);
      setSelectedEvents(nextSelected);

      // Requirement: "on deselect all event thumbnails all cards must be enable and Height & gender combo to value All"
      if (nextSelected.length === 0 && (mode !== 'client' || isDirectEventSelection)) {
        setHeight('');
        setGender('');
      }
      return;
    }

    // Rule: Always disable event no 0 thumbnail where club name not in Sasthitala Agrani or Agrani or SA or Sasthitala
    if (Number(evt.Evt_No) === 0 && !isClubAllowedForEvent0(effectiveClubForEvent0)) {
      setFeedbackMsg({
        type: 'error',
        text: 'Event #0 is restricted to Sasthitala Agrani, Agrani, SA, or Sasthitala club members only.',
      });
      return;
    }

    // Server-side rule: auto-disable events whose final list (when hit required=yes) or ranking list (when hit required=no) is prepared
    const serverDisableReason = getServerEventEnrollmentDisableReason(evt, results, mode);
    if (serverDisableReason) {
      setFeedbackMsg({
        type: 'error',
        text: serverDisableReason,
      });
      return;
    }

    // Autofill gender & height if not set
    let activeGender = gender;
    let activeHeight = height;

    if (!gender && evt.Gender !== 'ALL') {
      activeGender = evt.Gender;
      setGender(evt.Gender);
    }

    if (!height && evt.Height !== 'ALL') {
      activeHeight = evt.Height;
      setHeight(evt.Height);
    }

    // Eligibility check
    const check = isEventCardEnabled(evt, activeGender, activeHeight, effectiveClubForEvent0, events);
    if (!check.enabled) {
      setFeedbackMsg({
        type: 'error',
        text: `Cannot select Event #${evt.Evt_No}: ${check.reason}`,
      });
      return;
    }

    setSelectedEvents(prev => [...prev, evt.Evt_No].sort((a, b) => a - b));
    setFeedbackMsg(null);
  };

  // Helper to check if two gender categories are compatible (e.g. BOYS vs BOYS, or with ALL)
  const isGenderCategoryCompatible = (g1: string, g2: string): boolean => {
    if (!g1 || !g2) return true;
    const u1 = g1.trim().toUpperCase();
    const u2 = g2.trim().toUpperCase();
    if (u1 === 'ALL' || u2 === 'ALL') return true;
    return u1 === u2;
  };

  // Keypad input handler (Server mode only)
  // Rule: Do not allow to enter event numbers not under the same gender category against the very first event number entered
  const handleKeypadChange = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setKeypadInput(text);
      setSelectedEvents([]);
      setGender('');
      setHeight('');
      setFeedbackMsg(null);
      return;
    }

    const endsWithDelimiter = /[,\s]$/.test(text);
    const rawTokens = text.split(/[\s,]+/).map(p => p.trim()).filter(p => p !== '');

    let firstValidEvt: SportEvent | null = null;
    const validEventNos: number[] = [];
    let rejectedMsg: string | null = null;
    let shouldPruneLastToken = false;

    let targetGender = gender;
    let targetHeight = height;

    for (let i = 0; i < rawTokens.length; i++) {
      const tok = rawTokens[i];
      const isLastToken = (i === rawTokens.length - 1);
      const isFinishedToken = !isLastToken || endsWithDelimiter;

      if (isNaN(Number(tok))) continue;
      const num = Number(tok);

      // Rule: Always disable event no 0 where club name not in Sasthitala Agrani or Agrani or SA or Sasthitala
      if (num === 0 && !isClubAllowedForEvent0(effectiveClubForEvent0)) {
        rejectedMsg = `Event #0 is not allowed! Restricted to Sasthitala Agrani / Agrani / SA / Sasthitala only.`;
        shouldPruneLastToken = isLastToken;
        continue;
      }

      const found = events.find(e => Number(e.Evt_No) === num);
      const foundServerDisableReason = found ? getServerEventEnrollmentDisableReason(found, results, mode) : null;

      if (found && foundServerDisableReason) {
        const couldBePrefixOfEnabledEvent = !isFinishedToken && events.some(
          e =>
            String(e.Evt_No).startsWith(tok) &&
            !getServerEventEnrollmentDisableReason(e, results, mode) &&
            (!firstValidEvt || isGenderCategoryCompatible(e.Gender, targetGender || firstValidEvt.Gender))
        );
        if (!couldBePrefixOfEnabledEvent) {
          rejectedMsg = foundServerDisableReason;
          shouldPruneLastToken = isLastToken;
          continue;
        }
      }

      if (!firstValidEvt) {
        if (found && !foundServerDisableReason) {
          firstValidEvt = found;
          validEventNos.push(num);
          targetGender = found.Gender;
          if (found.Gender && found.Gender !== 'ALL') {
            setGender(found.Gender);
          }
          if (found.Height && found.Height !== 'ALL' && !targetHeight) {
            targetHeight = found.Height;
            setHeight(found.Height);
          }
        }
      } else {
        const firstCategory = targetGender || firstValidEvt.Gender;

        if (found) {
          const compatible = isGenderCategoryCompatible(found.Gender, firstCategory);

          if (!compatible) {
            const couldBePrefixOfMatchingEvent = !isFinishedToken && events.some(
              e =>
                String(e.Evt_No).startsWith(tok) &&
                isGenderCategoryCompatible(e.Gender, firstCategory) &&
                !getServerEventEnrollmentDisableReason(e, results, mode)
            );

            if (!couldBePrefixOfMatchingEvent) {
              rejectedMsg = `Event #${num} (${found.Gender}) is not allowed! Must be under the same category as first event #${firstValidEvt.Evt_No} (${firstCategory}).`;
              shouldPruneLastToken = isLastToken;
              continue;
            }
          } else if (!foundServerDisableReason) {
            validEventNos.push(num);
          }
        } else {
          if (!isFinishedToken) {
            const hasPossibleMatch = events.some(
              e =>
                String(e.Evt_No).startsWith(tok) &&
                isGenderCategoryCompatible(e.Gender, firstCategory) &&
                !getServerEventEnrollmentDisableReason(e, results, mode)
            );
            if (!hasPossibleMatch) {
              rejectedMsg = `No ${firstCategory} event starts with "${tok}". Only events under the same category as #${firstValidEvt.Evt_No} (${firstCategory}) are allowed.`;
              shouldPruneLastToken = isLastToken;
              continue;
            }
          }
        }
      }
    }

    if (rejectedMsg) {
      setFeedbackMsg({ type: 'error', text: rejectedMsg });
      if (shouldPruneLastToken) {
        const prunedTokens = rawTokens.slice(0, -1);
        const newText = prunedTokens.length > 0 ? prunedTokens.join(', ') + ', ' : '';
        setKeypadInput(newText);
      } else {
        setKeypadInput(validEventNos.join(', ') + (endsWithDelimiter ? ', ' : ''));
      }
    } else {
      setKeypadInput(text);
    }

    const nextSelected = Array.from(new Set(validEventNos)).sort((a, b) => a - b);
    setSelectedEvents(nextSelected);

    if (nextSelected.length === 0 && rawTokens.length === 0) {
      setHeight('');
      setGender('');
    }
  };

  const isGenderOptionEnabledForHeight = (gOption: string, selectedHeight: string): boolean => {
    if (!selectedHeight) return true;
    const hUp = selectedHeight.trim().toUpperCase();
    const gUp = gOption.trim().toUpperCase();
    if (hUp === 'ALL') return gUp === 'ALL';
    const inches = parseHeightToInches(selectedHeight);
    if (inches >= 40 && inches <= 44) return gUp === 'CHILDRENS';
    if (inches > 44) return gUp === 'BOYS' || gUp === 'GIRLS';
    return true;
  };

  const formatClientHeightGenderTag = (h: string, g: string): string => {
    if (!h && !g && selectedEvents.length === 0) {
      return '-- · --';
    }
    const hClean = h ? h.replace(/``/g, '"').replace(/`/g, "'") : 'ALL';
    const gUp = (g || 'ALL').trim().toUpperCase();
    const gTag =
      gUp === 'CHILDRENS' || gUp === 'CHILDREN' || gUp === 'C'
        ? 'C'
        : gUp === 'BOYS' || gUp === 'B'
        ? 'B'
        : gUp === 'GIRLS' || gUp === 'G'
        ? 'G'
        : 'ALL';
    return `${hClean} · ${gTag}`;
  };

  // Height filter change: keeps already selected gender if valid for new height, else resets gender immediately
  const handleHeightChange = (newHeight: string) => {
    setIsDirectEventSelection(false);
    setHeight(newHeight);
    if (mode === 'client' && gender && !isGenderOptionEnabledForHeight(gender, newHeight)) {
      setGender('');
    }
    setSelectedEvents([]);
    setKeypadInput('');
  };

  // Gender filter change: clears selected events on changing combo as requested by user
  const handleGenderChange = (newGender: string) => {
    setIsDirectEventSelection(false);
    setGender(newGender);
    setSelectedEvents([]);
    setKeypadInput('');
  };

  // Reset form: NOTE - client's club name is strictly preserved!
  const resetForm = () => {
    setName('');
    if (mode === 'server') {
      setClubName(''); // Clear club name on server mode
    }
    // Client's club name does NOT reset
    setHeight('');
    setGender('');
    setFeeStatus(mode === 'client' && isFreeClubAliasOrSasthitalaAgrani(clientClubNameRef.current) ? 'Free' : 'Due');
    setSelectedEvents([]);
    setKeypadInput('');
    setEnrollStep(0);
    setIsDirectEventSelection(false);
    setFeedbackMsg(null);
    if (onCancelEdit) onCancelEdit();
  };

  // Submit Registration
  const handleSubmit = async (e?: React.FormEvent | React.SyntheticEvent) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    if (isSubmitting) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFeedbackMsg({ type: 'error', text: 'Candidate name is required.' });
      return;
    }

    // Ensure Duplicate candidate name is not allowed for new entry or for edit both
    const normalizedName = trimmedName.toUpperCase();
    const existingDuplicate = candidates.find(c => {
      if (candidateToEdit && (c.id === candidateToEdit.id || (candidateToEdit.chestNo && Number(c.chestNo) === Number(candidateToEdit.chestNo)))) return false;
      return (c.name || '').trim().toUpperCase() === normalizedName;
    });

    if (existingDuplicate) {
      setFeedbackMsg({
        type: 'error',
        text: `Duplicate Name! "${normalizedName}" already exists (${existingDuplicate.club || 'Independent'}). Duplicate candidate names are not allowed.`,
      });
      return;
    }

    if (mode === 'client' && !isClientEchoOff) {
      const mobileErr = getClubMobileValidationError(clientClubMobile);
      if (mobileErr) {
        setFeedbackMsg({ type: 'error', text: mobileErr });
        validateClientClubMobileForLeave();
        return;
      }
    }

    if (selectedEvents.length === 0) {
      setFeedbackMsg({ type: 'error', text: 'Please select at least one event.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const assignedChest = mode === 'client'
        ? (candidateToEdit ? (candidateToEdit.chestNo || candidateToEdit.localRecordNo || clientProvisionalChestNo) : clientProvisionalChestNo)
        : (candidateToEdit?.chestNo || suggestedChestNo);
      const assignedRecordNo = mode === 'client'
        ? (candidateToEdit ? (candidateToEdit.localRecordNo || candidateToEdit.chestNo || clientProvisionalChestNo) : clientProvisionalChestNo)
        : undefined;
      const committedClientClub = mode === 'client' ? commitNormalizedClientClubName() : clientClubName;
      const targetClub = mode === 'server'
        ? (clubName.trim().toUpperCase() || 'SELF')
        : (committedClientClub.trim().toUpperCase() || 'SELF');

      if (selectedEvents.includes(0) && !isClubAllowedForEvent0(targetClub)) {
        setFeedbackMsg({
          type: 'error',
          text: 'Event #0 is restricted to Sasthitala Agrani, Agrani, SA, or Sasthitala club members only.',
        });
        setIsSubmitting(false);
        return;
      }

      await onSaveCandidate({
        id: candidateToEdit?.id,
        chestNo: assignedChest,
        localRecordNo: assignedRecordNo,
        name: name.trim().toUpperCase(),
        club: targetClub,
        gender: gender || 'ALL',
        height: height || 'ALL',
        feeStatus,
        selectedEvents,
        totalFees,
        clubMobile: mode === 'client' ? clientClubMobile.trim() : undefined,
      });

      const isCurrentlyOffline = !isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false);
      setFeedbackMsg({
        type: 'success',
        text: candidateToEdit
          ? `Candidate "${name.toUpperCase()}" updated successfully!`
          : mode === 'client'
          ? isCurrentlyOffline
            ? `Candidate "${name.toUpperCase()}" saved locally & queued in Pending Upload (#${assignedChest}). Keep enrolling — all data will send together when online.`
            : `Candidate "${name.toUpperCase()}" saved locally (#${assignedChest}). Official chest number will generate upon Server Sync.`
          : `Candidate "${name.toUpperCase()}" enrolled with Server Chest #${assignedChest}!`,
      });

      // Reset fields: Clear club name only for server page, preserve clientClubName
      setName('');
      if (mode === 'server') {
        setClubName(''); // clear the club name value after enroll (for only at server page)
      }
      setHeight('');
      setGender('');
      setFeeStatus(mode === 'client' && isFreeClubAliasOrSasthitalaAgrani(clientClubNameRef.current) ? 'Free' : 'Due');
      setSelectedEvents([]);
      setKeypadInput('');
      setEnrollStep(0);
      setIsDirectEventSelection(false);

      // Auto-focus back to candidate name for rapid next entry
      setTimeout(() => {
        const nameInput = document.getElementById('candidate-name') as HTMLInputElement | null;
        nameInput?.focus();
        nameInput?.select();
      }, 100);
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Failed to save candidate' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Statistical Calculation for Summary Strip & Popup
  const stats = useMemo(() => {
    // Filter candidates for current club (defaulting to SELF if club name is blank in client mode)
    const effectiveStatsClub = (clientClubName.trim() || 'SELF').toUpperCase();
    const targetCandidates = mode === 'client'
      ? candidates.filter(c => (c.club || 'SELF').trim().toUpperCase() === effectiveStatsClub)
      : candidates;

    let cCount = 0;
    let bCount = 0;
    let gCount = 0;
    let totalPaid = 0;
    let totalDue = 0;
    let totalFree = 0;
    let totalAll = 0;
    let paidCount = 0;
    let paidC = 0;
    let paidB = 0;
    let paidG = 0;
    let dueCount = 0;
    let dueC = 0;
    let dueB = 0;
    let dueG = 0;
    let freeCount = 0;

    targetCandidates.forEach(c => {
      const gen = (c.gender || '').toUpperCase();
      const isBoy = gen === 'BOYS' || gen === 'B';
      const isGirl = gen === 'GIRLS' || gen === 'G';
      if (isBoy) bCount++;
      else if (isGirl) gCount++;
      else cCount++;

      const fee = Number(c.totalFees) || 0;
      totalAll += fee;

      const st = (c.feeStatus || 'Paid').toUpperCase();
      if (st.includes('UNPAID') || st.includes('DUE')) {
        totalDue += fee;
        dueCount++;
        if (isBoy) dueB++;
        else if (isGirl) dueG++;
        else dueC++;
      } else if (st.includes('EXEMPT') || st.includes('FREE')) {
        totalFree += fee;
        freeCount++;
      } else {
        totalPaid += fee;
        paidCount++;
        if (isBoy) paidB++;
        else if (isGirl) paidG++;
        else paidC++;
      }
    });

    return {
      count: targetCandidates.length,
      cCount,
      bCount,
      gCount,
      totalFees: totalAll,
      paidFees: totalPaid,
      dueFees: totalDue,
      freeFees: totalFree,
      paidCount,
      paidC,
      paidB,
      paidG,
      dueCount,
      dueC,
      dueB,
      dueG,
      freeCount,
      candidatesList: targetCandidates,
    };
  }, [candidates, clientClubName, mode]);

  // Unsynced / New records count awaiting sync to server
  const unsyncedCount = useMemo(() => {
    return candidates.filter(c => !c.synced || c.isDirty).length;
  }, [candidates]);

  // Live meet status metrics for client enroll page when club echo is paused
  const liveCandidateSummary = useMemo(() => {
    let total = 0;
    let cCount = 0;
    let bCount = 0;
    let gCount = 0;
    const pool = mode === 'client' ? serverCandidates : candidates;
    pool.forEach((c) => {
      if (c.isCancelled || c.status === 'cancelled') return;
      total++;
      const g = (c.gender || '').trim().toUpperCase();
      if (g === 'BOYS' || g === 'BOY' || g === 'B') bCount++;
      else if (g === 'GIRLS' || g === 'GIRL' || g === 'G') gCount++;
      else cCount++;
    });
    return { total, cCount, bCount, gCount };
  }, [mode, serverCandidates, candidates]);

  const liveEventStages = useMemo(() => {
    const sorted = [...events].sort((a, b) => Number(a.Evt_No) - Number(b.Evt_No));
    const hitPending = sorted
      .filter((e) => isEventHitRequired(e) && !isEventFinalListPrepared(e.Evt_No, results))
      .map((e) => Number(e.Evt_No));
    const hitCompleted = sorted
      .filter((e) => isEventHitRequired(e) && isEventFinalListPrepared(e.Evt_No, results))
      .map((e) => Number(e.Evt_No));
    const finalPrepared = sorted
      .filter((e) => isEventFinalListPrepared(e.Evt_No, results) && !isEventRankingCompleted(e.Evt_No, results))
      .map((e) => Number(e.Evt_No));
    const resultDeclared = sorted
      .filter((e) => isEventRankingCompleted(e.Evt_No, results))
      .map((e) => Number(e.Evt_No));
    return {
      hitPending,
      hitCompleted,
      finalPrepared,
      resultDeclared,
      totalEvents: sorted.length,
    };
  }, [events, results]);

  const liveClubStandings = useMemo(() => {
    const clubMap = new Map<string, {
      key: string;
      name: string;
      candidateCount: number;
      gold: number;
      silver: number;
      bronze: number;
      points: number;
    }>();

    const ensureClub = (rawName?: string | null) => {
      const trimmed = String(rawName || '').trim();
      if (isExcludedClubForRanking(trimmed)) return null;
      const key = trimmed.toUpperCase().replace(/\s+/g, ' ');
      let entry = clubMap.get(key);
      if (!entry) {
        entry = {
          key,
          name: trimmed,
          candidateCount: 0,
          gold: 0,
          silver: 0,
          bronze: 0,
          points: 0,
        };
        clubMap.set(key, entry);
      }
      return entry;
    };

    clubs.forEach((cl) => {
      ensureClub(cl.name);
    });

    const pool = mode === 'client' ? serverCandidates : candidates;
    const cancelledChestSet = new Set<number>();
    pool.forEach((c) => {
      if (c.isCancelled || c.status === 'cancelled') {
        if (Number(c.chestNo) > 0) cancelledChestSet.add(Number(c.chestNo));
        return;
      }
      const entry = ensureClub(c.club);
      if (entry) entry.candidateCount += 1;
    });

    results.forEach((res) => {
      const resCancelled = new Set((res.cancelledChestNos || []).map(Number));
      const participants = res.winners && res.winners.length > 0 ? res.winners : (res.finalists || []);
      participants.forEach((f) => {
        const ch = Number(f.chestNo);
        if (ch > 0 && (cancelledChestSet.has(ch) || resCancelled.has(ch))) return;
        const entry = ensureClub(f.club);
        if (!entry) return;
        if (f.position === 1) {
          entry.gold += 1;
          entry.points += 7;
        } else if (f.position === 2) {
          entry.silver += 1;
          entry.points += 5;
        } else if (f.position === 3) {
          entry.bronze += 1;
          entry.points += 4;
        } else if (f.position === 4) {
          entry.points += 3;
        } else if (f.position === 5) {
          entry.points += 2;
        } else if (f.position === 6) {
          entry.points += 1;
        }
      });
    });

    const list = Array.from(clubMap.values()).sort(
      (a, b) =>
        b.points - a.points ||
        b.gold - a.gold ||
        b.silver - a.silver ||
        b.bronze - a.bronze ||
        b.candidateCount - a.candidateCount ||
        a.name.localeCompare(b.name)
    );

    const topPoints = list.length > 0 ? list[0].points : 0;
    const leaders = topPoints > 0
      ? list.filter(
          (c) =>
            c.points === list[0].points &&
            c.gold === list[0].gold &&
            c.silver === list[0].silver
        )
      : [];

    return {
      totalClubs: list.length,
      clubs: list,
      leaders,
      topPoints,
    };
  }, [clubs, serverCandidates, candidates, results, mode]);

  // Expanded gender short form helper: C, B, G, All
  const getShortGenderDisplay = (cand: Candidate): string => {
    const g = (cand.gender || '').trim().toUpperCase();
    if (g === 'BOYS' || g === 'B') return 'B';
    if (g === 'GIRLS' || g === 'G') return 'G';
    if (g === 'CHILDRENS' || g === 'CHILDREN' || g === 'C') return 'C';
    if (g === 'ALL') return 'All';
    return cand.gender?.trim() || 'All';
  };

  // Events display for summary list (sorted ascending)
  const getEventsDisplay = (cand: Candidate): string => {
    if (!cand.selectedEvents || cand.selectedEvents.length === 0) return '-';
    return [...cand.selectedEvents]
      .map(Number)
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b)
      .join(', ');
  };

  return (
    <div className="max-w-6xl xl:max-w-7xl mx-auto space-y-2.5">
      {/* Card Frame: Light-Shaded Navy when expanded, Light Grey on minimized sections in Client Echo ON */}
      <div
        id="enrollment-blue-section"
        aria-disabled={isClientEchoOff || undefined}
        className={`rounded-2xl border shadow-2xl overflow-hidden text-slate-100 font-sans transition-all ${
          isClientEchoOff
            ? 'bg-[#002047] border-[#123c73] opacity-70 select-none pointer-events-none'
            : mode === 'client'
            ? (isClubSectionExpanded || isEnrollSectionExpanded)
              ? 'bg-[#0d356b] border-[#1c4d8d]'
              : 'bg-zinc-300 border-zinc-400'
            : 'bg-[#002047] border-[#123c73]'
        }`}
      >
        
        {/* FIXED / STICKY TOP SECTION: Minimized disabled strip when club echo is off; collapsible club header in client mode */}
        <div
          onClick={
            mode === 'client' && !isClientEchoOff && !isClubSectionExpanded
              ? () => {
                  hasCompletedReloadClubBlink = true;
                  setShouldBlinkClubOnReload(false);
                  setIsClubSectionExpanded(true);
                  setIsEnrollSectionExpanded(false);
                  setTimeout(() => {
                    const clubInput = document.getElementById('client-club-input') as HTMLInputElement | null;
                    clubInput?.focus();
                    clubInput?.select();
                  }, 40);
                }
              : undefined
          }
          className={`sticky top-0 z-30 backdrop-blur-md shadow-md transition-colors ${
            isClientEchoOff
              ? 'bg-[#002047]/95 px-4 sm:px-6 py-2 border-b-0'
              : mode === 'client'
              ? isClubSectionExpanded
                ? 'bg-[#0d356b]/95 px-3.5 sm:px-5 py-1.5 border-b border-[#1c4d8d]'
                : 'bg-zinc-300/95 hover:bg-zinc-200/95 px-3.5 sm:px-5 h-9 flex items-center border-b border-zinc-400/70 cursor-pointer select-none'
              : 'bg-[#002047]/95 px-4 sm:px-6 py-2.5 border-b border-[#123c73]'
          }`}
        >
          {isClientEchoOff ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span className="text-xs sm:text-sm font-extrabold text-amber-400/90 uppercase tracking-wide truncate">
                  Candidate Enrollment
                  {clientClubName.trim() ? ` • ${clientClubName.trim()}` : ''}
                </span>
              </div>
              <span className="shrink-0 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[10px] font-bold uppercase tracking-wider">
                Paused / Disabled
              </span>
            </div>
          ) : (
            <div className="w-full flex items-center justify-between gap-3">
              {/* Ask Client's Club Name and Club Mobile in client mode (auto-minimizes after fillup); server header in server mode */}
              {mode === 'client' ? (
                isClubSectionExpanded ? (
                  <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 items-start">
                    <div className="min-w-0">
                      <label htmlFor="client-club-input" className="block text-xs font-black text-amber-400 tracking-normal mb-0.5 truncate">
                        আপনার ক্লাব/সংস্থার নাম
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="client-club-input"
                          type="text"
                          disabled={isClientEchoOff}
                          value={clientClubName}
                          onChange={(e) => handleClientClubChange(e.target.value)}
                          onBlur={() => commitNormalizedClientClubName()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const latestClub = commitNormalizedClientClubName();
                              if (
                                latestClub.trim().length > 0 &&
                                clientClubMobile.trim().length === 10 &&
                                !/^[0-5]/.test(clientClubMobile.trim())
                              ) {
                                collapseClubAndExpandEnroll();
                              } else {
                                const mobileInput = document.getElementById('client-club-mobile-input') as HTMLInputElement | null;
                                if (mobileInput) {
                                  mobileInput.focus();
                                  mobileInput.select();
                                }
                              }
                            }
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[#001736] border border-amber-400/80 text-amber-400 font-extrabold uppercase text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-amber-400/40 transition-all shadow-inner"
                        />
                        <button
                          type="button"
                          id="btn-reset-client-club"
                          onClick={handleResetClientClubFields}
                          aria-label="Reset club name and mobile"
                          title="Reset Club Name & Mobile"
                          className="w-7 h-7 flex items-center justify-center rounded-lg bg-[#002c61] hover:bg-[#003a7d] text-amber-400 border border-[#194a8a] active:scale-95 transition-all cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="client-club-mobile-input" className="block text-xs font-black text-amber-400 tracking-normal mb-0.5 truncate">
                        ক্লাব/সংস্থার একটি মোবাইল নং
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="client-club-mobile-input"
                          type="tel"
                          inputMode="numeric"
                          pattern="[6-9][0-9]{9}"
                          disabled={isClientEchoOff}
                          value={clientClubMobile}
                          onChange={(e) => handleClientClubMobileChange(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (!validateClientClubMobileForLeave()) {
                                return;
                              }
                              if (clientClubMobileRef.current.trim().length === 10 || clientClubMobileRef.current.trim().length === 0) {
                                collapseClubAndExpandEnroll();
                              }
                            }
                          }}
                          minLength={10}
                          maxLength={10}
                          aria-invalid={Boolean(clientClubMobileError)}
                          className={`flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[#001736] border text-amber-400 font-extrabold text-xs sm:text-sm focus:outline-hidden focus:ring-2 transition-all shadow-inner ${
                            clientClubMobileError
                              ? 'border-rose-400 focus:ring-rose-400/40'
                              : 'border-amber-400/80 focus:ring-amber-400/40'
                          }`}
                        />
                        <button
                          type="button"
                          id="btn-minimize-client-club"
                          onClick={() => collapseClubAndExpandEnroll()}
                          aria-label="Minimize club details"
                          title="Minimize"
                          className="w-7 h-7 flex items-center justify-center rounded-lg bg-[#002c61] hover:bg-[#003a7d] text-amber-400 border border-[#194a8a] active:scale-95 transition-all cursor-pointer shrink-0"
                        >
                          <ChevronUp className="w-4 h-4" />
                        </button>
                      </div>
                      {clientClubMobileError && (
                        <p id="client-club-mobile-error" className="mt-1 text-[11px] font-bold text-rose-300 leading-tight">
                          {clientClubMobileError}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Building2 className="w-3.5 h-3.5 text-[#0d356b] shrink-0" />
                      {clientClubName.trim() ? (
                        <span
                          onAnimationEnd={() => {
                            hasCompletedReloadClubBlink = true;
                            setShouldBlinkClubOnReload(false);
                          }}
                          className={`text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide truncate ${
                            shouldBlinkClubOnReload ? 'animate-club-reload-blink-thrice' : ''
                          }`}
                        >
                          {clientClubName.trim()}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-slate-600 italic truncate">
                          Enter Club Name
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      id="btn-edit-client-club"
                      onClick={(e) => {
                        e.stopPropagation();
                        hasCompletedReloadClubBlink = true;
                        setShouldBlinkClubOnReload(false);
                        setIsClubSectionExpanded(true);
                        setIsEnrollSectionExpanded(false);
                        setTimeout(() => {
                          const clubInput = document.getElementById('client-club-input') as HTMLInputElement | null;
                          clubInput?.focus();
                          clubInput?.select();
                        }, 40);
                      }}
                      aria-label="Edit club name and mobile"
                      title="Edit Club Name & Mobile"
                      className="w-6 h-6 flex items-center justify-center rounded-md bg-zinc-200 hover:bg-zinc-100 text-[#0d356b] border border-zinc-400 active:scale-95 transition-all cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              ) : (
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-amber-400 truncate">
                      {settings.ordinalTitle || '47th Annual Sports Meet 2026'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-300/80 font-medium mt-0.5">
                    Official Candidate Enrollment & Direct Registry
                  </p>
                </div>
              )}

              {/* Right: Actions */}
              {candidateToEdit && (
                <div className="shrink-0 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      resetForm();
                    }}
                    className="px-2.5 py-1.5 text-xs font-semibold text-slate-200 bg-[#002c61] hover:bg-[#003a7d] rounded-xl transition-colors flex items-center gap-1 border border-[#194a8a] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Cancel</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Client Echo ON: Button header bar for Enrollment Section (same caption, look, size, position with '+' icon on the right) */}
        {mode === 'client' && !isClientEchoOff && (
          <button
            type="button"
            id="btn-toggle-client-enroll-section"
            onClick={() => {
              commitNormalizedClientClubName();
              if (!validateClientClubMobileForLeave()) {
                return;
              }
              if (postClubMinimizeTimerRef.current !== null) {
                window.clearTimeout(postClubMinimizeTimerRef.current);
                postClubMinimizeTimerRef.current = null;
              }
              setBlinkEnrollRowTwice(false);
              setIsClubSectionExpanded(false);
              setEnrollStep(0);
              setIsEnrollSectionExpanded(true);
              setTimeout(() => {
                const candNameInput = document.getElementById('candidate-name') as HTMLInputElement | null;
                candNameInput?.focus();
              }, 60);
            }}
            aria-expanded={isEnrollSectionExpanded}
            aria-label="Open candidate enrollment"
            className={`w-full h-9 px-3.5 sm:px-5 flex items-center justify-between gap-2 transition-colors cursor-pointer select-none ${
              isEnrollSectionExpanded
                ? 'bg-sky-200 hover:bg-sky-100 border-b border-sky-300'
                : 'bg-zinc-300 hover:bg-zinc-200 border-b border-zinc-400/70'
            } ${blinkEnrollRowTwice ? 'animate-enroll-row-blink-twice' : ''}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus className="w-3.5 h-3.5 shrink-0 text-[#0d356b]" />
              <span className={`text-xs sm:text-sm font-bold truncate ${isEnrollSectionExpanded ? 'text-[#0d356b]' : 'text-slate-900'}`}>
                {isEnrollSectionExpanded ? 'Candidate Enrollment' : 'প্রতিযোগীর নাম নথিভুক্ত করুন'}
              </span>
            </div>
            <span
              aria-hidden="true"
              className={`w-6 h-6 flex items-center justify-center rounded-md active:scale-95 transition-all shrink-0 ${
                isEnrollSectionExpanded
                  ? 'bg-[#0d356b] text-amber-400 border border-[#194a8a]'
                  : 'bg-zinc-200 text-[#0d356b] border border-zinc-400'
              }`}
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
            </span>
          </button>
        )}

        {/* Content Container: Collapsed when club echo is off, or in client mode when minimized */}
        {!isClientEchoOff && (mode !== 'client' || isEnrollSectionExpanded) && (
        <div className={mode === 'client' ? 'px-3 pt-2 pb-0 sm:px-4 sm:pt-2.5 sm:pb-0 bg-[#0d356b]' : 'p-3 sm:p-4 lg:p-4'}>
          
          {/* Form */}
          <form onSubmit={handleSubmit}>
            {mode === 'client' ? (
              (() => {
                const hasCandidateName = name.trim().length > 0;
                const isBothAllSelected =
                  height.trim().toUpperCase() === 'ALL' &&
                  gender.trim().toUpperCase() === 'ALL';
                const isStep1ComboValid =
                  height !== '' &&
                  gender !== '' &&
                  (isBothAllSelected || hasExactMasterCombination(height, gender, events));
                const canBlinkRightOnStep0 = enrollStep === 0 && hasCandidateName;
                const canBlinkRightOnStep1 = enrollStep === 1 && isStep1ComboValid;
                const isRightArrowDisabled =
                  enrollStep === 2 ||
                  (enrollStep === 0 && !hasCandidateName) ||
                  (enrollStep === 1 && !isStep1ComboValid);
                const isRightArrowBlinking = canBlinkRightOnStep0 || canBlinkRightOnStep1;

                const hasSpecificFilter = Boolean(
                  (height && height !== 'ALL') || (gender && gender !== 'ALL')
                );
                const hasValidCombo =
                  !hasSpecificFilter || hasExactMasterCombination(height, gender, events);
                const clientStepEvents = isDirectEventSelection
                  ? events
                  : isBothAllSelected
                  ? events.filter((evt) => isDirectEvent(evt))
                  : hasSpecificFilter
                  ? hasValidCombo
                    ? events.filter((evt) =>
                        isEventCardEnabled(evt, gender, height, effectiveClubForEvent0, events).enabled
                      )
                    : []
                  : events;

                const handleNextStep = () => {
                  if (enrollStep === 0) {
                    if (!hasCandidateName) return;
                    advanceEnrollStep(1);
                  } else if (enrollStep === 1) {
                    if (!isStep1ComboValid) return;
                    setIsDirectEventSelection(false);
                    advanceEnrollStep(2, 1);
                  }
                };

                const handlePrevStep = () => {
                  if (enrollStep === 2) {
                    const returnStep = step2ReturnStepRef.current;
                    setEnrollStep(returnStep);
                    if (returnStep === 0) {
                      setTimeout(() => {
                        const candNameInput = document.getElementById('candidate-name') as HTMLInputElement | null;
                        candNameInput?.focus();
                      }, 60);
                    }
                  } else if (enrollStep === 1) {
                    setEnrollStep(0);
                    setTimeout(() => {
                      const candNameInput = document.getElementById('candidate-name') as HTMLInputElement | null;
                      candNameInput?.focus();
                    }, 60);
                  }
                };

                return (
                  <div className="space-y-1.5">

                    {/* STEP 0: Moderate Zoom-In Fade ONLY Candidate Name box, label & serial number */}
                    {enrollStep === 0 && (
                      <div key="client-step-0" className="animate-zoom-in-fade pt-0.5 space-y-1.5">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label htmlFor="candidate-name" className="block text-xs font-bold text-slate-100">
                              প্রতিযোগীর নাম (ইংরাজীতে) <span className="text-amber-400">*</span>
                            </label>
                            <span className="text-[11px] font-mono font-bold text-amber-400 bg-[#001736] px-2 py-0 rounded-md border border-amber-400/40 leading-tight">
                              #{candidateToEdit ? candidateToEdit.chestNo : clientProvisionalChestNo}
                            </span>
                          </div>
                          <input
                            id="candidate-name"
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value.replace(/[^A-Za-z ]/g, ''))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (name.trim()) {
                                  advanceEnrollStep(1);
                                }
                              }
                            }}
                            className="w-full px-3.5 py-2 rounded-xl bg-[#001736] border border-amber-400/70 text-white text-xs sm:text-sm font-semibold uppercase focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all shadow-inner"
                          />
                        </div>

                        {/* Duplicate unbold transparent centered "Skip to events->" link */}
                        <div className="w-full flex justify-center pt-0.5">
                          <button
                            type="button"
                            id="btn-skip-to-events-step0"
                            aria-disabled={!hasCandidateName}
                            onClick={() => {
                              if (!name.trim()) {
                                if (name.length > 0) {
                                  setName('');
                                }
                                setFeedbackMsg({
                                  type: 'error',
                                  text: 'Please enter candidate name before skipping to events.',
                                });
                                setTimeout(() => {
                                  const candNameInput = document.getElementById('candidate-name') as HTMLInputElement | null;
                                  candNameInput?.focus();
                                }, 20);
                                return;
                              }
                              setHeight('');
                              setGender('');
                              setSelectedEvents([]);
                              setKeypadInput('');
                              setIsDirectEventSelection(true);
                              advanceEnrollStep(2, 0);
                            }}
                            className={`bg-transparent hover:bg-transparent px-3 py-0.5 text-xs font-normal underline-offset-4 tracking-wide transition-colors ${
                              hasCandidateName
                                ? 'text-amber-300 hover:text-amber-200 hover:underline cursor-pointer animate-skip-events-blink'
                                : 'text-amber-300/45 cursor-not-allowed'
                            }`}
                          >
                            Skip to events-&gt;
                          </button>
                        </div>
                      </div>
                    )}

                    {/* STEP 1: Entered Candidate Name above Height & Gender in one line + unbold transparent "Skip to events->" centered */}
                    {enrollStep === 1 && (
                      <div key="client-step-1" className="animate-zoom-in-fade space-y-2">
                        {/* Above line: Entered candidate name (minimized compact height) */}
                        <div className="flex items-center justify-between gap-2 pb-0.5 border-b border-[#1c4d8d]/70 leading-tight">
                          <span className="text-xs font-black text-amber-300 uppercase tracking-wide truncate leading-tight">
                            {name.trim()}
                          </span>
                          <span className="text-[10.5px] font-mono font-bold text-amber-400 bg-[#001736] px-1.5 py-0 rounded border border-amber-400/40 shrink-0 leading-tight">
                            #{candidateToEdit ? candidateToEdit.chestNo : clientProvisionalChestNo}
                          </span>
                        </div>

                        {/* Height & Gender combos centered with intelligent cross-filtering in ONE line */}
                        <div className="flex flex-nowrap items-center justify-center gap-2 sm:gap-4">
                          {/* Height */}
                          <div className="flex items-center gap-1.5 min-w-0">
                            <label htmlFor="height-select" className="text-xs font-bold text-slate-100 whitespace-nowrap shrink-0">
                              উচ্চতা
                            </label>
                            <div className="relative shrink-0">
                              <select
                                id="height-select"
                                value={height}
                                onChange={(e) => handleHeightChange(e.target.value)}
                                className="w-auto max-w-[115px] pl-2.5 pr-6 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-amber-400/80 text-white text-xs sm:text-sm font-semibold focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all cursor-pointer appearance-none shadow-inner"
                              >
                                <option value="">-- Select --</option>
                                <option value="ALL">
                                  ALL
                                </option>
                                {availableHeights.map((h) => (
                                  <option key={h} value={h}>
                                    {h}
                                  </option>
                                ))}
                              </select>
                              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-300">
                                <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 20 20">
                                  <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                                </svg>
                              </div>
                            </div>
                          </div>

                          {/* Gender */}
                          <div className="flex items-center gap-1.5 min-w-0">
                            <label htmlFor="gender-select" className="text-xs font-bold text-slate-100 whitespace-nowrap shrink-0">
                              লিঙ্গ
                            </label>
                            <div className="relative shrink-0">
                              <select
                                id="gender-select"
                                value={gender}
                                onChange={(e) => handleGenderChange(e.target.value)}
                                className="w-auto max-w-[125px] pl-2.5 pr-6 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-amber-400/80 text-white text-xs sm:text-sm font-semibold focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all cursor-pointer appearance-none shadow-inner"
                              >
                                <option value="">-- Select --</option>
                                <option
                                  value="ALL"
                                  disabled={!isGenderOptionEnabledForHeight('ALL', height)}
                                >
                                  ALL
                                </option>
                                {availableGenders.map((g) => (
                                  <option
                                    key={g}
                                    value={g}
                                    disabled={!isGenderOptionEnabledForHeight(g, height)}
                                  >
                                    {g}
                                  </option>
                                ))}
                              </select>
                              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-300">
                                <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 20 20">
                                  <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                                </svg>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Unbold transparent centered "Skip to events->" link */}
                        <div className="w-full flex justify-center pt-0.5">
                          <button
                            type="button"
                            id="btn-skip-to-events"
                            onClick={() => {
                              setHeight('');
                              setGender('');
                              setSelectedEvents([]);
                              setKeypadInput('');
                              setIsDirectEventSelection(true);
                              advanceEnrollStep(2, 1);
                            }}
                            className="bg-transparent hover:bg-transparent px-3 py-0.5 text-xs font-normal text-amber-300 hover:text-amber-200 underline-offset-4 hover:underline tracking-wide transition-colors cursor-pointer animate-skip-events-blink"
                          >
                            Skip to events-&gt;
                          </button>
                        </div>
                      </div>
                    )}

                    {/* STEP 2: Scrolled Event Cards Screen based on chosen Height & Gender + Fee row */}
                    {enrollStep === 2 && (
                      <div key="client-step-2" className="animate-step-slide-right space-y-2">
                        {/* Candidate + formatted C/B/G & Height tag (minimized compact height) */}
                        <div className="flex items-center justify-between gap-2 pb-0.5 border-b border-[#1c4d8d]/70 leading-tight">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[10.5px] font-mono font-bold text-amber-400 bg-[#001736] px-1.5 py-0 rounded border border-amber-400/40 shrink-0 leading-tight">
                              #{candidateToEdit ? candidateToEdit.chestNo : clientProvisionalChestNo}
                            </span>
                            <span className="text-xs font-black text-white uppercase truncate leading-tight">
                              {name.trim()}
                            </span>
                          </div>
                          <span className="text-[10px] sm:text-[11px] font-bold text-amber-300 bg-[#001736] px-2 py-0 rounded border border-[#194a8a] shrink-0 leading-tight">
                            {formatClientHeightGenderTag(height, gender)}
                          </span>
                        </div>

                        {/* Respective Event Cards */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-xs font-bold text-slate-200 leading-snug">
                              পছন্দের ইভেন্টগুলি ক্লিক করে করে বেছে নিন <span className="text-amber-400">*</span>
                            </label>
                            {selectedEvents.length > 0 && (
                              <button
                                type="button"
                                id="btn-clear-selected-events-client"
                                aria-label="Clear selected events"
                                title="Clear selected events"
                                onClick={() => {
                                  setSelectedEvents([]);
                                  if (isDirectEventSelection) {
                                    setHeight('');
                                    setGender('');
                                  }
                                }}
                                className="px-1 py-0.5 bg-transparent hover:bg-transparent border-0 text-xs text-amber-400 hover:text-amber-300 font-normal leading-none cursor-pointer transition-colors"
                              >
                                X
                              </button>
                            )}
                          </div>

                          {clientStepEvents.length === 0 ? (
                            <div className="p-3 rounded-xl bg-[#001736] border border-[#194a8a] text-center space-y-2">
                              <p className="text-xs font-semibold text-amber-300">
                                Selected Height ({height || 'ALL'}) &amp; Gender ({gender || 'ALL'}) combination has no matching events.
                              </p>
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEnrollStep(1)}
                                  className="px-2.5 py-1 rounded-lg bg-[#002c61] hover:bg-[#003a7d] text-white text-[11px] font-bold border border-[#194a8a] cursor-pointer"
                                >
                                  &larr; Change Height / Gender
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHeight('ALL');
                                    setGender('ALL');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold cursor-pointer"
                                >
                                  Show All Events
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-1.5 overflow-visible max-h-none h-auto">
                              {clientStepEvents.map((evt) => {
                                const isSelected = selectedEvents.includes(evt.Evt_No);
                                const eligibility = isEventCardEnabled(evt, gender, height, effectiveClubForEvent0, events);
                                const serverDisableReason = getServerEventEnrollmentDisableReason(evt, results, mode);
                                const isEnabled = eligibility.enabled && !serverDisableReason;
                                const disabledReason = serverDisableReason || eligibility.reason;
                                const isEvt0Restricted = Number(evt.Evt_No) === 0 && !isClubAllowedForEvent0(effectiveClubForEvent0);

                                return (
                                  <div
                                    key={evt.Evt_No}
                                    id={`thumb-event-${evt.Evt_No}`}
                                    data-event-no={evt.Evt_No}
                                    role="button"
                                    tabIndex={isEnabled ? 0 : -1}
                                    aria-disabled={!isEnabled}
                                    aria-pressed={isSelected}
                                    title={!isEnabled ? disabledReason : undefined}
                                    onClick={(e) => {
                                      if (!isEnabled) return;
                                      e.currentTarget.blur();
                                      handleToggleEvent(evt);
                                    }}
                                    onKeyDown={(e) => {
                                      if (!isEnabled) return;
                                      if (e.key === ' ' || e.key === 'Spacebar') {
                                        e.preventDefault();
                                        handleToggleEvent(evt);
                                      } else if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (!isSelected) {
                                          handleToggleEvent(evt);
                                        }
                                        const feeSelect = document.getElementById('fee-status-select') as HTMLSelectElement | null;
                                        feeSelect?.focus();
                                      }
                                    }}
                                    className={`rounded-lg p-1.5 sm:p-2 transition-all select-none flex flex-col justify-between min-h-[48px] sm:min-h-[52px] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#002047] ${
                                      isSelected
                                        ? 'bg-amber-950/65 border-2 border-amber-400 shadow-md cursor-pointer'
                                        : isEnabled
                                        ? 'bg-[#001736] border border-[#133d73] hover:border-[#245ea8] hover:bg-[#002a5c] cursor-pointer'
                                        : 'bg-[#00122b] border border-[#0a2345] opacity-30 cursor-not-allowed pointer-events-none'
                                    }`}
                                  >
                                    <div className="flex items-center gap-1 overflow-hidden">
                                      <span className="text-amber-400 font-extrabold font-mono text-[11px] shrink-0">
                                        #{evt.Evt_No}
                                      </span>
                                      <span className="text-white font-bold text-[11px] uppercase tracking-tight truncate">
                                        {evt.Evt_Name}
                                      </span>
                                      {isEvt0Restricted && (
                                        <span className="text-[8px] sm:text-[9px] font-black uppercase px-1 py-0.2 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/40 tracking-wider font-mono shrink-0 ml-auto" title="Restricted to Sasthitala Agrani / Agrani / SA / Sasthitala">
                                          SA ONLY
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center justify-between text-[10px] font-semibold mt-0.5 pt-0.5 border-t border-[#10386b]">
                                      <span className="text-slate-300 font-mono truncate">
                                        {getEventShorthand(evt)}
                                      </span>
                                      <span className="text-amber-400 font-mono font-bold shrink-0">
                                        {settings.currencySymbol || '₹'}{Number(evt.Fees ?? 0).toFixed(0)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                              {selectedEvents.length > 0 && (() => {
                                const evCount = clientStepEvents.length;
                                const baseSpanClass = evCount % 2 === 0 ? 'col-span-2' : 'col-span-1 self-end';
                                const smSpanClass =
                                  evCount % 3 === 0
                                    ? 'sm:col-span-3 sm:self-auto'
                                    : evCount % 3 === 1
                                    ? 'sm:col-span-2 sm:self-end'
                                    : 'sm:col-span-1 sm:self-end';
                                const mdSpanClass =
                                  evCount % 4 === 0
                                    ? 'md:col-span-4 md:self-auto'
                                    : evCount % 4 === 1
                                    ? 'md:col-span-3 md:self-end'
                                    : evCount % 4 === 2
                                    ? 'md:col-span-2 md:self-end'
                                    : 'md:col-span-1 md:self-end';
                                return (
                                  <div
                                    id="client-selected-events-summary"
                                    className={`${baseSpanClass} ${smSpanClass} ${mdSpanClass} text-xs font-normal text-amber-200 leading-tight text-right pb-0.5`}
                                  >
                                    Selected Events: {selectedEvents.join(', ')}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>

                        {/* Fee Status, Fee & Reset */}
                        <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2.5 pt-0.5">
                          <div className="flex items-center gap-1 shrink-0">
                            <label htmlFor="fee-status-select" className="text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0">
                              Fee Status
                            </label>
                            <div className="relative shrink-0">
                              <select
                                id="fee-status-select"
                                value={feeStatus}
                                onChange={(e) => setFeeStatus(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSubmit(e);
                                  }
                                }}
                                className="w-auto pl-2 pr-5 sm:pl-2.5 sm:pr-6 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-amber-400/80 text-white text-xs sm:text-sm font-bold focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all cursor-pointer appearance-none shadow-inner"
                              >
                                <option value="Due">Due</option>
                                <option value="Paid">Paid</option>
                                {(isFreeClubAliasOrSasthitalaAgrani(clientClubName) || feeStatus === 'Free') && (
                                  <option value="Free">Free</option>
                                )}
                              </select>
                              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-300">
                                <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" viewBox="0 0 20 20">
                                  <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                                </svg>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 flex-1 min-w-0 sm:flex-initial">
                            <label className="text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0">
                              Fee
                            </label>
                            <div className="w-full sm:w-auto min-w-[54px] px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-[#194a8a] text-amber-400 font-mono font-bold text-xs sm:text-sm flex items-center justify-center shadow-inner whitespace-nowrap">
                              <span>{settings.currencySymbol || '₹'}{totalFees.toFixed(2)}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            id="btn-reset-form-client"
                            onClick={resetForm}
                            aria-label="Reset form"
                            className="shrink-0 rounded-xl bg-[#002c61] hover:bg-[#003a7d] active:scale-95 text-slate-100 border border-[#194a8a] flex items-center justify-center transition-all cursor-pointer shadow-inner px-2.5 sm:px-3 py-1.5 sm:py-2 gap-1 text-xs sm:text-sm font-semibold"
                            title="Reset fields (Client club name is preserved)"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Reset</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Left & Right small arrow scrolling navigation bar at bottom of scrolling section */}
                    <div className="-mx-3 sm:-mx-4 px-3 sm:px-4 py-0.5 bg-sky-100 border-t border-sky-300 flex items-center justify-between gap-2 leading-none">
                      {enrollStep > 0 ? (
                        <button
                          type="button"
                          id="btn-enroll-step-prev"
                          onClick={handlePrevStep}
                          aria-label="Previous step"
                          title="Previous"
                          className="w-7 h-7 flex items-center justify-center rounded-lg bg-[#0d356b] hover:bg-[#08264d] text-amber-400 border border-[#194a8a] active:scale-95 transition-all cursor-pointer shrink-0"
                        >
                          <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                        </button>
                      ) : (
                        <div className="w-7 h-7 shrink-0" aria-hidden="true" />
                      )}

                      <div className="flex items-center gap-1.5" aria-hidden="true">
                        {[0, 1, 2].map((stepIdx) => (
                          <span
                            key={stepIdx}
                            className={`h-1.5 rounded-full transition-all ${
                              enrollStep === stepIdx
                                ? 'w-5 bg-[#0d356b]'
                                : enrollStep > stepIdx
                                ? 'w-1.5 bg-sky-600'
                                : 'w-1.5 bg-sky-300'
                            }`}
                          />
                        ))}
                      </div>

                      {enrollStep < 2 ? (
                        <button
                          type="button"
                          id="btn-enroll-step-next"
                          disabled={isRightArrowDisabled}
                          onClick={handleNextStep}
                          aria-label="Next step"
                          title={
                            enrollStep === 0 && !hasCandidateName
                              ? 'Enter candidate name first'
                              : enrollStep === 1 && !isStep1ComboValid
                              ? 'Select valid height and gender first'
                              : 'Next'
                          }
                          className={`w-7 h-7 flex items-center justify-center rounded-lg bg-[#0d356b] hover:bg-[#08264d] text-amber-400 border border-[#194a8a] active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer shrink-0 ${
                            isRightArrowBlinking ? 'animate-arrow-ready-blink ring-2 ring-amber-400/70' : ''
                          }`}
                        >
                          <ChevronRight className="w-4 h-4 stroke-[2.5]" />
                        </button>
                      ) : (
                        <div className="w-7 h-7 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                );
              })()
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 md:gap-4 lg:gap-5 items-stretch">

              {/* ========================================================================= */}
              {/* GROUP 1 (LEFT COLUMN): Candidate Name, Club Name, Height, Gender TOGETHER */}
              {/* Also houses Summary strip and Action buttons on desktop & Tab              */}
              {/* ========================================================================= */}
              <div className="md:col-span-5 flex flex-col justify-between space-y-2.5">
                
                {/* FIELD 1: Candidate Name * */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="candidate-name" className="block text-xs font-bold text-slate-100">
                      Candidate Name <span className="text-amber-400">*</span>
                    </label>
                    <span className="text-[11px] font-mono font-bold text-amber-400 bg-[#001736] px-2 py-0.5 rounded-lg border border-amber-400/40">
                      Chest No. #{candidateToEdit ? candidateToEdit.chestNo : suggestedChestNo}
                    </span>
                  </div>
                  <input
                    id="candidate-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clubInput = document.getElementById('candidate-club-input') as HTMLInputElement | null;
                        clubInput?.focus();
                        clubInput?.select();
                      }
                    }}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#001736] border border-amber-400/70 text-white text-xs sm:text-sm font-semibold uppercase focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all shadow-inner"
                  />
                </div>

                {/* FIELD 2: Club Name */}
                <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="candidate-club-input" className="block text-xs font-bold text-slate-100">
                        Club Name <span className="text-slate-300/80 font-normal text-[11px]">(Leave blank for "SELF")</span>
                      </label>
                    </div>
                    <input
                      id="candidate-club-input"
                      type="text"
                      list="enrolled-clubs-datalist"
                      value={clubName}
                      onChange={(e) => setClubName(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const keypadInputEl = document.getElementById('server-keypad') as HTMLInputElement | null;
                          if (keypadInputEl) {
                            keypadInputEl.focus();
                            keypadInputEl.select();
                          } else {
                            const feeSelect = document.getElementById('fee-status-select') as HTMLSelectElement | null;
                            feeSelect?.focus();
                          }
                        }
                      }}
                      className="w-full px-3.5 py-2 rounded-xl bg-[#001736] border border-amber-400/70 text-white text-xs sm:text-sm font-semibold uppercase focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all shadow-inner"
                    />
                    <datalist id="enrolled-clubs-datalist">
                      {enrolledClubSuggestions.map((cName) => (
                        <option key={cName} value={cName} />
                      ))}
                    </datalist>
                  </div>

                {/* FIELD 3 & 4: Height & Gender */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {/* Height */}
                    <div>
                      <label htmlFor="height-select" className="block text-xs font-bold text-slate-100 mb-1">
                        Height
                      </label>
                      <div className="relative">
                        <select
                          id="height-select"
                          value={height}
                          onChange={(e) => handleHeightChange(e.target.value)}
                          className="w-full px-3 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-amber-400/80 text-white text-xs sm:text-sm font-semibold focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all cursor-pointer appearance-none pr-7 shadow-inner"
                        >
                          <option value="">ALL (Auto)</option>
                          {availableHeights.map(h => (
                            <option key={h} value={h}>{h}</option>
                          ))}
                        </select>
                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-300">
                          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 20 20">
                            <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                          </svg>
                        </div>
                      </div>
                    </div>

                    {/* Gender */}
                    <div>
                      <label htmlFor="gender-select" className="block text-xs font-bold text-slate-100 mb-1">
                        Gender
                      </label>
                      <div className="relative">
                        <select
                          id="gender-select"
                          value={gender}
                          onChange={(e) => handleGenderChange(e.target.value)}
                          className="w-full px-3 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-amber-400/80 text-white text-xs sm:text-sm font-semibold focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all cursor-pointer appearance-none pr-7 shadow-inner"
                        >
                          <option value="">ALL (Auto)</option>
                          {availableGenders.map(g => (
                            <option key={g} value={g}>{g}</option>
                          ))}
                        </select>
                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-300">
                          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 20 20">
                            <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                          </svg>
                        </div>
                      </div>
                    </div>
                  </div>

                {/* DESKTOP & TAB PLACEMENT */}
                <div className="hidden md:flex flex-col flex-1 justify-between pt-1">
                  <div className="space-y-2.5">
                    {/* Summary Strip & Reset Button */}
                    <div className="relative">
                    <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#001736] border border-[#123c73] shadow-inner min-h-[42px]">
                      <button
                        type="button"
                        id="btn-open-summary-popup"
                        onClick={() => setShowSummaryPopup(true)}
                        className="flex-1 text-left text-xs font-bold text-slate-100 hover:text-amber-400 transition-colors cursor-pointer truncate"
                        title="Click to view detailed Accounts & Registration Summary"
                      >
                        ({stats.count} Reg (C:{stats.cCount}/B:{stats.bCount}/G:{stats.gCount}) | ₹{stats.totalFees} (P:₹{stats.paidFees}/D:₹{stats.dueFees}))
                      </button>
                    </div>

                    {/* Feedback Popup Overlay */}
                    {feedbackMsg && (
                      <div
                        role="alert"
                        className={`absolute inset-0 z-30 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs font-bold shadow-2xl transition-all duration-300 animate-in fade-in zoom-in-95 ${
                          feedbackMsg.type === 'success'
                            ? 'bg-[#064e3b] border-2 border-emerald-400 text-emerald-50 shadow-emerald-950/90'
                            : 'bg-[#881337] border-2 border-rose-400 text-rose-50 shadow-rose-950/90'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          {feedbackMsg.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                          )}
                          <span className="truncate text-xs font-black tracking-wide">{feedbackMsg.text}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFeedbackMsg(null)}
                          className="p-1 hover:bg-white/20 rounded-lg text-white/80 hover:text-white transition-colors cursor-pointer shrink-0"
                          title="Dismiss"
                        >
                          <X className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 3 Action Buttons */}
                  <div className="grid grid-cols-12 gap-2">
                    <button
                      type="button"
                      id="btn-view-edit-list"
                      onClick={() => onNavigateToCandidates()}
                      className="col-span-4 py-2.5 px-2 rounded-xl active:scale-98 text-white font-black text-xs flex items-center justify-center gap-1 shadow-lg transition-all truncate bg-[#881337] hover:bg-[#9f1239] cursor-pointer"
                    >
                      <span className="flex items-center justify-center gap-0.5 truncate">
                        <span>Edit/</span>
                        <Eye className="w-3.5 h-3.5 shrink-0 inline text-slate-100" />
                        <span>({stats.count})</span>
                      </span>
                    </button>

                    <button
                      type="submit"
                      id="btn-submit-enroll"
                      disabled={isSubmitting || selectedEvents.length === 0 || !name.trim()}
                      className="col-span-4 py-2.5 px-2 rounded-xl active:scale-98 disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-black text-xs flex items-center justify-center gap-1 shadow-lg shadow-amber-500/10 transition-all truncate bg-[#facc15] hover:bg-[#eab308] cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
                      <span className="truncate">{candidateToEdit ? 'Update' : '+ Enroll'}</span>
                    </button>

                    <button
                      type="button"
                      id="btn-send-sync"
                      onClick={onSyncTrigger}
                      disabled={isSyncing}
                      className="col-span-4 py-2.5 px-2 rounded-xl active:scale-98 disabled:opacity-40 disabled:pointer-events-none text-white font-black text-xs flex items-center justify-center gap-1 shadow-lg transition-all truncate bg-[#15803d] hover:bg-[#16a34a] cursor-pointer"
                    >
                      <Send className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-pulse' : ''}`} />
                      <span className="truncate">
                        {isSyncing ? `Sending...` : `Send (${unsyncedCount})`}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Serverside & Desktop/Tab: Last 2 Entries positioned flush with bottom line of fee structure combobox */}
                <div className="mt-auto mb-1 relative -top-1.5">
                  <LastTwoEntriesDisplay candidates={candidates} events={events} onEditCandidate={onEditCandidate} />
                </div>
              </div>

              </div>

              {/* ========================================================================================= */}
              {/* GROUP 2 (RIGHT COLUMN): Keypad, Event Cards, Fee Status and Calculated Fee KEPT TOGETHER */}
              {/* ========================================================================================= */}
              <div className="md:col-span-7 space-y-2.5">
                
                {/* 1. Type Event Numbers (Keypad) text box - OMITTED ON CLIENT PAGE */}
                {mode === 'server' && (
                  <div id="server-keypad-container" className="scroll-mt-28">
                    <div className="mb-1">
                      <label htmlFor="server-keypad" className="block text-xs font-semibold text-slate-300">
                        Type Event Nos. here / Click on Events below
                      </label>
                    </div>
                    <input
                      id="server-keypad"
                      type="text"
                      value={keypadInput}
                      onFocus={() => {
                        isKeypadFocusedRef.current = true;
                      }}
                      onBlur={() => {
                        isKeypadFocusedRef.current = false;
                        setKeypadInput(selectedEvents.join(', '));
                      }}
                      onChange={(e) => {
                        handleKeypadChange(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const feeSelect = document.getElementById('fee-status-select') as HTMLSelectElement | null;
                          if (feeSelect) {
                            feeSelect.focus();
                          }
                        }
                      }}
                      placeholder="e.g. 1, 8, 9"
                      className="w-full px-3 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-[#194a8a] text-white placeholder:text-slate-400 font-mono text-xs sm:text-sm focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 shadow-inner"
                    />
                  </div>
                )}

                {/* 2. Event Cards (Thumbnails Grid) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-200 leading-snug">
                      Select Events <span className="text-amber-400">*</span>
                    </label>
                    {selectedEvents.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEvents([]);
                          setHeight('');
                          setGender('');
                        }}
                        className="text-[11px] text-amber-400 hover:underline font-semibold"
                      >
                        Clear Selected ({selectedEvents.length})
                      </button>
                    )}
                  </div>

                  {/* Event Thumbnails Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-1.5 no-scrollbar max-lg:overflow-visible max-lg:max-h-none lg:max-h-[250px] lg:overflow-y-auto pr-0.5">
                    {events.map((evt) => {
                      const isSelected = selectedEvents.includes(evt.Evt_No);
                      const eligibility = isEventCardEnabled(evt, gender, height, effectiveClubForEvent0, events);
                      const serverDisableReason = getServerEventEnrollmentDisableReason(evt, results, mode);
                      const isEnabled = eligibility.enabled && !serverDisableReason;
                      const disabledReason = serverDisableReason || eligibility.reason;
                      const isEvt0Restricted = Number(evt.Evt_No) === 0 && !isClubAllowedForEvent0(effectiveClubForEvent0);

                      return (
                        <div
                          key={evt.Evt_No}
                          id={`thumb-event-${evt.Evt_No}`}
                          data-event-no={evt.Evt_No}
                          role="button"
                          tabIndex={isEnabled ? 0 : -1}
                          aria-disabled={!isEnabled}
                          aria-pressed={isSelected}
                          title={!isEnabled ? disabledReason : undefined}
                          onClick={() => isEnabled && handleToggleEvent(evt)}
                          onKeyDown={(e) => {
                            if (!isEnabled) return;
                            if (e.key === ' ' || e.key === 'Spacebar') {
                              e.preventDefault();
                              handleToggleEvent(evt);
                            } else if (e.key === 'Enter') {
                              e.preventDefault();
                              // Select event if not already selected
                              if (!isSelected) {
                                handleToggleEvent(evt);
                              }
                              // Then focus moves to fee status combo
                              const feeSelect = document.getElementById('fee-status-select') as HTMLSelectElement | null;
                              feeSelect?.focus();
                            } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              const cards = Array.from(document.querySelectorAll<HTMLElement>('[id^="thumb-event-"]:not([aria-disabled="true"])'));
                              const currentIdx = cards.indexOf(e.currentTarget);
                              if (currentIdx >= 0 && currentIdx < cards.length - 1) {
                                cards[currentIdx + 1]?.focus();
                                cards[currentIdx + 1]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                              } else {
                                const feeSelect = document.getElementById('fee-status-select') as HTMLSelectElement | null;
                                feeSelect?.focus();
                              }
                            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                              e.preventDefault();
                              const cards = Array.from(document.querySelectorAll<HTMLElement>('[id^="thumb-event-"]:not([aria-disabled="true"])'));
                              const currentIdx = cards.indexOf(e.currentTarget);
                              if (currentIdx > 0) {
                                cards[currentIdx - 1]?.focus();
                                cards[currentIdx - 1]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                              }
                            }
                          }}
                          className={`rounded-lg p-1.5 sm:p-2 transition-all select-none flex flex-col justify-between border min-h-[48px] sm:min-h-[52px] focus:outline-hidden focus:ring-2 focus:ring-amber-400 focus:ring-offset-1 focus:ring-offset-[#002047] ${
                            isSelected
                              ? 'bg-amber-950/60 border-amber-400 ring-2 ring-amber-400/70 shadow-md cursor-pointer'
                              : isEnabled
                              ? 'bg-[#001736] border-[#133d73] hover:border-[#245ea8] hover:bg-[#002a5c] cursor-pointer'
                              : 'bg-[#00122b] border-[#0a2345] opacity-30 cursor-not-allowed pointer-events-none'
                          }`}
                        >
                          {/* Top Row: #Number + Name (No Final label on entry page per specification) */}
                          <div className="flex items-center gap-1 overflow-hidden">
                            <span className="text-amber-400 font-extrabold font-mono text-[11px] shrink-0">
                              #{evt.Evt_No}
                            </span>
                            <span className="text-white font-bold text-[11px] uppercase tracking-tight truncate">
                              {evt.Evt_Name}
                            </span>
                            {isEvt0Restricted && (
                              <span className="text-[8px] sm:text-[9px] font-black uppercase px-1 py-0.2 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/40 tracking-wider font-mono shrink-0 ml-auto" title="Restricted to Sasthitala Agrani / Agrani / SA / Sasthitala">
                                SA ONLY
                              </span>
                            )}
                          </div>

                          {/* Bottom Row: Shorthand Category + Price */}
                          <div className="flex items-center justify-between text-[10px] font-semibold mt-0.5 pt-0.5 border-t border-[#10386b]">
                            <span className="text-slate-300 font-mono truncate">
                              {getEventShorthand(evt)}
                            </span>
                            <span className="text-amber-400 font-mono font-bold shrink-0">
                              {settings.currencySymbol || '₹'}{Number(evt.Fees ?? 0).toFixed(0)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3 & 4. Fee Status, Fee (Auto width) & Reset in a single row */}
                <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2.5 pt-0.5">
                  <div className="flex items-center gap-1 shrink-0">
                    <label htmlFor="fee-status-select" className="text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0">
                      Fee Status
                    </label>
                    <div className="relative shrink-0">
                      <select
                        id="fee-status-select"
                        value={feeStatus}
                        onChange={(e) => setFeeStatus(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSubmit(e);
                          }
                        }}
                        className="w-auto pl-2 pr-5 sm:pl-2.5 sm:pr-6 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-amber-400/80 text-white text-xs sm:text-sm font-bold focus:outline-hidden focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all cursor-pointer appearance-none shadow-inner"
                      >
                        <option value="Due">Due</option>
                        <option value="Paid">Paid</option>
                        <option value="Free">Free</option>
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-300">
                        <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" viewBox="0 0 20 20">
                          <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 flex-1 min-w-0 sm:flex-initial">
                    <label className="text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0">
                      Fee
                    </label>
                    <div className="w-full sm:w-auto min-w-[54px] px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-xl bg-[#001736] border border-[#194a8a] text-amber-400 font-mono font-bold text-xs sm:text-sm flex items-center justify-center shadow-inner whitespace-nowrap">
                      <span>{settings.currencySymbol || '₹'}{totalFees.toFixed(2)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    id="btn-reset-form"
                    onClick={resetForm}
                    aria-label="Reset form"
                    className="shrink-0 rounded-xl bg-[#002c61] hover:bg-[#003a7d] active:scale-95 text-slate-100 border border-[#194a8a] flex items-center justify-center transition-all cursor-pointer shadow-inner w-8 h-8 sm:w-9 sm:h-9"
                    title="Reset fields"
                  >
                    <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
                  </button>
                </div>

                {/* MOBILE PLACEMENT */}
                <div className="block md:hidden pt-2 space-y-2.5">
                  {/* Summary Strip */}
                  <div className="relative">
                    <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#001736] border border-[#123c73] shadow-inner min-h-[42px]">
                      <button
                        type="button"
                        id="btn-open-summary-popup-mobile"
                        onClick={() => setShowSummaryPopup(true)}
                        className="flex-1 text-left text-xs font-bold text-slate-100 hover:text-amber-400 transition-colors cursor-pointer truncate"
                        title="Click to view detailed Accounts & Registration Summary"
                      >
                        ({stats.count} Reg (C:{stats.cCount}/B:{stats.bCount}/G:{stats.gCount}) | ₹{stats.totalFees} (P:₹{stats.paidFees}/D:₹{stats.dueFees}))
                      </button>
                    </div>

                    {/* Feedback Popup Overlay */}
                    {feedbackMsg && (
                      <div
                        role="alert"
                        className={`absolute inset-0 z-30 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs font-bold shadow-2xl transition-all duration-300 animate-in fade-in zoom-in-95 ${
                          feedbackMsg.type === 'success'
                            ? 'bg-[#064e3b] border-2 border-emerald-400 text-emerald-50 shadow-emerald-950/90'
                            : 'bg-[#881337] border-2 border-rose-400 text-rose-50 shadow-rose-950/90'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          {feedbackMsg.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                          )}
                          <span className="truncate text-xs font-black tracking-wide">{feedbackMsg.text}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFeedbackMsg(null)}
                          className="p-1 hover:bg-white/20 rounded-lg text-white/80 hover:text-white transition-colors cursor-pointer shrink-0"
                          title="Dismiss"
                        >
                          <X className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 3 Action Buttons on mobile & tablet */}
                  <div className="grid grid-cols-12 gap-2">
                    <button
                      type="button"
                      id="btn-view-edit-list-mobile"
                      onClick={() => onNavigateToCandidates()}
                      className="col-span-4 py-2.5 px-2 rounded-xl bg-[#881337] hover:bg-[#9f1239] active:scale-98 text-white font-black text-xs flex items-center justify-center gap-1 shadow-lg transition-all cursor-pointer truncate"
                    >
                      <span className="flex items-center justify-center gap-0.5 truncate">
                        <span>Edit/</span>
                        <Eye className="w-3.5 h-3.5 shrink-0 inline text-slate-100" />
                        <span>({stats.count})</span>
                      </span>
                    </button>

                    <button
                      type="submit"
                      id="btn-submit-enroll-mobile"
                      disabled={isSubmitting || selectedEvents.length === 0 || !name.trim()}
                      className="col-span-4 py-2.5 px-2 rounded-xl bg-[#facc15] hover:bg-[#eab308] active:scale-98 disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-black text-xs flex items-center justify-center gap-1 shadow-lg shadow-amber-500/10 transition-all cursor-pointer truncate"
                    >
                      <UserPlus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
                      <span className="truncate">{candidateToEdit ? 'Update' : '+ Enroll'}</span>
                    </button>

                    <button
                      type="button"
                      id="btn-send-sync-mobile"
                      onClick={onSyncTrigger}
                      disabled={isSyncing}
                      className="col-span-4 py-2.5 px-2 rounded-xl bg-[#15803d] hover:bg-[#16a34a] active:scale-98 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-1 shadow-lg transition-all cursor-pointer truncate"
                    >
                      <Send className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-pulse' : ''}`} />
                      <span className="truncate">
                        {isSyncing ? `Sending...` : `Send (${unsyncedCount})`}
                      </span>
                    </button>
                  </div>

                  {/* Serverside & Tablet portrait (sm to md screens): Last 2 entries below 3 buttons */}
                  <div className="hidden sm:block md:hidden">
                    <LastTwoEntriesDisplay candidates={candidates} events={events} onEditCandidate={onEditCandidate} />
                  </div>
                </div>

              </div>

            </div>
            )}

            {/* Bottom scroll anchor */}
            <div ref={bottomScrollAnchorRef} className={mode === 'client' ? 'h-0' : 'h-1'} />
          </form>

        </div>
        )}
      </div>

      {/* CLIENT ECHO ON: Persistent Edit/View, Enroll & Send buttons kept outside the collapsible "Candidate Enrollment" area */}
      {mode === 'client' && !isClientEchoOff && (
        <div
          id="client-enroll-outside-actions"
          className="!mt-1 space-y-1.5"
        >
          {feedbackMsg && (
            <div
              role="alert"
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold shadow-xl transition-all duration-300 animate-in fade-in zoom-in-95 ${
                feedbackMsg.type === 'success'
                  ? 'bg-[#064e3b] border-2 border-emerald-400 text-emerald-50 shadow-emerald-950/90'
                  : 'bg-[#881337] border-2 border-rose-400 text-rose-50 shadow-rose-950/90'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {feedbackMsg.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                )}
                <span className="truncate text-xs font-black tracking-wide">{feedbackMsg.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackMsg(null)}
                className="p-1 hover:bg-white/20 rounded-lg text-white/80 hover:text-white transition-colors cursor-pointer shrink-0"
                title="Dismiss"
              >
                <X className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </div>
          )}

          {(settings?.clientResponseEnabled === false) && (
            <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Client responses are currently paused by the server administrator.</span>
            </div>
          )}

          {(!isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false)) && (
            <div
              id="client-offline-queue-banner"
              role="status"
              className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-center gap-1.5 shadow-2xs"
            >
              <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>
                Offline Mode: Keep enrolling — entries save locally &amp; in Pending Upload ({unsyncedCount}) and will send all together when online.
              </span>
            </div>
          )}

          <div className="grid grid-cols-12 gap-2">
            <button
              type="button"
              id="btn-view-edit-list"
              disabled={(settings?.clientResponseEnabled === false) || (mode === 'client' && candidates.length === 0)}
              onClick={() => onNavigateToCandidates()}
              className={`col-span-4 py-2.5 px-2 rounded-xl active:scale-98 active:translate-y-[1px] disabled:opacity-40 disabled:pointer-events-none text-white font-black text-xs flex items-center justify-center gap-1 shadow-[0_3px_7px_rgba(15,23,42,0.28),0_1px_2px_rgba(15,23,42,0.18)] transition-all truncate ${
                settings?.clientResponseEnabled === false || (mode === 'client' && candidates.length === 0)
                  ? 'opacity-40 cursor-not-allowed bg-[#881337]'
                  : 'bg-[#881337] hover:bg-[#9f1239] hover:shadow-[0_5px_11px_rgba(15,23,42,0.34)] cursor-pointer'
              }`}
            >
              <span className="flex items-center justify-center gap-0.5 truncate">
                <span>Edit/</span>
                <Eye className="w-3.5 h-3.5 shrink-0 inline text-slate-100" />
                <span>({mode === 'client' ? candidates.length : stats.count})</span>
              </span>
            </button>

            <div className="relative col-span-4 flex">
              <button
                type="button"
                id="btn-submit-enroll"
                onClick={(e) => handleSubmit(e)}
                disabled={(settings?.clientResponseEnabled === false) || isSubmitting || selectedEvents.length === 0 || !name.trim()}
                className={`w-full py-2.5 px-2 rounded-xl border border-black active:scale-98 active:translate-y-[1px] disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-black text-xs flex items-center justify-center gap-1 shadow-[0_3px_7px_rgba(15,23,42,0.28),0_1px_2px_rgba(15,23,42,0.18)] transition-all truncate ${
                  settings?.clientResponseEnabled === false
                    ? 'opacity-40 cursor-not-allowed bg-slate-700 text-slate-400'
                    : !isSubmitting && selectedEvents.length > 0 && name.trim()
                    ? 'relative z-10 bg-[#facc15] hover:bg-[#eab308] animate-enroll-blink cursor-pointer'
                    : 'bg-[#facc15]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
                <span className="truncate">{candidateToEdit ? 'Update' : '+ Enroll'}</span>
              </button>
              {settings?.clientResponseEnabled !== false && !isSubmitting && selectedEvents.length > 0 && Boolean(name.trim()) && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-2.5 right-1 z-20 animate-enroll-tap-hand"
                >
                  <Pointer className="w-5 h-5 text-slate-950 fill-white stroke-[2.2] drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]" />
                </span>
              )}
            </div>

            <button
              type="button"
              id="btn-send-sync"
              onClick={onSyncTrigger}
              disabled={(settings?.clientResponseEnabled === false) || isSyncing}
              className={`col-span-4 py-2.5 px-2 rounded-xl active:scale-98 active:translate-y-[1px] disabled:opacity-40 disabled:pointer-events-none text-white font-black text-xs flex items-center justify-center gap-1 shadow-[0_3px_7px_rgba(15,23,42,0.28),0_1px_2px_rgba(15,23,42,0.18)] transition-all truncate ${
                settings?.clientResponseEnabled === false
                  ? 'opacity-40 cursor-not-allowed bg-slate-800 text-slate-500'
                  : 'bg-[#15803d] hover:bg-[#16a34a] hover:shadow-[0_5px_11px_rgba(15,23,42,0.34)] cursor-pointer'
              }`}
            >
              <Send className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-pulse' : ''}`} />
              <span className="truncate">
                {isSyncing ? `Sending...` : `Send (${unsyncedCount})`}
              </span>
            </button>
          </div>

          <ClientEnrollOrganogram />
        </div>
      )}

      {/* CLIENT ECHO OFF: Paused Message + Live Meet Update Cards */}
      {isClientEchoOff && (
        <div className="space-y-3 animate-in fade-in duration-200">
          {/* Paused message directly at the bottom of the minimized enrollment section */}
          <div
            id="client-echo-paused-banner"
            role="status"
            className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 shadow-xs flex items-center gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <p className="text-xs sm:text-sm font-bold leading-snug">
              নাম নেওয়া বন্ধ . Paused by the Server
            </p>
          </div>

          {/* Live Update Cards: 2 columns mobile-friendly, clickable cards opening enlarged pie chart view */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-2.5">
            {/* 1. Total Candidate (Blue / Indigo) */}
            <button
              type="button"
              id="live-card-total-candidates"
              onClick={() => setActivePieModalKey('totalCandidates')}
              style={{ animationDelay: '0ms' }}
              aria-label="Open Total Candidate pie chart"
              className="group live-status-card-enter rounded-xl bg-gradient-to-br from-blue-50 via-white to-indigo-50/80 border border-blue-300 p-2.5 sm:p-3.5 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-all duration-200 flex flex-col justify-between gap-1.5 min-w-0 w-full text-left cursor-pointer"
            >
              <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
                <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-[9.5px] sm:text-[11px] font-extrabold uppercase tracking-wide whitespace-normal break-words leading-tight shadow-2xs">
                  Total Candidate:
                </span>
                <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 shrink-0 mt-0.5 animate-live-icon-float" />
              </div>
              <div className="flex items-center justify-between gap-2 w-full min-w-0">
                <div className="text-2xl sm:text-3xl font-mono font-black text-blue-950 leading-none min-w-0">
                  <AnimatedCounter value={liveCandidateSummary.total} />
                </div>
                <MiniPieChart
                  emptyColor="#dbeafe"
                  slices={[
                    { label: 'Child (C)', value: liveCandidateSummary.cCount, color: '#3b82f6' },
                    { label: 'Boys (B)', value: liveCandidateSummary.bCount, color: '#4f46e5' },
                    { label: 'Girls (G)', value: liveCandidateSummary.gCount, color: '#ec4899' },
                  ]}
                />
              </div>
              <div className="text-[10px] sm:text-xs font-mono font-bold text-blue-800/90 pt-1 border-t border-blue-200/70 w-full truncate">
                C:<AnimatedCounter value={liveCandidateSummary.cCount} /> / B:<AnimatedCounter value={liveCandidateSummary.bCount} /> / G:<AnimatedCounter value={liveCandidateSummary.gCount} />
              </div>
            </button>

            {/* 2. HIT Pending (Amber / Orange) */}
            <button
              type="button"
              id="live-card-hit-pending"
              onClick={() => setActivePieModalKey('hitPending')}
              style={{ animationDelay: '60ms' }}
              aria-label="Open HIT Pending pie chart"
              className="group live-status-card-enter rounded-xl bg-gradient-to-br from-amber-50 via-white to-orange-50/80 border border-amber-300 p-2.5 sm:p-3.5 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 transition-all duration-200 flex flex-col justify-between gap-1.5 min-w-0 w-full text-left cursor-pointer"
            >
              <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
                <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[9.5px] sm:text-[11px] font-extrabold uppercase tracking-wide whitespace-normal break-words leading-tight shadow-2xs">
                  HIT Pending:
                </span>
                <span className="relative flex items-center justify-center shrink-0 mt-0.5">
                  {liveEventStages.hitPending.length > 0 && (
                    <span className="absolute inline-flex h-3 w-3 rounded-full bg-amber-400 opacity-50 animate-ping" />
                  )}
                  <Clock className="relative w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600 animate-live-icon-sway" />
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 w-full min-w-0">
                <div className="text-base sm:text-lg font-mono font-black text-amber-950 break-words leading-snug tracking-tight min-w-0 flex-1">
                  {liveEventStages.hitPending.length > 0 ? (
                    liveEventStages.hitPending.map((evtNo, idx) => (
                      <React.Fragment key={`hp-${evtNo}`}>
                        {idx > 0 && <span className="text-amber-500 mr-1">,</span>}
                        <span
                          style={{ animationDelay: `${Math.min(idx * 40, 400)}ms` }}
                          className="animate-live-num-pop tabular-nums"
                        >
                          {evtNo}
                        </span>
                      </React.Fragment>
                    ))
                  ) : (
                    <span className="text-sm font-bold text-slate-400">None</span>
                  )}
                </div>
                <MiniPieChart
                  emptyColor="#fef3c7"
                  slices={[
                    { label: 'HIT Pending', value: liveEventStages.hitPending.length, color: '#f59e0b' },
                    { label: 'HIT Completed', value: liveEventStages.hitCompleted.length, color: '#fde68a' },
                  ]}
                />
              </div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-amber-800/80 pt-1 border-t border-amber-200/70 w-full truncate">
                <AnimatedCounter value={liveEventStages.hitPending.length} /> event(s) awaiting hit
              </div>
            </button>

            {/* 3. HIT Completed (Emerald / Teal) */}
            <button
              type="button"
              id="live-card-hit-completed"
              onClick={() => setActivePieModalKey('hitCompleted')}
              style={{ animationDelay: '120ms' }}
              aria-label="Open HIT Completed pie chart"
              className="group live-status-card-enter rounded-xl bg-gradient-to-br from-emerald-50 via-white to-teal-50/80 border border-emerald-300 p-2.5 sm:p-3.5 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-all duration-200 flex flex-col justify-between gap-1.5 min-w-0 w-full text-left cursor-pointer"
            >
              <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
                <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-[9.5px] sm:text-[11px] font-extrabold uppercase tracking-wide whitespace-normal break-words leading-tight shadow-2xs">
                  HIT Completed:
                </span>
                <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0 mt-0.5 animate-live-icon-pulse" />
              </div>
              <div className="flex items-center justify-between gap-2 w-full min-w-0">
                <div className="text-base sm:text-lg font-mono font-black text-emerald-950 break-words leading-snug tracking-tight min-w-0 flex-1">
                  {liveEventStages.hitCompleted.length > 0 ? (
                    liveEventStages.hitCompleted.map((evtNo, idx) => (
                      <React.Fragment key={`hc-${evtNo}`}>
                        {idx > 0 && <span className="text-emerald-500 mr-1">,</span>}
                        <span
                          style={{ animationDelay: `${Math.min(idx * 40, 400)}ms` }}
                          className="animate-live-num-pop tabular-nums"
                        >
                          {evtNo}
                        </span>
                      </React.Fragment>
                    ))
                  ) : (
                    <span className="text-sm font-bold text-slate-400">None</span>
                  )}
                </div>
                <MiniPieChart
                  emptyColor="#d1fae5"
                  slices={[
                    { label: 'HIT Completed', value: liveEventStages.hitCompleted.length, color: '#10b981' },
                    { label: 'HIT Pending', value: liveEventStages.hitPending.length, color: '#a7f3d0' },
                  ]}
                />
              </div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-emerald-800/80 pt-1 border-t border-emerald-200/70 w-full truncate">
                <AnimatedCounter value={liveEventStages.hitCompleted.length} /> hit event(s) done
              </div>
            </button>

            {/* 4. Final Prepared (Sky / Cyan) */}
            <button
              type="button"
              id="live-card-final-prepared"
              onClick={() => setActivePieModalKey('finalPrepared')}
              style={{ animationDelay: '180ms' }}
              aria-label="Open Final Prepared pie chart"
              className="group live-status-card-enter rounded-xl bg-gradient-to-br from-sky-50 via-white to-cyan-50/80 border border-sky-300 p-2.5 sm:p-3.5 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 transition-all duration-200 flex flex-col justify-between gap-1.5 min-w-0 w-full text-left cursor-pointer"
            >
              <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
                <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-gradient-to-r from-sky-600 to-cyan-600 text-white text-[9.5px] sm:text-[11px] font-extrabold uppercase tracking-wide whitespace-normal break-words leading-tight shadow-2xs">
                  Final Prepared:
                </span>
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-600 shrink-0 mt-0.5 animate-live-icon-pulse" />
              </div>
              <div className="flex items-center justify-between gap-2 w-full min-w-0">
                <div className="text-base sm:text-lg font-mono font-black text-sky-950 break-words leading-snug tracking-tight min-w-0 flex-1">
                  {liveEventStages.finalPrepared.length > 0 ? (
                    liveEventStages.finalPrepared.map((evtNo, idx) => (
                      <React.Fragment key={`fp-${evtNo}`}>
                        {idx > 0 && <span className="text-sky-500 mr-1">,</span>}
                        <span
                          style={{ animationDelay: `${Math.min(idx * 40, 400)}ms` }}
                          className="animate-live-num-pop tabular-nums"
                        >
                          {evtNo}
                        </span>
                      </React.Fragment>
                    ))
                  ) : (
                    <span className="text-sm font-bold text-slate-400">None</span>
                  )}
                </div>
                <MiniPieChart
                  emptyColor="#e0f2fe"
                  slices={[
                    { label: 'Final Prepared', value: liveEventStages.finalPrepared.length, color: '#0284c7' },
                    {
                      label: 'Other Events',
                      value: Math.max(0, liveEventStages.totalEvents - liveEventStages.finalPrepared.length),
                      color: '#bae6fd',
                    },
                  ]}
                />
              </div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-sky-800/80 pt-1 border-t border-sky-200/70 w-full truncate">
                <AnimatedCounter value={liveEventStages.finalPrepared.length} /> event(s) ready for rank
              </div>
            </button>

            {/* 5. Result Declared (Purple / Fuchsia) */}
            <button
              type="button"
              id="live-card-result-declared"
              onClick={() => setActivePieModalKey('resultDeclared')}
              style={{ animationDelay: '240ms' }}
              aria-label="Open Result Declared pie chart"
              className="group live-status-card-enter rounded-xl bg-gradient-to-br from-purple-50 via-white to-fuchsia-50/80 border border-purple-300 p-2.5 sm:p-3.5 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 transition-all duration-200 flex flex-col justify-between gap-1.5 min-w-0 w-full text-left cursor-pointer"
            >
              <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
                <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white text-[9.5px] sm:text-[11px] font-extrabold uppercase tracking-wide whitespace-normal break-words leading-tight shadow-2xs">
                  Result Declared:
                </span>
                <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-purple-600 shrink-0 mt-0.5 animate-live-icon-sway" />
              </div>
              <div className="flex items-center justify-between gap-2 w-full min-w-0">
                <div className="text-base sm:text-lg font-mono font-black text-purple-950 break-words leading-snug tracking-tight min-w-0 flex-1">
                  {liveEventStages.resultDeclared.length > 0 ? (
                    liveEventStages.resultDeclared.map((evtNo, idx) => (
                      <React.Fragment key={`rd-${evtNo}`}>
                        {idx > 0 && <span className="text-purple-500 mr-1">,</span>}
                        <span
                          style={{ animationDelay: `${Math.min(idx * 40, 400)}ms` }}
                          className="animate-live-num-pop tabular-nums"
                        >
                          {evtNo}
                        </span>
                      </React.Fragment>
                    ))
                  ) : (
                    <span className="text-sm font-bold text-slate-400">None</span>
                  )}
                </div>
                <MiniPieChart
                  emptyColor="#f3e8ff"
                  slices={[
                    { label: 'Result Declared', value: liveEventStages.resultDeclared.length, color: '#9333ea' },
                    {
                      label: 'Remaining Events',
                      value: Math.max(0, liveEventStages.totalEvents - liveEventStages.resultDeclared.length),
                      color: '#e9d5ff',
                    },
                  ]}
                />
              </div>
              <div className="text-[10px] sm:text-[11px] font-semibold text-purple-800/80 pt-1 border-t border-purple-200/70 w-full truncate">
                <AnimatedCounter value={liveEventStages.resultDeclared.length} /> event(s) ranked
              </div>
            </button>

            {/* 6. Total Clubs (Rose / Pink — Sub status: blinking "Leading Club"; click card opens enlarged club pie chart modal) */}
            <button
              type="button"
              id="live-card-total-clubs"
              onClick={() => setActivePieModalKey('totalClubs')}
              style={{ animationDelay: '300ms' }}
              aria-label="Open Top 3 leading clubs pie chart"
              className="group live-status-card-enter rounded-xl bg-gradient-to-br from-rose-50 via-white to-pink-50/80 border border-rose-300 p-2.5 sm:p-3.5 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 flex flex-col justify-between gap-1.5 transition-all duration-200 min-w-0 w-full text-left cursor-pointer"
            >
              <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
                <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-gradient-to-r from-rose-600 to-pink-600 text-white text-[9.5px] sm:text-[11px] font-extrabold uppercase tracking-wide whitespace-normal break-words leading-tight shadow-2xs">
                  Total Clubs:
                </span>
                <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-600 shrink-0 mt-0.5 animate-live-icon-float" />
              </div>
              <div className="flex items-center justify-between gap-2 w-full min-w-0">
                <div className="text-2xl sm:text-3xl font-mono font-black text-rose-950 leading-none min-w-0">
                  <AnimatedCounter value={liveClubStandings.totalClubs} />
                </div>
                <MiniPieChart
                  emptyColor="#fef3c7"
                  slices={(() => {
                    const hasPoints = liveClubStandings.topPoints > 0;
                    const metric = (c: typeof liveClubStandings.clubs[number]) =>
                      hasPoints ? c.points : c.candidateCount;
                    const topThree = liveClubStandings.clubs.slice(0, 3);
                    const palette = ['#16a34a', '#eab308', '#dc2626'];
                    return topThree.map((c, i) => ({
                      label: c.name,
                      value: metric(c),
                      color: palette[i],
                    }));
                  })()}
                />
              </div>
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold pt-1 border-t border-rose-200/70 w-full min-w-0">
                <Trophy className="w-3 h-3 text-amber-600 shrink-0 animate-live-icon-sway" />
                <span className="animate-leader-blink text-rose-700 font-black uppercase tracking-wide whitespace-normal break-words">
                  Leading Club
                </span>
              </div>
            </button>
          </div>

          {/* Centered Refresh button after the live status cards */}
          <div className="flex justify-center pt-1.5">
            <button
              type="button"
              id="live-status-refresh-btn"
              onClick={handleRefreshLiveStatus}
              disabled={isRefreshingLiveStatus}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-gradient-to-r from-[#002857] to-[#003b80] hover:from-[#00336e] hover:to-[#00489b] active:scale-[0.98] text-amber-300 border border-[#1d569e] shadow-sm text-xs sm:text-sm font-bold tracking-wide transition-all cursor-pointer disabled:opacity-70"
              title="Refresh live status"
            >
              <RefreshCw className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isRefreshingLiveStatus ? 'animate-spin' : ''}`} />
              <span>{isRefreshingLiveStatus ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>
      )}

      {/* MODAL: ENLARGED LIVE STATUS PIE CHART VIEWER */}
      {activePieModalKey && isClientEchoOff && (() => {
        const pieConfig: {
          title: string;
          subtitle: string;
          unit: string;
          emptyColor: string;
          slices: PieSlice[];
        } = (() => {
          switch (activePieModalKey) {
            case 'totalCandidates':
              return {
                title: 'Total Candidate',
                subtitle: 'Candidate gender / category distribution',
                unit: 'candidate(s)',
                emptyColor: '#dbeafe',
                slices: [
                  { label: 'Child (C)', value: liveCandidateSummary.cCount, color: '#3b82f6' },
                  { label: 'Boys (B)', value: liveCandidateSummary.bCount, color: '#4f46e5' },
                  { label: 'Girls (G)', value: liveCandidateSummary.gCount, color: '#ec4899' },
                ],
              };
            case 'hitPending':
              return {
                title: 'HIT Pending',
                subtitle: 'Events awaiting hit completion',
                unit: 'event(s)',
                emptyColor: '#fef3c7',
                slices: [
                  { label: 'HIT Pending', value: liveEventStages.hitPending.length, color: '#f59e0b' },
                  { label: 'HIT Completed', value: liveEventStages.hitCompleted.length, color: '#fde68a' },
                ],
              };
            case 'hitCompleted':
              return {
                title: 'HIT Completed',
                subtitle: 'Events with hits completed',
                unit: 'event(s)',
                emptyColor: '#d1fae5',
                slices: [
                  { label: 'HIT Completed', value: liveEventStages.hitCompleted.length, color: '#10b981' },
                  { label: 'HIT Pending', value: liveEventStages.hitPending.length, color: '#a7f3d0' },
                ],
              };
            case 'finalPrepared':
              return {
                title: 'Final Prepared',
                subtitle: 'Events ready for ranking',
                unit: 'event(s)',
                emptyColor: '#e0f2fe',
                slices: [
                  { label: 'Final Prepared', value: liveEventStages.finalPrepared.length, color: '#0284c7' },
                  {
                    label: 'Other Events',
                    value: Math.max(0, liveEventStages.totalEvents - liveEventStages.finalPrepared.length),
                    color: '#bae6fd',
                  },
                ],
              };
            case 'resultDeclared':
              return {
                title: 'Result Declared',
                subtitle: 'Events with final ranking declared',
                unit: 'event(s)',
                emptyColor: '#f3e8ff',
                slices: [
                  { label: 'Result Declared', value: liveEventStages.resultDeclared.length, color: '#9333ea' },
                  {
                    label: 'Remaining Events',
                    value: Math.max(0, liveEventStages.totalEvents - liveEventStages.resultDeclared.length),
                    color: '#e9d5ff',
                  },
                ],
              };
            case 'totalClubs': {
              const hasPoints = liveClubStandings.topPoints > 0;
              const metric = (c: typeof liveClubStandings.clubs[number]) =>
                hasPoints ? c.points : c.candidateCount;
              const topThree = liveClubStandings.clubs.slice(0, 3);
              const palette = ['#16a34a', '#eab308', '#dc2626'];
              const textPalette = ['#4ade80', '#facc15', '#f87171'];
              const slices: PieSlice[] = topThree.map((c, i) => ({
                label: c.name,
                value: metric(c),
                color: palette[i],
                textColor: textPalette[i],
                isLeading: hasPoints
                  ? liveClubStandings.leaders.some((l) => l.key === c.key)
                  : i === 0 && metric(c) > 0,
              }));
              return {
                title: 'Top 3 leading clubs',
                subtitle: hasPoints ? 'Top 3 clubs share by live points' : 'Top 3 clubs share by enrolled candidates',
                unit: hasPoints ? 'pts' : 'candidate(s)',
                emptyColor: '#fef3c7',
                slices,
              };
            }
          }
        })();

        const total = pieConfig.slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);
        const nonZeroSlices = pieConfig.slices.filter((s) => s.value > 0);
        const cx = 110;
        const cy = 110;
        const r = 92;
        const polarToCartesian = (angleDeg: number, radius = r) => {
          const rad = ((angleDeg - 90) * Math.PI) / 180;
          return {
            x: cx + radius * Math.cos(rad),
            y: cy + radius * Math.sin(rad),
          };
        };
        const isLightHex = (hex: string) => {
          const clean = hex.replace('#', '');
          if (clean.length !== 6) return false;
          const rVal = parseInt(clean.slice(0, 2), 16);
          const gVal = parseInt(clean.slice(2, 4), 16);
          const bVal = parseInt(clean.slice(4, 6), 16);
          return (rVal * 299 + gVal * 587 + bVal * 114) / 1000 > 165;
        };
        let currentAngle = 0;

        return (
          <div
            id="live-pie-chart-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs"
            onClick={() => setActivePieModalKey(null)}
          >
            <div
              className="bg-[#002047] border border-[#164685] rounded-2xl max-w-md w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-slate-100 animate-in fade-in zoom-in-95"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#123c73] bg-[#001736] shrink-0">
                <div className="min-w-0">
                  <h3 className="font-black text-sm sm:text-base text-amber-400 leading-tight">
                    {pieConfig.title}
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    {pieConfig.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePieModalKey(null)}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white rounded-lg hover:bg-[#002c61] transition-colors shrink-0 cursor-pointer"
                  aria-label="Close pie chart window"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 flex-1 min-h-0 overflow-y-auto flex flex-col items-center gap-4">
                <div className="w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 220 220" className="w-full h-full drop-shadow-md overflow-visible">
                    {total <= 0 ? (
                      <>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r}
                          fill={pieConfig.emptyColor}
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                        <text
                          x={cx}
                          y={cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#334155"
                          fontSize="14"
                          fontWeight="800"
                        >
                          0
                        </text>
                      </>
                    ) : nonZeroSlices.length === 1 ? (
                      <>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r}
                          fill={nonZeroSlices[0].color}
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                        <text
                          x={cx}
                          y={cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={isLightHex(nonZeroSlices[0].color) ? '#0f172a' : '#ffffff'}
                          fontSize="15"
                          fontWeight="900"
                        >
                          100%
                        </text>
                      </>
                    ) : (
                      nonZeroSlices.map((slice, idx) => {
                        const sliceAngle = (slice.value / total) * 360;
                        const startAngle = currentAngle;
                        const endAngle = currentAngle + sliceAngle;
                        const midAngle = startAngle + sliceAngle / 2;
                        currentAngle = endAngle;

                        const start = polarToCartesian(startAngle);
                        const end = polarToCartesian(endAngle);
                        const largeArcFlag = sliceAngle > 180 ? 1 : 0;
                        const d = [
                          `M ${cx} ${cy}`,
                          `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
                          `A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
                          'Z',
                        ].join(' ');
                        const pct = Math.round((slice.value / total) * 100);
                        const labelPos = polarToCartesian(midAngle, r * 0.62);

                        return (
                          <g key={`modal-slice-${slice.label}-${idx}`}>
                            <path
                              d={d}
                              fill={slice.color}
                              stroke="#ffffff"
                              strokeWidth="2.2"
                              strokeLinejoin="round"
                            />
                            {sliceAngle >= 24 && (
                              <text
                                x={labelPos.x}
                                y={labelPos.y}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fill={isLightHex(slice.color) ? '#0f172a' : '#ffffff'}
                                fontSize="12"
                                fontWeight="900"
                                className="tabular-nums pointer-events-none"
                              >
                                {pct}%
                              </text>
                            )}
                          </g>
                        );
                      })
                    )}
                  </svg>
                </div>

                {/* Respective Labels Legend */}
                <div className="w-full space-y-2">
                  {pieConfig.slices.map((slice, idx) => {
                    const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;
                    return (
                      <div
                        key={`legend-${slice.label}-${idx}`}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-xs ${
                          slice.isLeading
                            ? 'bg-emerald-950/45 border-amber-400/70'
                            : 'bg-[#001736] border-[#123c73]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/40"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span
                            style={slice.textColor ? { color: slice.textColor } : undefined}
                            className={`whitespace-normal break-words leading-snug ${
                              slice.isLeading
                                ? `animate-leader-blink font-black uppercase ${slice.textColor ? '' : 'text-amber-300'}`
                                : `font-bold ${slice.textColor ? '' : 'text-slate-100'}`
                            }`}
                          >
                            {slice.label}
                          </span>
                        </div>
                        <div className="font-mono font-black text-amber-300 tabular-nums shrink-0 text-right">
                          {slice.value} <span className="text-[10px] font-semibold text-slate-300">({pct}%)</span>
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex items-center justify-between px-3 pt-2 border-t border-[#123c73] text-xs font-bold text-slate-300">
                    <span>Total</span>
                    <span className="font-mono font-black text-white tabular-nums">
                      {total} {pieConfig.unit}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL 1: REGISTRATION & FEES POPUP (#002047 navy theme) */}
      {showSummaryPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-xs">
          <div className="bg-[#002047] border border-[#164685] rounded-2xl max-w-xl w-full h-[90vh] max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-slate-100 animate-in fade-in zoom-in-95">
            {/* Compact Modal Header */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[#123c73] bg-[#001736] shrink-0">
              <div className="flex items-baseline gap-2 min-w-0 truncate">
                <h3 className="font-black text-sm sm:text-base text-amber-400 leading-tight shrink-0">
                  Registration & Fees
                </h3>
                <span className="text-[11px] text-slate-300 font-semibold truncate">
                  • <span className="text-white">{clientClubName}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowSummaryPopup(false);
                  setSummaryFeeDetail(null);
                  setActiveSummaryRowPopup(null);
                }}
                className="p-1 text-slate-300 hover:text-white rounded-lg hover:bg-[#002c61] transition-colors shrink-0 cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: Miniature Summary + Maximized Candidate List */}
            <div className="p-2.5 sm:p-3 flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
              {/* Miniature Stat Metric Tiles + Breakdown & Right-Aligned Compact Total Fees */}
              <div className="shrink-0 space-y-1.5">
                <div className="grid grid-cols-4 gap-1 sm:gap-1.5">
                  <div className="bg-[#002857] px-1.5 py-1 rounded-lg border border-[#164685] text-center flex flex-col justify-center">
                    <div className="text-[9px] sm:text-[10px] leading-tight text-slate-300 font-semibold truncate">Total Reg</div>
                    <div className="text-xs sm:text-sm font-mono font-black text-white leading-tight mt-0.5">{stats.count}</div>
                  </div>
                  <div className="bg-[#002857] px-1.5 py-1 rounded-lg border border-[#164685] text-center flex flex-col justify-center">
                    <div className="text-[9px] sm:text-[10px] leading-tight text-slate-300 font-semibold truncate">Categories</div>
                    <div className="text-[9px] sm:text-[11px] font-mono font-bold text-amber-400 leading-tight mt-0.5 flex flex-wrap items-center justify-center gap-x-1">
                      <span>C:{stats.cCount}</span>
                      <span>B:{stats.bCount}</span>
                      <span>G:{stats.gCount}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSummaryFeeDetail((prev) => (prev === 'paid' ? null : 'paid'))}
                    title="Click to view paid candidate count by category"
                    className={`bg-[#002857] hover:bg-[#00316b] px-1.5 py-1 rounded-lg border text-center flex flex-col justify-center cursor-pointer transition-colors ${
                      summaryFeeDetail === 'paid'
                        ? 'border-emerald-400 ring-1 ring-emerald-400/60'
                        : 'border-[#164685]'
                    }`}
                  >
                    <div className="text-[9px] sm:text-[10px] leading-tight text-emerald-400 font-semibold truncate">Paid (P)</div>
                    <div className="text-xs sm:text-sm font-mono font-black text-emerald-400 leading-tight mt-0.5 truncate">
                      ₹{stats.paidFees}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSummaryFeeDetail((prev) => (prev === 'due' ? null : 'due'))}
                    title="Click to view due candidate count by category"
                    className={`bg-[#002857] hover:bg-[#00316b] px-1.5 py-1 rounded-lg border text-center flex flex-col justify-center cursor-pointer transition-colors ${
                      summaryFeeDetail === 'due'
                        ? 'border-rose-400 ring-1 ring-rose-400/60'
                        : 'border-[#164685]'
                    }`}
                  >
                    <div className="text-[9px] sm:text-[10px] leading-tight text-rose-400 font-semibold truncate">Due (D)</div>
                    <div className="text-xs sm:text-sm font-mono font-black text-rose-400 leading-tight mt-0.5 truncate">
                      ₹{stats.dueFees}
                    </div>
                  </button>
                </div>

                {/* Below Total Reg (Left): Paid/Due Category Count Breakdown | Right: Reduced-Width Total Fees */}
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <div className="min-w-0">
                    {summaryFeeDetail === 'paid' && (
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 text-[10px] sm:text-[11px] font-mono font-bold">
                        <span className="font-sans text-emerald-400">Paid:</span>
                        <span>{stats.paidCount}={stats.paidC}C+{stats.paidB}B+{stats.paidG}G</span>
                      </div>
                    )}
                    {summaryFeeDetail === 'due' && (
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/90 border border-rose-500/50 text-rose-300 text-[10px] sm:text-[11px] font-mono font-bold">
                        <span className="font-sans text-rose-400">Due:</span>
                        <span>{stats.dueCount}={stats.dueC}C+{stats.dueB}B+{stats.dueG}G</span>
                      </div>
                    )}
                  </div>

                  <div className="ml-auto w-fit bg-[#001736] px-2.5 py-1 rounded-lg border border-amber-400/40 inline-flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-bold text-slate-200 whitespace-nowrap">Total Fees:</span>
                    <span className="text-xs sm:text-sm font-mono font-black text-amber-400 whitespace-nowrap">
                      {settings.currencySymbol || '₹'}{stats.totalFees.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Candidate Quick Table - Maximized Height */}
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
                  <h4 className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                    Enrolled Candidates ({stats.candidatesList.length})
                  </h4>
                  <span className="text-[11px] font-mono font-bold text-sky-300">
                    Free: {stats.freeCount}
                  </span>
                </div>
                {stats.candidatesList.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">
                    No candidates registered yet for this club.
                  </p>
                ) : (
                  <div
                    ref={summaryListContainerRef}
                    className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1 pb-2"
                  >
                    {stats.candidatesList.map((cand, idx) => {
                      const rowKey = `${cand.id || cand.chestNo || idx}-${idx}`;
                      const feeStUpper = (cand.feeStatus || '').toUpperCase();
                      const isDueStatus = feeStUpper.includes('DUE') || feeStUpper.includes('UNPAID');
                      const isFreeStatus = feeStUpper.includes('FREE') || feeStUpper.includes('EXEMPT');
                      const isPopupVisible = activeSummaryRowPopup?.key === rowKey;
                      const shortGender = getShortGenderDisplay(cand);
                      const rawHeight = cand.height?.trim() ? cand.height.trim() : 'ALL';
                      const enrolledEventsText = getEventsDisplay(cand);

                      return (
                        <div
                          key={rowKey}
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            if (activeSummaryRowPopup?.key === rowKey) {
                              setActiveSummaryRowPopup(null);
                              return;
                            }
                            const rowRect = e.currentTarget.getBoundingClientRect();
                            const containerRect = summaryListContainerRef.current?.getBoundingClientRect();
                            const spaceBelow = containerRect ? containerRect.bottom - rowRect.bottom : 100;
                            const spaceAbove = containerRect ? rowRect.top - containerRect.top : 0;
                            const placement: 'above' | 'below' =
                              spaceBelow >= 44 || spaceBelow >= spaceAbove ? 'below' : 'above';
                            setActiveSummaryRowPopup({ key: rowKey, placement });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (activeSummaryRowPopup?.key === rowKey) {
                                setActiveSummaryRowPopup(null);
                                return;
                              }
                              const rowRect = e.currentTarget.getBoundingClientRect();
                              const containerRect = summaryListContainerRef.current?.getBoundingClientRect();
                              const spaceBelow = containerRect ? containerRect.bottom - rowRect.bottom : 100;
                              const spaceAbove = containerRect ? rowRect.top - containerRect.top : 0;
                              const placement: 'above' | 'below' =
                                spaceBelow >= 44 || spaceBelow >= spaceAbove ? 'below' : 'above';
                              setActiveSummaryRowPopup({ key: rowKey, placement });
                            }
                          }}
                          className={`relative flex items-center justify-between px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors select-none ${
                            isPopupVisible
                              ? 'z-20 bg-[#002857] border-amber-400/70'
                              : 'bg-[#001736] hover:bg-[#00214a] border-[#123c73]'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate pr-2">
                            <span className="font-mono font-bold text-amber-400">
                              {mode === 'server' ? (cand.chestNo || (idx + 1)) : (cand.chestNo && Number(cand.chestNo) >= 101 ? cand.chestNo : (cand.localRecordNo || cand.chestNo || (idx + 1)))}
                            </span>
                            <span className="font-bold text-white uppercase truncate">
                              {cand.name}
                            </span>
                            <span className="text-[10px] text-slate-300 shrink-0">
                              ({shortGender}/{rawHeight})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-slate-200">
                              ₹{Number(cand.totalFees || 0).toFixed(0)}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              isDueStatus
                                ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                : isFreeStatus
                                ? 'bg-sky-950 text-sky-300 border border-sky-800'
                                : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            }`}>
                              {isDueStatus ? 'Due' : isFreeStatus ? 'Free' : 'Paid'}
                            </span>
                          </div>

                          {/* Flash Popup for Enrolled Events just above or below row */}
                          {isPopupVisible && (
                            <div
                              className={`absolute left-2 sm:left-3 max-w-[calc(100%-1rem)] z-30 pointer-events-none animate-in fade-in zoom-in-95 duration-150 ${
                                activeSummaryRowPopup.placement === 'above'
                                  ? 'bottom-full mb-1.5'
                                  : 'top-full mt-1.5'
                              }`}
                            >
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#002f6c] border border-amber-400 shadow-xl shadow-black/70 text-[11px] sm:text-xs">
                                <span className="text-slate-200 font-semibold shrink-0">Events:</span>
                                <span className="font-mono font-black text-amber-300 break-words">
                                  {enrolledEventsText}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Compact Modal Footer */}
            <div className="px-3.5 py-2 border-t border-[#123c73] bg-[#001736] flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowSummaryPopup(false);
                  setSummaryFeeDetail(null);
                  setActiveSummaryRowPopup(null);
                }}
                className="px-4 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-500 rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
