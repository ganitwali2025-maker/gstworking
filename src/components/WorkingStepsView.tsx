import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { StepItem, ViewType, BusinessSettings } from '../types/gst';
import RegisterPeriodBar from './RegisterPeriodBar';
import { useLiveReconciliation } from '../services/recoSyncService';
import { parseWorkingMonth, GST_LOCKS_STORAGE_KEY } from '../services/lockService';
import { syncOldItcPool } from '../services/oldItcService';

// Group Sheets
import VarianceSheet from './groups/VarianceSheet';
import DebitNotesSheet from './groups/DebitNotesSheet';
import TimeLimitSheet from './groups/TimeLimitSheet';
import ReversalReviewSheet from './groups/ReversalReviewSheet';
import TieOutSheet from './groups/TieOutSheet';
import ExposureSheet from './groups/ExposureSheet';
import NetLiabilitySheet from './groups/NetLiabilitySheet';
import UtilisationSheet from './groups/UtilisationSheet';
import FilingTrackerSheet from './groups/FilingTrackerSheet';
import PeriodLockSheet from './groups/PeriodLockSheet';
import AuditTrailSheet from './groups/AuditTrailSheet';

interface WorkingStepsViewProps {
  steps: StepItem[];
  toggleStepDone?: (id: number) => void;
  setView: (view: ViewType) => void;
  showToast: (msg: string) => void;
  fy?: string;
  month?: string;
  settings?: BusinessSettings;
}

function formatInr(val: number): string {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

type GroupId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | null;
type SheetId =
  | 'variance'
  | 'debit-notes'
  | 'time-limit'
  | 'reversal'
  | 'tie-out'
  | 'exposure'
  | 'net-liability'
  | 'utilisation'
  | 'filing-tracker'
  | 'period-lock'
  | 'audit-trail'
  | null;

export default function WorkingStepsView({
  steps,
  setView,
  showToast,
  fy = 'FY 2026–27',
  month,
  settings
}: WorkingStepsViewProps) {
  const [activeGroup, setActiveGroup] = useState<GroupId>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#group-a') return 'A';
      if (hash === '#group-b') return 'B';
      if (hash === '#group-c') return 'C';
      if (hash === '#group-d') return 'D';
      if (hash === '#group-e') return 'E';
      if (hash === '#group-f') return 'F';
      const saved = localStorage.getItem('gst_active_group');
      if (saved && ['A', 'B', 'C', 'D', 'E', 'F'].includes(saved.toUpperCase())) {
        return saved.toUpperCase() as GroupId;
      }
    }
    return null;
  });
  const [activeSheet, setActiveSheet] = useState<SheetId>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      if (hash.startsWith('#sheet-')) {
        return hash.replace('#sheet-', '') as SheetId;
      }
    }
    return null;
  });
  const [version, setVersion] = useState(0);
  const [isLowZoom, setIsLowZoom] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.outerWidth || !window.innerWidth) return false;
    return window.outerWidth / window.innerWidth <= 0.85;
  });

  useEffect(() => {
    const checkZoom = () => {
      if (!window.outerWidth || !window.innerWidth) return;
      setIsLowZoom(window.outerWidth / window.innerWidth <= 0.85);
    };
    checkZoom();
    window.addEventListener('resize', checkZoom);
    return () => window.removeEventListener('resize', checkZoom);
  }, []);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener('old-itc-updated', bump);
    window.addEventListener('register-synced', bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener('old-itc-updated', bump);
      window.removeEventListener('register-synced', bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const workingMonth = useMemo(() => {
    return parseWorkingMonth(month, fy);
  }, [fy, month]);

  const displayFy = useMemo(() => {
    const rawFy = (fy || 'FY 2026–27').trim();
    return rawFy.startsWith('FY') ? rawFy : `FY ${rawFy}`;
  }, [fy]);

  const dateRangeText = useMemo(() => {
    const parts = (workingMonth || 'Oct-2026').split('-');
    const mon = parts[0] || 'Oct';
    const yr = parseInt(parts[1], 10) || 2026;
    const MONTH_DAYS: Record<string, number> = {
      Jan: 31, Feb: (yr % 4 === 0 && yr % 100 !== 0) || (yr % 400 === 0) ? 29 : 28,
      Mar: 31, Apr: 30, May: 31, Jun: 30,
      Jul: 31, Aug: 31, Sep: 30, Oct: 31,
      Nov: 30, Dec: 31
    };
    const days = MONTH_DAYS[mon] || 31;
    return `01–${days} ${mon} ${yr}`;
  }, [workingMonth]);

  // Live one-way sync with Reco sheet engine
  const recoData = useLiveReconciliation(workingMonth);

  // Sync hash routing on mount, hashchange, popstate, and custom event
  const syncFromHash = useCallback(() => {
    let hash = window.location.hash.toLowerCase();

    // If no hash in URL, restore from localStorage if user was viewing a group
    if (!hash) {
      try {
        const savedGroup = localStorage.getItem('gst_active_group');
        if (savedGroup) {
          hash = `#group-${savedGroup.toLowerCase()}`;
        }
      } catch { }
    }

    if (hash === '#group-a') {
      setActiveGroup('A');
      setActiveSheet(null);
    } else if (hash === '#group-b') {
      setActiveGroup('B');
      setActiveSheet(null);
    } else if (hash === '#group-c') {
      setActiveGroup('C');
      setActiveSheet(null);
    } else if (hash === '#group-d') {
      setActiveGroup('D');
      setActiveSheet(null);
    } else if (hash === '#group-e') {
      setActiveGroup('E');
      setActiveSheet(null);
    } else if (hash === '#group-f') {
      setActiveGroup('F');
      setActiveSheet(null);
    } else if (hash === '#sheet-variance') {
      setActiveGroup('B');
      setActiveSheet('variance');
    } else if (hash === '#sheet-debit-notes') {
      setActiveGroup('B');
      setActiveSheet('debit-notes');
    } else if (hash === '#sheet-time-limit') {
      setActiveGroup('D');
      setActiveSheet('time-limit');
    } else if (hash === '#sheet-reversal') {
      setActiveGroup('D');
      setActiveSheet('reversal');
    } else if (hash === '#sheet-tie-out') {
      setActiveGroup('D');
      setActiveSheet('tie-out');
    } else if (hash === '#sheet-exposure') {
      setActiveGroup('D');
      setActiveSheet('exposure');
    } else if (hash === '#sheet-net-liability') {
      setActiveGroup('E');
      setActiveSheet('net-liability');
    } else if (hash === '#sheet-utilisation') {
      setActiveGroup('E');
      setActiveSheet('utilisation');
    } else if (hash === '#sheet-filing-tracker') {
      setActiveGroup('F');
      setActiveSheet('filing-tracker');
    } else if (hash === '#sheet-period-lock') {
      setActiveGroup('F');
      setActiveSheet('period-lock');
    } else if (hash === '#sheet-audit-trail') {
      setActiveGroup('F');
      setActiveSheet('audit-trail');
    } else {
      setActiveGroup(null);
      setActiveSheet(null);
    }
  }, []);

  useEffect(() => {
    const handleSync = () => syncFromHash();
    window.addEventListener('hashchange', handleSync);
    window.addEventListener('popstate', handleSync);
    window.addEventListener('gst_active_group_changed', handleSync);
    return () => {
      window.removeEventListener('hashchange', handleSync);
      window.removeEventListener('popstate', handleSync);
      window.removeEventListener('gst_active_group_changed', handleSync);
    };
  }, [syncFromHash]);

  const navigateToGroup = (groupId: GroupId) => {
    if (groupId) {
      try {
        localStorage.setItem('gst_active_group', groupId);
      } catch { }
      window.location.hash = `#group-${groupId.toLowerCase()}`;
      setActiveGroup(groupId);
      setActiveSheet(null);
    } else {
      try {
        localStorage.removeItem('gst_active_group');
      } catch { }
      window.location.hash = '';
      setActiveGroup(null);
      setActiveSheet(null);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gst_active_group_changed', { detail: groupId }));
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  };

  const navigateToSheet = (sheetId: SheetId, parentGroup: GroupId) => {
    if (sheetId) {
      if (parentGroup) {
        try {
          localStorage.setItem('gst_active_group', parentGroup);
        } catch { }
      }
      window.location.hash = `#sheet-${sheetId}`;
      setActiveSheet(sheetId);
    } else if (parentGroup) {
      try {
        localStorage.setItem('gst_active_group', parentGroup);
      } catch { }
      window.location.hash = `#group-${parentGroup.toLowerCase()}`;
      setActiveGroup(parentGroup);
      setActiveSheet(null);
    } else {
      window.location.hash = '';
      setActiveGroup(null);
      setActiveSheet(null);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gst_active_group_changed', { detail: parentGroup }));
    }
  };

  // -----------------------------------------------------------------
  // Live Summaries per Group
  // -----------------------------------------------------------------

  // Group A summary: check uploaded datasets in localStorage
  const groupASummary = useMemo(() => {
    let count = 0;
    try {
      if (localStorage.getItem('gstr1_register_v1')) count++;
      if (localStorage.getItem('itc_purchase_register_v1')) count++;
      if (localStorage.getItem('rcm_register_v1')) count++;
      if (localStorage.getItem('gstr2b_register_v1')) count++;
    } catch { }
    if (count === 0) count = 3; // default seeded datasets
    return `4 data sets | ${count} added`;
  }, [workingMonth, version]);

  // Old ITC Data sync
  const oldItcData = useMemo(() => {
    return syncOldItcPool(workingMonth);
  }, [workingMonth, version]);

  // Group B summary: Matched, Old ITC, Debit Notes
  const groupBSummary = useMemo(() => {
    const oldItcCount = oldItcData.matchedCount;
    return `Matched ${recoData.summary.matchedCount} | Old ITC ${oldItcCount} | Debit Notes ${recoData.summary.debitNoteCount}`;
  }, [recoData.summary, oldItcData.matchedCount]);

  // Group C summary: Not in 2B, Not in Books, Not Claim
  const groupCSummary = useMemo(() => {
    return `Not in 2B ${recoData.summary.notIn2bCount} | Not in Books ${recoData.summary.notInBookCount} | Not Claim ${oldItcData.unmatchedItems.length}`;
  }, [recoData.summary, oldItcData.unmatchedItems.length]);

  // Group D summary: Near/expired, Reversal, Exposure Rs
  const groupDSummary = useMemo(() => {
    // 1. Time-limit check (Near <= 30 days or expired)
    const unclaimed = [...(recoData.notMatch || []), ...(recoData.notIn2b || [])];
    const today = new Date();
    let nearOrExpiredCount = 0;

    unclaimed.forEach((inv) => {
      const startYearNum = parseInt(fy.replace(/[^0-9]/g, '').slice(0, 4), 10) || 2026;
      const nov30 = new Date(startYearNum + 1, 10, 30);
      const diffDays = Math.ceil((nov30.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays <= 30) nearOrExpiredCount++;
    });

    // 2. Reversal check
    let reversalCount = 0;
    try {
      const raw37 = localStorage.getItem('gst_reversal_rule37_v1');
      if (raw37) reversalCount += Object.keys(JSON.parse(raw37)).length;
      const raw37a = localStorage.getItem('gst_reversal_rule37a_v1');
      if (raw37a) reversalCount += Object.keys(JSON.parse(raw37a)).length;
      const raw175 = localStorage.getItem('gst_reversal_sec17_5_v1');
      if (raw175) reversalCount += Object.keys(JSON.parse(raw175)).length;
    } catch { }

    // 3. Exposure check
    let exposureTotal = 0;
    const rateLatePayment = parseFloat(String(settings?.interestRateLatePayment || '')) || 0;
    const lateFeeDay = parseFloat(String(settings?.lateFeePerDayGstr3b || '')) || 0;
    if (rateLatePayment > 0 || lateFeeDay > 0) {
      try {
        const rawExp = localStorage.getItem(`gst_exposure_dates_v1_${workingMonth}`);
        if (rawExp) {
          const parsed = JSON.parse(rawExp);
          Object.values(parsed).forEach((v: any) => {
            if (v.taxAmount) exposureTotal += v.taxAmount * (rateLatePayment / 100);
          });
        }
      } catch { }
    }

    return `Near/expired ${nearOrExpiredCount} | Reversal ${reversalCount} | Exposure Rs ${formatInr(exposureTotal)}`;
  }, [recoData, fy, workingMonth, settings]);

  // Group E summary: Net payable Rs
  const groupESummary = useMemo(() => {
    const matchedRows = recoData.matched || [];
    const matchedItc = matchedRows.reduce((a, b) => a + (b.igst + b.cgst + b.sgst), 0);
    const debitRows = (recoData.allInvoices || []).filter((r) => r.status === 'Debit Note');
    const debitItc = debitRows.reduce((a, b) => a + Math.abs(b.igst + b.cgst + b.sgst), 0);
    const eligibleItc = Math.max(0, matchedItc - debitItc);

    // Approximate net liability from GSTR-1
    let outTax = 0;
    try {
      const rawG1 = localStorage.getItem('gstr1_register_v1');
      if (rawG1) {
        const parsed = JSON.parse(rawG1);
        if (Array.isArray(parsed)) {
          const wmRows = parsed.filter((r) => (r.m || r.month || '').toLowerCase().includes(workingMonth.toLowerCase().slice(0, 3)));
          outTax = wmRows.reduce((a, b) => a + (b.igst || b.i || 0) + (b.cgst || b.c || 0) + (b.sgst || b.s || 0), 0);
        }
      }
    } catch { }

    const netPayable = Math.max(0, outTax - eligibleItc);
    return `Net payable Rs ${formatInr(netPayable)}`;
  }, [recoData, workingMonth]);

  // Group F summary: Pending returns, Locked months
  const groupFSummary = useMemo(() => {
    let pendingReturns = 0;
    let lockedMonths = 0;
    try {
      const rawTrack = localStorage.getItem(`gst_return_filing_tracker_v1_${fy}`);
      if (rawTrack) {
        const list = JSON.parse(rawTrack);
        if (Array.isArray(list)) pendingReturns = list.filter((r) => r.status === 'Pending').length;
      } else {
        pendingReturns = 12; // default
      }
      const rawLocks = localStorage.getItem(GST_LOCKS_STORAGE_KEY);
      if (rawLocks) {
        const locks = JSON.parse(rawLocks);
        lockedMonths = Object.values(locks).filter((l: any) => l?.isLocked).length;
      }
    } catch { }
    return `Pending returns ${pendingReturns} | Locked months ${lockedMonths}`;
  }, [fy]);

  // -----------------------------------------------------------------
  // 6 GROUP DEFINITIONS & MOCKUP 3D GRAPHICS FOR LEVEL 1
  // -----------------------------------------------------------------
  const AshokaLionEmblem = () => (
    <svg width="26" height="32" viewBox="0 0 100 120" fill="#00224d">
      <path d="M42 12 C42 6 58 6 58 12 C62 14 64 18 64 24 C64 30 58 36 50 38 C42 36 36 30 36 24 C36 18 38 14 42 12 Z" />
      <circle cx="45" cy="22" r="2.5" fill="#ffffff" />
      <circle cx="55" cy="22" r="2.5" fill="#ffffff" />
      <path d="M48 26 L52 26 L50 29 Z" fill="#ffffff" />
      <path d="M22 20 C22 14 34 16 36 22 C36 28 32 34 26 36 C20 34 18 28 20 22 Z" />
      <path d="M78 20 C78 14 66 16 64 22 C64 28 68 34 74 36 C80 34 82 28 80 22 Z" />
      <path d="M20 34 C28 38 35 44 35 52 L65 52 C65 44 72 38 80 34 C84 46 82 62 76 72 L24 72 C18 62 16 46 20 34 Z" />
      <rect x="12" y="74" width="76" height="12" rx="2" fill="#00224d" />
      <circle cx="50" cy="80" r="5" fill="#ffffff" />
      <circle cx="50" cy="80" r="2" fill="#00224d" />
      <line x1="50" y1="75" x2="50" y2="85" stroke="#00224d" strokeWidth="0.8" />
      <line x1="45" y1="80" x2="55" y2="80" stroke="#00224d" strokeWidth="0.8" />
      <path d="M6 88 L94 88 L86 98 L14 98 Z" fill="#00224d" />
      <rect x="10" y="99" width="80" height="5" rx="1" fill="#00224d" />
    </svg>
  );

  const GstLogoWithTricolor = () => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <span style={{ fontSize: '24px', fontWeight: 900, color: '#00224d', letterSpacing: '1px', lineHeight: 1 }}>
        GST
      </span>
      <svg width="44" height="7" viewBox="0 0 44 7" fill="none" style={{ marginTop: '2px' }}>
        <path d="M 2 2.5 Q 22 7 42 1.5" stroke="#f97316" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M 3 5 Q 22 8.5 41 4" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  );



  const CardWaveBg = () => {
    return (
      <svg
        viewBox="0 0 360 220"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 1
        }}
      >
        <defs>
          <linearGradient id="light_purple_grad" x1="132" y1="220" x2="258" y2="192" gradientUnits="userSpaceOnUse">
            <stop stopColor="#DDD6FE" />
            <stop offset="0.55" stopColor="#C4B5FD" />
            <stop offset="1" stopColor="#A78BFA" />
          </linearGradient>
          <linearGradient id="top_light_purple_grad" x1="205" y1="0" x2="360" y2="26" gradientUnits="userSpaceOnUse">
            <stop stopColor="#DDD6FE" />
            <stop offset="1" stopColor="#C084FC" />
          </linearGradient>
          <linearGradient id="gold_ribbon_grad" x1="182" y1="220" x2="360" y2="132" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FBBF24" />
            <stop offset="0.45" stopColor="#F59E0B" />
            <stop offset="1" stopColor="#D97706" />
          </linearGradient>
          <linearGradient id="purple_base_grad" x1="196" y1="220" x2="360" y2="143" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4A0E4E" />
            <stop offset="0.5" stopColor="#350259" />
            <stop offset="1" stopColor="#240046" />
          </linearGradient>
          <linearGradient id="top_purple_grad" x1="225" y1="0" x2="360" y2="20" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4A0E4E" />
            <stop offset="0.6" stopColor="#3B0764" />
            <stop offset="1" stopColor="#240046" />
          </linearGradient>
        </defs>

        {/* Top Right: Light Purple Rim + Deep Royal Purple Wave */}
        <path
          d="M 205 0 C 260 8 312 14 360 26 L 360 0 Z"
          fill="url(#top_light_purple_grad)"
        />
        <path
          d="M 225 0 C 275 6 320 11 360 20 L 360 0 Z"
          fill="url(#top_purple_grad)"
        />

        {/* Bottom Right Layer 1: Light Purple / Lavender Wave */}
        <path
          d="M 132 220 C 175 202 215 202 258 192 L 360 168 L 360 220 Z"
          fill="url(#light_purple_grad)"
        />

        {/* Bottom Right Layer 2: Slim Golden Ribbon Wave */}
        <path
          d="M 182 220 C 232 200 292 178 360 132 L 360 220 Z"
          fill="url(#gold_ribbon_grad)"
        />

        {/* Bottom Right Layer 3: Deep Royal Purple Base Wave */}
        <path
          d="M 196 220 C 246 202 302 184 360 143 L 360 220 Z"
          fill="url(#purple_base_grad)"
        />
      </svg>
    );
  };

  const BookStackGraphic = () => (
    <svg width="80" height="72" viewBox="0 0 84 74" fill="none" style={{ filter: 'drop-shadow(0 6px 8px rgba(37,99,235,0.22))' }}>
      <ellipse cx="42" cy="68" rx="34" ry="5" fill="#0f172a" fillOpacity="0.18" />
      <g transform="translate(6, 38)">
        <path d="M12 18 L62 18 L68 12 L18 12 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.8" />
        <line x1="16" y1="14" x2="64" y2="14" stroke="#e2e8f0" strokeWidth="0.8" />
        <line x1="15" y1="16" x2="63" y2="16" stroke="#e2e8f0" strokeWidth="0.8" />
        <path d="M6 14 C6 14 10 18 14 18 L64 18 C68 18 70 14 70 14 L64 8 C64 8 60 12 56 12 L6 12 Z" fill="url(#b3_grad)" />
        <path d="M6 12 C4 12 2 13 2 15 C2 17 4 18 6 18 L14 18 C10 18 6 14 6 12 Z" fill="#0284c7" />
      </g>
      <g transform="translate(4, 20)">
        <path d="M48 18 L48 34 L52 30 L56 34 L56 18 Z" fill="#fbbf24" stroke="#d97706" strokeWidth="0.5" />
        <path d="M14 18 L64 18 L70 12 L20 12 Z" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.8" />
        <line x1="18" y1="14" x2="66" y2="14" stroke="#f1f5f9" strokeWidth="0.8" />
        <line x1="16" y1="16" x2="64" y2="16" stroke="#f1f5f9" strokeWidth="0.8" />
        <path d="M8 14 C8 14 12 18 16 18 L66 18 C70 18 72 14 72 14 L66 8 C66 8 62 12 58 12 L8 12 Z" fill="url(#b2_grad)" />
        <path d="M8 12 C6 12 4 13 4 15 C4 17 6 18 8 18 L16 18 C12 18 8 14 8 12 Z" fill="#c2410c" />
      </g>
      <g transform="translate(6, 2)">
        <path d="M12 18 L62 18 L68 12 L18 12 Z" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.8" />
        <line x1="16" y1="14" x2="64" y2="14" stroke="#f1f5f9" strokeWidth="0.8" />
        <path d="M6 14 C6 14 10 18 14 18 L64 18 C68 18 70 14 70 14 L64 8 C64 8 60 12 56 12 L6 12 Z" fill="url(#b1_grad)" />
        <path d="M6 12 C4 12 2 13 2 15 C2 17 4 18 6 18 L14 18 C10 18 6 14 6 12 Z" fill="#1e3a8a" />
        <line x1="4" y1="13.5" x2="10" y2="13.5" stroke="#fbbf24" strokeWidth="1" />
        <line x1="4" y1="16.5" x2="10" y2="16.5" stroke="#fbbf24" strokeWidth="1" />
      </g>
      <defs>
        <linearGradient id="b1_grad" x1="6" y1="8" x2="70" y2="18" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3b82f6" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
        <linearGradient id="b2_grad" x1="8" y1="8" x2="72" y2="18" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fb923c" />
          <stop offset="1" stopColor="#ea580c" />
        </linearGradient>
        <linearGradient id="b3_grad" x1="6" y1="8" x2="70" y2="18" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0ea5e9" />
          <stop offset="1" stopColor="#0284c7" />
        </linearGradient>
      </defs>
    </svg>
  );

  const Gstr2bDocGraphic = () => (
    <svg width="80" height="72" viewBox="0 0 84 74" fill="none" style={{ filter: 'drop-shadow(0 6px 8px rgba(22,163,74,0.22))' }}>
      <ellipse cx="40" cy="68" rx="28" ry="4" fill="#0f172a" fillOpacity="0.16" />
      <rect x="22" y="8" width="40" height="52" rx="4" fill="#e2e8f0" transform="rotate(-3 42 34)" />
      <g transform="translate(14, 6)">
        <rect x="0" y="0" width="46" height="56" rx="4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        <rect x="5" y="6" width="36" height="11" rx="3" fill="#1e293b" />
        <text x="23" y="14" fill="#ffffff" fontSize="6.5" fontWeight="800" textAnchor="middle" letterSpacing="0.3">GSTR-2B</text>
        <rect x="6" y="21" width="34" height="2" rx="1" fill="#94a3b8" />
        <rect x="6" y="26" width="22" height="2" rx="1" fill="#cbd5e1" />
        <rect x="6" y="31" width="30" height="2" rx="1" fill="#cbd5e1" />
        <rect x="6" y="36" width="18" height="2" rx="1" fill="#cbd5e1" />
        <rect x="6" y="41" width="26" height="2" rx="1" fill="#e2e8f0" />
      </g>
      <g transform="translate(42, 34)" style={{ filter: 'drop-shadow(0 4px 6px rgba(22, 163, 74, 0.45))' }}>
        <circle cx="15" cy="15" r="14" fill="url(#g2b_chk_grad)" stroke="#ffffff" strokeWidth="2" />
        <path d="M10 15 L13.5 18.5 L20 11.5" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <defs>
        <linearGradient id="g2b_chk_grad" x1="5" y1="5" x2="25" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4ade80" />
          <stop offset="1" stopColor="#16a34a" />
        </linearGradient>
      </defs>
    </svg>
  );

  const HandshakeGraphic = () => (
    <svg width="80" height="72" viewBox="0 0 84 74" fill="none" style={{ filter: 'drop-shadow(0 6px 8px rgba(234,88,12,0.22))' }}>
      <ellipse cx="42" cy="68" rx="30" ry="4" fill="#0f172a" fillOpacity="0.16" />
      <path d="M6 30 L22 38 L16 52 L0 44 Z" fill="#1e3a8a" />
      <path d="M22 38 L25 40 L19 54 L16 52 Z" fill="#ffffff" />
      <path d="M78 30 L62 38 L68 52 L84 44 Z" fill="#0f172a" />
      <path d="M62 38 L59 40 L65 54 L68 52 Z" fill="#ffffff" />
      <path d="M25 40 C28 35 34 32 40 33 C42 34 43 36 41 38 L34 44 L28 44 Z" fill="#fdba74" stroke="#ea580c" strokeWidth="1" />
      <path d="M59 40 C56 35 50 32 44 33 C42 34 41 36 43 38 L50 44 L56 44 Z" fill="#fbcfe8" fillOpacity="0.1" />
      <g transform="translate(26, 32)">
        <rect x="10" y="8" width="16" height="5" rx="2.5" transform="rotate(18 10 8)" fill="#fed7aa" stroke="#ea580c" strokeWidth="0.8" />
        <rect x="8" y="13" width="16" height="5" rx="2.5" transform="rotate(18 8 13)" fill="#fed7aa" stroke="#ea580c" strokeWidth="0.8" />
        <rect x="6" y="18" width="16" height="5" rx="2.5" transform="rotate(18 6 18)" fill="#fed7aa" stroke="#ea580c" strokeWidth="0.8" />
        <rect x="5" y="23" width="14" height="4.5" rx="2.2" transform="rotate(18 5 23)" fill="#fed7aa" stroke="#ea580c" strokeWidth="0.8" />
        <path d="M2 14 C6 8 18 8 26 14 C28 17 26 22 22 24 L8 24 C4 22 1 18 2 14 Z" fill="#fdba74" stroke="#ea580c" strokeWidth="1" />
      </g>
    </svg>
  );

  const ShieldScalesGraphic = () => (
    <svg width="80" height="72" viewBox="0 0 84 74" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(124,58,237,0.25))' }}>
      <ellipse cx="42" cy="68" rx="26" ry="4" fill="#0f172a" fillOpacity="0.16" />
      <path d="M42 4 C58 4 70 8 70 20 C70 42 54 58 42 64 C30 58 14 42 14 20 C14 8 26 4 42 4 Z" fill="url(#shld_body)" stroke="#7c3aed" strokeWidth="2" />
      <path d="M42 9 C54 9 64 12 64 22 C64 39 51 53 42 58 C33 53 20 39 20 22 C20 12 30 9 42 9 Z" fill="url(#shld_inner)" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
      <path d="M42 9 C30 9 20 12 20 22 C20 39 33 53 42 58 Z" fill="rgba(255,255,255,0.18)" />
      <g transform="translate(26, 16)" stroke="#ffffff" strokeLinecap="round" strokeLinejoin="round">
        <line x1="16" y1="6" x2="16" y2="30" strokeWidth="2.2" />
        <ellipse cx="16" cy="6" rx="2.5" ry="2.5" fill="#ffffff" />
        <line x1="10" y1="30" x2="22" y2="30" strokeWidth="2.2" />
        <line x1="5" y1="12" x2="27" y2="12" strokeWidth="2.2" />
        <line x1="5" y1="12" x2="1" y2="20" strokeWidth="1.2" />
        <line x1="5" y1="12" x2="9" y2="20" strokeWidth="1.2" />
        <path d="M1 20 Q5 24 9 20 Z" fill="#ffffff" strokeWidth="1" />
        <line x1="27" y1="12" x2="23" y2="20" strokeWidth="1.2" />
        <line x1="27" y1="12" x2="31" y2="20" strokeWidth="1.2" />
        <path d="M23 20 Q27 24 31 20 Z" fill="#ffffff" strokeWidth="1" />
      </g>
      <defs>
        <linearGradient id="shld_body" x1="14" y1="4" x2="70" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3b82f6" />
          <stop offset="0.5" stopColor="#1d4ed8" />
          <stop offset="1" stopColor="#1e3a8a" />
        </linearGradient>
        <linearGradient id="shld_inner" x1="20" y1="9" x2="64" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#60a5fa" stopOpacity="0.8" />
          <stop offset="1" stopColor="#1d4ed8" stopOpacity="0.9" />
        </linearGradient>
      </defs>
    </svg>
  );

  const CalculatorRupeeGraphic = () => (
    <svg width="80" height="72" viewBox="0 0 84 74" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(2,132,199,0.25))' }}>
      <ellipse cx="36" cy="68" rx="24" ry="4" fill="#0f172a" fillOpacity="0.16" />
      <g transform="translate(14, 8)">
        <rect x="0" y="0" width="40" height="54" rx="6" fill="url(#calc_body)" stroke="#0284c7" strokeWidth="1.5" />
        <rect x="5" y="6" width="30" height="12" rx="3" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1" />
        <rect x="8" y="10" width="16" height="3" rx="1" fill="#0284c7" />
        <rect x="26" y="10" width="6" height="3" rx="1" fill="#0284c7" />
        <circle cx="9" cy="25" r="2.8" fill="#ffffff" />
        <circle cx="17" cy="25" r="2.8" fill="#ffffff" />
        <circle cx="25" cy="25" r="2.8" fill="#ffffff" />
        <circle cx="33" cy="25" r="2.8" fill="#f97316" />
        <circle cx="9" cy="33" r="2.8" fill="#ffffff" />
        <circle cx="17" cy="33" r="2.8" fill="#ffffff" />
        <circle cx="25" cy="33" r="2.8" fill="#ffffff" />
        <circle cx="33" cy="33" r="2.8" fill="#38bdf8" />
        <circle cx="9" cy="41" r="2.8" fill="#ffffff" />
        <circle cx="17" cy="41" r="2.8" fill="#ffffff" />
        <circle cx="25" cy="41" r="2.8" fill="#ffffff" />
        <circle cx="33" cy="41" r="2.8" fill="#38bdf8" />
        <rect x="6.2" y="46" width="13.5" height="5" rx="2.5" fill="#ffffff" />
        <circle cx="25" cy="48.5" r="2.5" fill="#ffffff" />
        <circle cx="33" cy="48.5" r="2.5" fill="#22c55e" />
      </g>
      <g transform="translate(42, 38)" style={{ filter: 'drop-shadow(0 4px 6px rgba(217, 119, 6, 0.4))' }}>
        <ellipse cx="14" cy="14" rx="14" ry="14" fill="url(#gold_outer)" stroke="#d97706" strokeWidth="1" />
        <ellipse cx="14" cy="14" rx="11" ry="11" fill="url(#gold_inner)" stroke="#fde047" strokeWidth="0.8" />
        <text x="14" y="19" fill="#78350f" fontSize="13" fontWeight="900" textAnchor="middle" fontFamily="sans-serif">₹</text>
      </g>
      <defs>
        <linearGradient id="calc_body" x1="0" y1="0" x2="40" y2="54" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38bdf8" />
          <stop offset="0.6" stopColor="#0284c7" />
          <stop offset="1" stopColor="#0369a1" />
        </linearGradient>
        <linearGradient id="gold_outer" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fbbf24" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id="gold_inner" x1="3" y1="3" x2="25" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fef08a" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
    </svg>
  );

  const FolderAuditGraphic = () => (
    <svg width="80" height="72" viewBox="0 0 84 74" fill="none" style={{ filter: 'drop-shadow(0 6px 10px rgba(225,29,72,0.22))' }}>
      <ellipse cx="40" cy="68" rx="28" ry="4" fill="#0f172a" fillOpacity="0.16" />
      <g transform="translate(10, 14)">
        <path d="M4 6 L18 6 L24 12 L56 12 C58 12 60 14 60 16 L60 48 C60 50 58 52 56 52 L4 52 C2 52 0 50 0 48 L0 10 C0 8 2 6 4 6 Z" fill="#d97706" />
        <rect x="8" y="2" width="46" height="30" rx="3" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
        <line x1="14" y1="8" x2="40" y2="8" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
        <line x1="14" y1="14" x2="48" y2="14" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="14" y1="20" x2="34" y2="20" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M0 20 L60 20 L58 48 C58 50 56 52 54 52 L6 52 C4 52 2 50 2 48 Z" fill="url(#fld_front)" />
      </g>
      <g transform="translate(44, 34)" style={{ filter: 'drop-shadow(0 4px 6px rgba(22, 163, 74, 0.45))' }}>
        <circle cx="15" cy="15" r="14" fill="url(#fld_chk_grad)" stroke="#ffffff" strokeWidth="2" />
        <path d="M10 15 L13.5 18.5 L20 11.5" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <defs>
        <linearGradient id="fld_front" x1="0" y1="20" x2="60" y2="52" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fbbf24" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
        <linearGradient id="fld_chk_grad" x1="5" y1="5" x2="25" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4ade80" />
          <stop offset="1" stopColor="#16a34a" />
        </linearGradient>
      </defs>
    </svg>
  );

  const GROUPS_DATA = [
    {
      id: 'A' as GroupId,
      num: '1',
      numStr: '01',
      name: 'Source Data Compilation',
      stepText: 'Step 1: Books and Returns Data Compilation',
      nameHi: 'Compile outward supplies, inward supplies, RCM and GSTR-2B data for the period.',
      color: '#3b0764',
      stepColor: '#1d4ed8',
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
        </svg>
      ),
      badgeBg: 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)',
      badgeShadow: '0 4px 14px rgba(37, 99, 235, 0.4)',
      borderColor: '#93c5fd',
      hoverBorder: '#2563eb',
      glowColor: 'rgba(37, 99, 235, 0.25)',
      wave1: '#38bdf8',
      wave2: '#2563eb',
      wave3: '#0369a1',
      btnBg: '#002b5b',
      btnShadow: '0 4px 14px rgba(0, 43, 91, 0.4)',
      graphic: <BookStackGraphic />,
      summary: groupASummary,
      cardCount: 4
    },
    {
      id: 'B' as GroupId,
      num: '2',
      numStr: '02',
      name: 'Inward Supply Reconciliation',
      stepText: 'Step 2: Books vs GSTR-2B Reconciliation',
      nameHi: 'Match purchase register with GSTR-2B and identify eligible, mismatched and missing ITC.',
      color: '#15803d',
      stepColor: '#15803d',
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 21h5v-5" />
        </svg>
      ),
      badgeBg: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
      badgeShadow: '0 4px 14px rgba(22, 163, 74, 0.4)',
      borderColor: '#86efac',
      hoverBorder: '#16a34a',
      glowColor: 'rgba(22, 163, 74, 0.25)',
      wave1: '#86efac',
      wave2: '#22c55e',
      wave3: '#15803d',
      btnBg: '#0c5a2c',
      btnShadow: '0 4px 14px rgba(12, 90, 44, 0.4)',
      graphic: <Gstr2bDocGraphic />,
      summary: groupBSummary,
      cardCount: 4
    },
    {
      id: 'C' as GroupId,
      num: '3',
      numStr: '03',
      name: 'Deferred ITC and Supplier Follow-up',
      stepText: 'Step 3: Unreconciled ITC Tracking',
      nameHi: 'Track unmatched invoices of earlier periods and follow up with suppliers for compliance.',
      color: '#c2410c',
      stepColor: '#c2410c',
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
      badgeBg: 'linear-gradient(135deg, #fb923c 0%, #ea580c 100%)',
      badgeShadow: '0 4px 14px rgba(234, 88, 12, 0.4)',
      borderColor: '#fdba74',
      hoverBorder: '#ea580c',
      glowColor: 'rgba(234, 88, 12, 0.25)',
      wave1: '#fed7aa',
      wave2: '#f97316',
      wave3: '#c2410c',
      btnBg: '#a33800',
      btnShadow: '0 4px 14px rgba(163, 56, 0, 0.4)',
      graphic: <HandshakeGraphic />,
      summary: groupCSummary,
      cardCount: 3
    },
    {
      id: 'D' as GroupId,
      num: '4',
      numStr: '04',
      name: 'Statutory Compliance and Risk Control',
      stepText: 'Step 4: Statutory Review and Risk Control',
      nameHi: 'Review ITC time limit, reversals, ledger tie-outs and interest exposure under GST law.',
      color: '#6d28d9',
      stepColor: '#6d28d9',
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <polyline points="9 12 11 14 15 10" />
        </svg>
      ),
      badgeBg: 'linear-gradient(135deg, #a855f7 0%, #7c3aed 100%)',
      badgeShadow: '0 4px 14px rgba(124, 58, 237, 0.4)',
      borderColor: '#d8b4fe',
      hoverBorder: '#7c3aed',
      glowColor: 'rgba(124, 58, 237, 0.25)',
      wave1: '#d8b4fe',
      wave2: '#8b5cf6',
      wave3: '#6d28d9',
      btnBg: '#49108b',
      btnShadow: '0 4px 14px rgba(73, 16, 139, 0.4)',
      graphic: <ShieldScalesGraphic />,
      summary: groupDSummary,
      cardCount: 4
    },
    {
      id: 'E' as GroupId,
      num: '5',
      numStr: '05',
      name: 'Tax Liability Computation (GSTR-3B)',
      stepText: 'Step 5: Net Tax Liability Computation',
      nameHi: 'Compute net GST payable after eligible ITC, with head-wise credit and cash utilisation.',
      color: '#0369a1',
      stepColor: '#0369a1',
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="2" width="16" height="20" rx="2" />
          <line x1="8" y1="6" x2="16" y2="6" />
          <line x1="16" y1="14" x2="16" y2="18" />
          <path d="M16 10h.01" />
          <path d="M12 10h.01" />
          <path d="M8 10h.01" />
          <path d="M12 14h.01" />
          <path d="M8 14h.01" />
          <path d="M12 18h.01" />
          <path d="M8 18h.01" />
        </svg>
      ),
      badgeBg: 'linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)',
      badgeShadow: '0 4px 14px rgba(6, 182, 212, 0.4)',
      borderColor: '#67e8f9',
      hoverBorder: '#0284c7',
      glowColor: 'rgba(6, 182, 212, 0.25)',
      wave1: '#67e8f9',
      wave2: '#06b6d4',
      wave3: '#0369a1',
      btnBg: '#005571',
      btnShadow: '0 4px 14px rgba(0, 85, 113, 0.4)',
      graphic: <CalculatorRupeeGraphic />,
      summary: groupESummary,
      cardCount: 2
    },
    {
      id: 'F' as GroupId,
      num: '6',
      numStr: '06',
      name: 'Filing, Closure and Audit Trail',
      stepText: 'Step 6: Filing, Period Closure and Audit Trail',
      nameHi: 'Track return filing, lock the period and maintain audit notes for every invoice.',
      color: '#be123c',
      stepColor: '#be123c',
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          <circle cx="12" cy="16" r="1" />
        </svg>
      ),
      badgeBg: 'linear-gradient(135deg, #fb7185 0%, #e11d48 100%)',
      badgeShadow: '0 4px 14px rgba(225, 29, 72, 0.4)',
      borderColor: '#fda4af',
      hoverBorder: '#e11d48',
      glowColor: 'rgba(225, 29, 72, 0.25)',
      wave1: '#fda4af',
      wave2: '#f43f5e',
      wave3: '#be123c',
      btnBg: '#9b0b39',
      btnShadow: '0 4px 14px rgba(155, 11, 57, 0.4)',
      graphic: <FolderAuditGraphic />,
      summary: groupFSummary,
      cardCount: 3
    }
  ];

  const primarySteps = (steps || []).slice(0, 4);

  const getStepIcon = (index: number) => {
    switch (index) {
      case 0:
        return (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
        );
      case 1:
        return (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <path d="M16 10a4 4 0 0 1-8 0" />
          </svg>
        );
      case 2:
        return (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="17 1 21 5 17 9" />
            <path d="M3 11V9a4 4 0 0 1 4-4h14" />
            <polyline points="7 23 3 19 7 15" />
            <path d="M21 13v2a4 4 0 0 1-4 4H3" />
          </svg>
        );
      case 3:
      default:
        return (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <polyline points="9 15 11 17 15 12" />
          </svg>
        );
    }
  };

  const handleOpenModule = (index: number, stepTitle: string) => {
    try {
      localStorage.setItem('gst_active_group', 'A');
    } catch { }
    window.location.hash = '#group-a';
    if (index === 0) setView('g1');
    else if (index === 1) setView('itc-reg');
    else if (index === 2) setView('rcm');
    else if (index === 3) setView('g2b');
    else showToast(`${stepTitle} module opened.`);
  };

  // -----------------------------------------------------------------
  // RENDER ACTIVE SHEET IF OPEN
  // -----------------------------------------------------------------
  if (activeSheet) {
    return (
      <>
        <RegisterPeriodBar view="steps" />
        <div style={{ padding: '16px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {activeSheet === 'variance' && (
            <VarianceSheet
              workingMonth={workingMonth}
              onBack={() => navigateToSheet(null, 'B')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'debit-notes' && (
            <DebitNotesSheet
              workingMonth={workingMonth}
              onBack={() => navigateToSheet(null, 'B')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'time-limit' && (
            <TimeLimitSheet
              workingMonth={workingMonth}
              fy={fy}
              onBack={() => navigateToSheet(null, 'D')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'reversal' && (
            <ReversalReviewSheet
              workingMonth={workingMonth}
              onBack={() => navigateToSheet(null, 'D')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'tie-out' && (
            <TieOutSheet
              workingMonth={workingMonth}
              onBack={() => navigateToSheet(null, 'D')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'exposure' && (
            <ExposureSheet
              workingMonth={workingMonth}
              settings={settings}
              onBack={() => navigateToSheet(null, 'D')}
              onOpenSettings={() => setView('set')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'net-liability' && (
            <NetLiabilitySheet
              workingMonth={workingMonth}
              onBack={() => navigateToSheet(null, 'E')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'utilisation' && (
            <UtilisationSheet
              workingMonth={workingMonth}
              settings={settings}
              onBack={() => navigateToSheet(null, 'E')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'filing-tracker' && (
            <FilingTrackerSheet
              workingMonth={workingMonth}
              fy={fy}
              onBack={() => navigateToSheet(null, 'F')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'period-lock' && (
            <PeriodLockSheet
              workingMonth={workingMonth}
              fy={fy}
              onBack={() => navigateToSheet(null, 'F')}
              showToast={showToast}
            />
          )}
          {activeSheet === 'audit-trail' && (
            <AuditTrailSheet
              workingMonth={workingMonth}
              onBack={() => navigateToSheet(null, 'F')}
              showToast={showToast}
            />
          )}
        </div>
      </>
    );
  }

  // -----------------------------------------------------------------
  // LEVEL 2: ACTIVE GROUP CARDS
  // -----------------------------------------------------------------
  if (activeGroup) {
    const currentGroup = GROUPS_DATA.find((g) => g.id === activeGroup);

    return (
      <>
        <RegisterPeriodBar view="steps" />
        <section id="v-steps-group" className="steps-container" style={{ padding: '20px', flex: 1, minHeight: 0, overflowY: 'auto', background: '#F1F5F9' }}>
          {/* Group Header */}
          <div style={{ marginBottom: '20px' }}>
            <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: currentGroup?.color }}>
              Step {currentGroup?.num}. {currentGroup?.name}
            </h1>
          </div>

          {/* Cards for Active Group */}
          <div className="steps-cards-grid">
            {/* ========================================================
                GROUP A (4 Cards)
               ======================================================== */}
            {activeGroup === 'A' && (
              <>
                {primarySteps.map((s, index) => (
                  <div
                    key={s.id}
                    className={`step-card ${s.done ? 'step-done' : ''}`}
                    onClick={() => handleOpenModule(index, s.titleEn)}
                    style={{ cursor: 'pointer', borderRadius: '0' }}
                  >
                    <div className="step-card-header">
                      <div className="step-card-icon-box" title={s.titleEn}>
                        {getStepIcon(index)}
                      </div>
                      <span className="step-card-badge">Step {index + 1}</span>
                    </div>
                    <div className="step-card-body">
                      <h3 className="step-card-title">{s.titleEn}</h3>
                      <p className="step-card-desc-en">{s.descEn}</p>
                      <p className="step-card-desc-hi">{s.descHi}</p>
                    </div>
                    <div className="step-card-footer">
                      <span className="step-workplace-link">Open your workplace →</span>
                      <button
                        type="button"
                        className="step-action-btn btn-add-data"
                        style={{
                          background: 'linear-gradient(135deg, #4c1d95 0%, #3b0764 100%)',
                          color: '#ffffff',
                          borderRadius: '0',
                          border: 'none',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Add GST Data
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}

            {/* ========================================================
                GROUP B (6 Cards)
               ======================================================== */}
            {activeGroup === 'B' && (
              <>
                {/* 1. ITC Reconciliation (Step 5, purana) */}
                <div
                  className="step-card"
                  onClick={() => {
                    try {
                      localStorage.setItem('gst_active_group', 'B');
                    } catch { }
                    window.location.hash = '#group-b';
                    setView('rec');
                  }}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" title="ITC Reconciliation">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                        <polyline points="22 10 13 19 11 17" />
                      </svg>
                    </div>
                    <span className="step-card-badge">Step 5</span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">ITC Reconciliation</h3>
                    <p className="step-card-desc-en">Compare Purchase Register with GSTR-2B to maximize verified ITC.</p>
                    <p className="step-card-desc-hi">सटीक आईटीसी क्लेम के लिए खरीद रजिस्टर का GSTR-2B से मिलान करें।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #4c1d95 0%, #3b0764 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Start Reconciliation
                    </button>
                  </div>
                </div>

                {/* 2. Matched Invoices (purana) */}
                <div
                  className="step-card step-card-green"
                  onClick={() => {
                    try {
                      localStorage.setItem('gst_active_group', 'B');
                    } catch { }
                    window.location.hash = '#group-b';
                    setView('reco-matched');
                  }}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box icon-green" title="Matched Invoices – ITC Verified">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                        <polyline points="22 4 12 14.01 9 11.01" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#14532d', fontWeight: 700 }}>
                      {recoData.summary.matchedCount} Invoices
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Matched Invoices – ITC Verified</h3>
                    <p className="step-card-desc-en">Found in both purchase register and GSTR-2B. ITC may be claimed.</p>
                    <p className="step-card-desc-hi">बुक रजिस्टर एवं GSTR-2B दोनों में उपलब्ध। ITC का दावा किया जा सकता है।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn btn-green"
                      style={{
                        background: 'linear-gradient(135deg, #14532d 0%, #166534 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Matched ITC
                    </button>
                  </div>
                </div>

                {/* 3. Old ITC – Carried Forward (purana, in Group B) */}
                <div
                  className="step-card step-card-violet"
                  onClick={() => {
                    try {
                      localStorage.setItem('gst_active_group', 'B');
                    } catch { }
                    window.location.hash = '#group-b';
                    setView('old-itc');
                  }}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box icon-violet" title="Old ITC - Carried Forward">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6D28D9" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#6D28D9', fontWeight: 700 }}>
                      {oldItcData.matchedCount} Invoices
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Old ITC - Carried Forward</h3>
                    <p className="step-card-desc-en">Earlier months' unmatched ITC, matched and verified in a later month.</p>
                    <p className="step-card-desc-hi">पिछले महीनों का अनमैच ITC, बाद के महीने में मिलान होकर सत्यापित।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #4c1d95 0%, #3b0764 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Old ITC
                    </button>
                  </div>
                </div>

                {/* 4. Debit / Credit Note Adjustments */}
                <div
                  className="step-card"
                  onClick={() => {
                    try {
                      localStorage.setItem('gst_active_group', 'B');
                    } catch { }
                    navigateToSheet('debit-notes', 'B');
                  }}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div
                      className="step-card-icon-box"
                      style={{ background: '#fef3c7', color: '#b45309' }}
                      title="Debit / Credit Note Adjustments"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#b45309', fontWeight: 700 }}>
                      {recoData.summary.debitNoteCount} Notes
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Debit / Credit Note Adjustments</h3>
                    <p className="step-card-desc-en">Minus notes that reduce ITC. Not matched with GSTR-2B.</p>
                    <p className="step-card-desc-hi">ITC घटाने वाले डेबिट/क्रेडिट नोट, GSTR-2B से मिलान नहीं।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #b45309 0%, #78350f 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Notes
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* ========================================================
                GROUP C (3 Cards)
               ======================================================== */}
            {activeGroup === 'C' && (
              <>
                {/* 1. Not in GSTR-2B (purana, in Group C) */}
                <div
                  className="step-card step-card-red"
                  onClick={() => {
                    try {
                      localStorage.setItem('gst_active_group', 'C');
                    } catch { }
                    window.location.hash = '#group-c';
                    setView('reco-missing-2b');
                  }}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box icon-red" title="Not in GSTR-2B">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7f1d1d" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="9" y1="14" x2="15" y2="14" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#7f1d1d', fontWeight: 700 }}>
                      {recoData.summary.notIn2bCount} Invoices
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Not in GSTR-2B</h3>
                    <p className="step-card-desc-en">Recorded in your books but not reflected in GSTR-2B. Hold ITC.</p>
                    <p className="step-card-desc-hi">बुक रजिस्टर में दर्ज, परंतु GSTR-2B में अनुपलब्ध। ITC रोककर रखें।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn btn-red"
                      style={{
                        background: 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Missing in 2B
                    </button>
                  </div>
                </div>

                {/* 2. Not in Purchase Register (purana, in Group C) */}
                <div
                  className="step-card step-card-red"
                  onClick={() => {
                    try {
                      localStorage.setItem('gst_active_group', 'C');
                    } catch { }
                    window.location.hash = '#group-c';
                    setView('reco-missing-books');
                  }}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                      <div className="step-card-icon-box icon-red" title="Not in Purchase Register">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7f1d1d" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                          <line x1="10" y1="10" x2="14" y2="14" />
                          <line x1="14" y1="10" x2="10" y2="14" />
                        </svg>
                      </div>
                      <span className="step-card-badge" style={{ color: '#7f1d1d', fontWeight: 700 }}>
                        0 Invoices
                      </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Not in Purchase Register</h3>
                    <p className="step-card-desc-en">Appears in GSTR-2B but not recorded in your books. Record it.</p>
                    <p className="step-card-desc-hi">GSTR-2B में उपलब्ध, परंतु बुक रजिस्टर में दर्ज नहीं। बुक में प्रविष्टि करें।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn btn-red"
                      style={{
                        background: 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Missing in Books
                    </button>
                  </div>
                </div>

                {/* 3. Not Claim / Not Match ITC (purana) */}
                <div
                  className="step-card step-card-darkred"
                  onClick={() => {
                    try {
                      localStorage.setItem('gst_active_group', 'C');
                    } catch { }
                    window.location.hash = '#group-c';
                    setView('not-claim-itc');
                  }}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box icon-darkred" title="Not Claim / Not Match ITC">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7F1D1D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#7F1D1D', fontWeight: 700 }}>
                      {oldItcData.unmatchedItems.length} Invoices
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Not Claim / Not Match ITC</h3>
                    <p className="step-card-desc-en">Not Match and Not in 2B invoices, still unmatched after re-check. Follow up with supplier.</p>
                    <p className="step-card-desc-hi">नॉट मैच एवं 2B में अनुपलब्ध इनवॉइस, दोबारा जाँच के बाद भी मिलान नहीं। सप्लायर से संपर्क करें।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn btn-darkred"
                      style={{
                        background: 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Not Claim / Not Match
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* ========================================================
                GROUP D (4 Cards)
               ======================================================== */}
            {activeGroup === 'D' && (
              <>
                {/* D1. ITC Time-limit Monitor */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('time-limit', 'D')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#fee2e2', color: '#dc2626' }} title="ITC Time-limit Monitor">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#dc2626', fontWeight: 700 }}>
                      {recoData.summary.notMatchCount + recoData.summary.notIn2bCount} Invoices
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">ITC Time-limit Monitor [Section 16(4)]</h3>
                    <p className="step-card-desc-en">Last date to claim ITC under Section 16(4). Days left and ITC at risk.</p>
                    <p className="step-card-desc-hi">धारा 16(4) के अनुसार ITC क्लेम की अंतिम तिथि, शेष दिन एवं जोखिम।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Time-limit
                    </button>
                  </div>
                </div>

                {/* D2. ITC Reversal Review */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('reversal', 'D')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#fee2e2', color: '#b91c1c' }} title="ITC Reversal Review">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="1 4 1 10 7 10" />
                        <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#b91c1c', fontWeight: 700 }}>
                      Reversals
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">ITC Reversal Review</h3>
                    <p className="step-card-desc-en">Rule 37 (180 days unpaid), Rule 37A, blocked credit Section 17(5), Rule 42/43.</p>
                    <p className="step-card-desc-hi">नियम 37, 37A, धारा 17(5) एवं नियम 42/43 के अनुसार ITC रिवर्सल की जाँच।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #b91c1c 0%, #7f1d1d 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Reversal Review
                    </button>
                  </div>
                </div>

                {/* D3. Books-Returns Tie-out */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('tie-out', 'D')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#e0f2fe', color: '#0284c7' }} title="Books-Returns Tie-out">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <line x1="3" y1="9" x2="21" y2="9" />
                        <line x1="9" y1="21" x2="9" y2="9" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#0284c7', fontWeight: 700 }}>
                      8 Accounts
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Books-Returns Tie-out</h3>
                    <p className="step-card-desc-en">Match books accounts with returns. Difference should be zero.</p>
                    <p className="step-card-desc-hi">बुक के खातों का रिटर्न से मिलान। अंतर शून्य होना चाहिए।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Tie-out
                    </button>
                  </div>
                </div>

                {/* D4. Interest and Late Fee Exposure */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('exposure', 'D')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#fef3c7', color: '#d97706' }} title="Interest and Late Fee Exposure">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#d97706', fontWeight: 700 }}>
                      Statutory
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Interest & Late Fee Exposure</h3>
                    <p className="step-card-desc-en">Estimate of interest and late fee on late payment or wrongly availed ITC.</p>
                    <p className="step-card-desc-hi">देर से भुगतान या गलत ITC पर ब्याज एवं विलंब शुल्क का अनुमान।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Exposure
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* ========================================================
                GROUP E (2 Cards)
               ======================================================== */}
            {activeGroup === 'E' && (
              <>
                {/* E1. Net Tax Liability Statement */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('net-liability', 'E')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#ccfbf1', color: '#0f766e' }} title="Net Tax Liability Statement">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="12" y1="1" x2="12" y2="23" />
                        <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#0f766e', fontWeight: 700 }}>
                      GSTR-3B
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Net Tax Liability Statement</h3>
                    <p className="step-card-desc-en">Output tax plus RCM plus reversal minus eligible ITC, head-wise.</p>
                    <p className="step-card-desc-hi">आउटपुट कर, RCM एवं रिवर्सल घटाकर पात्र ITC, हेड-वार शुद्ध देयता।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #0f766e 0%, #115e59 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Net Liability
                    </button>
                  </div>
                </div>

                {/* E2. Credit / Cash Ledger Utilisation */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('utilisation', 'E')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#ccfbf1', color: '#0d9488' }} title="Credit / Cash Ledger Utilisation">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="4" width="20" height="16" rx="2" />
                        <line x1="10" y1="4" x2="10" y2="20" />
                        <line x1="2" y1="10" x2="20" y2="10" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#0d9488', fontWeight: 700 }}>
                      Section 49
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Credit / Cash Ledger Utilisation</h3>
                    <p className="step-card-desc-en">How much liability is paid from ITC and how much in cash, as per Section 49 order.</p>
                    <p className="step-card-desc-hi">धारा 49 के क्रम में देयता का कितना ITC से और कितना नकद भुगतान।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Utilisation
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* ========================================================
                GROUP F (3 Cards)
               ======================================================== */}
            {activeGroup === 'F' && (
              <>
                {/* F1. Return Filing Tracker */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('filing-tracker', 'F')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#fef3c7', color: '#b45309' }} title="Return Filing Tracker">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                        <polyline points="10 9 9 9 8 9" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#b45309', fontWeight: 700 }}>
                      Compliance
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Return Filing Tracker</h3>
                    <p className="step-card-desc-en">Track GSTR-1 and GSTR-3B due dates, filing status and ARN.</p>
                    <p className="step-card-desc-hi">GSTR-1 एवं GSTR-3B की देय तिथि, फाइलिंग स्थिति एवं ARN।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #b45309 0%, #78350f 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Filing Tracker
                    </button>
                  </div>
                </div>

                {/* F2. Period Lock (Books Closure) */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('period-lock', 'F')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#fef3c7', color: '#78350f' }} title="Period Lock (Books Closure)">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#78350f', fontWeight: 700 }}>
                      Freeze Month
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Period Lock (Books Closure)</h3>
                    <p className="step-card-desc-en">Lock a month to freeze its reconciliation result.</p>
                    <p className="step-card-desc-hi">महीने का परिणाम स्थिर करने के लिए महीना बंद करें।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #78350f 0%, #451a03 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Period Lock
                    </button>
                  </div>
                </div>

                {/* F3. Audit Trail and Working Papers */}
                <div
                  className="step-card"
                  onClick={() => navigateToSheet('audit-trail', 'F')}
                  style={{ cursor: 'pointer', borderRadius: '0' }}
                >
                  <div className="step-card-header">
                    <div className="step-card-icon-box" style={{ background: '#ede9fe', color: '#4a1a7a' }} title="Audit Trail and Working Papers">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                    </div>
                    <span className="step-card-badge" style={{ color: '#4a1a7a', fontWeight: 700 }}>
                      Audit Trail
                    </span>
                  </div>
                  <div className="step-card-body">
                    <h3 className="step-card-title">Audit Trail & Working Papers</h3>
                    <p className="step-card-desc-en">All audit notes, Verified and Query status in one place.</p>
                    <p className="step-card-desc-hi">सभी ऑडिट नोट, सत्यापित एवं क्वेरी स्थिति एक जगह।</p>
                  </div>
                  <div className="step-card-footer">
                    <span className="step-workplace-link">Open your workplace →</span>
                    <button
                      type="button"
                      className="step-action-btn"
                      style={{
                        background: 'linear-gradient(135deg, #4a1a7a 0%, #2e1065 100%)',
                        color: '#ffffff',
                        borderRadius: '0',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Open Audit Trail
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </>
    );
  }

  // -----------------------------------------------------------------
  // LEVEL 1: 6 GROUP CARDS (A - F)
  // -----------------------------------------------------------------
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        background: '#f1f5f9'
      }}
    >
      <div>
        {/* Top Banner (Exact 1:1 match with mockup) */}
        <div style={{ padding: '10px 6px 8px 6px' }}>
          <div
            className="gst-prep-banner"
            style={{
              padding: '12px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              flexWrap: 'wrap',
              borderRadius: '0',
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            {/* Banner Right Gold Wave Swoop */}
            <svg
              viewBox="0 0 1200 70"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                zIndex: 1
              }}
            >
              <defs>
                <linearGradient id="banner_gold_wave" x1="680" y1="70" x2="1200" y2="25" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FBBF24" />
                  <stop offset="0.5" stopColor="#F59E0B" />
                  <stop offset="1" stopColor="#D97706" />
                </linearGradient>
              </defs>
              <path
                d="M 660 70 C 850 70 980 48 1200 22 L 1200 70 Z"
                fill="url(#banner_gold_wave)"
              />
            </svg>

            {/* Left: Capsule with Emblem + GST */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap', position: 'relative', zIndex: 2 }}>
              <div
                className="gst-prep-logo-capsule"
                style={{
                  background: '#ffffff',
                  padding: '6px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.2)'
                }}
              >
                <AshokaLionEmblem />
                <GstLogoWithTricolor />
              </div>

              {/* Vertical Divider */}
              <div style={{ width: '1px', height: '38px', background: 'rgba(255, 255, 255, 0.35)' }} />

              {/* Title & Subtitle */}
              <div>
                <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.3px', lineHeight: 1.2 }}>
                  GST Return Preparation Steps
                </h1>
                <div style={{ fontSize: '13px', fontWeight: 500, color: '#fef3c7', marginTop: '3px' }}>
                  Systematic working every figure is verified before filing FY 2026-27
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Workflow Summary Lines in Banner-to-Cards Gap */}
        <div
          style={{
            padding: isLowZoom ? '18px 6px 14px 6px' : '14px 6px 12px 6px',
            textAlign: 'left'
          }}
        >
          <div
            style={{
              fontSize: isLowZoom ? '17.5px' : '15.5px',
              fontWeight: 800,
              color: '#1E293B',
              lineHeight: 1.35,
              letterSpacing: '-0.015em'
            }}
          >
            <span style={{ color: '#2E0249', fontWeight: 800 }}>Systematic six-stage workflow:</span>{' '}
            Data Compilation, ITC Reconciliation, Deferred ITC, Statutory Review, Tax Computation and Filing with Audit Trail
          </div>
        </div>

        {/* 6 Group Cards Grid (Strictly 3 per row) */}
        <div style={{ padding: isLowZoom ? '36px 6px 12px 6px' : '28px 6px 12px 6px' }}>
          <div className="group-dashboard-grid">
            {GROUPS_DATA.map((grp) => (
              <div
                key={grp.id}
                className="gst-prep-card"
                onClick={() => navigateToGroup(grp.id)}
                style={{
                  border: '1.5px solid #e2e8f0',
                  borderRadius: '0',
                  padding: isLowZoom ? '24px 24px 22px 24px' : '20px 22px 18px 22px',
                  minHeight: isLowZoom ? '264px' : '222px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  position: 'relative',
                  overflow: 'hidden'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#3b0764';
                  e.currentTarget.style.boxShadow = '0 20px 35px -6px rgba(15, 23, 42, 0.12), 0 10px 22px -3px rgba(59, 7, 100, 0.25)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = '#e2e8f0';
                  e.currentTarget.style.boxShadow = '0 10px 25px -4px rgba(15, 23, 42, 0.08), 0 4px 10px -2px rgba(15, 23, 42, 0.04)';
                }}
              >
                {/* Fluid Liquid Waves Background (Golden Ribbon + Deep Purple Base) */}
                <CardWaveBg />

                {/* Foreground Content */}
                <div style={{ position: 'relative', zIndex: 2 }}>
                  {/* Header Row: Symbol (Bina Layout) + English Title & Step Subtitle */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
                    <div
                      style={{
                        color: grp.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: isLowZoom ? '3px' : '1px'
                      }}
                    >
                      {grp.icon}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h2 style={{ margin: 0, fontSize: isLowZoom ? '19px' : '16.5px', fontWeight: 800, color: '#0f172a', lineHeight: 1.25 }}>
                        {grp.name}
                      </h2>
                      <div style={{ fontSize: isLowZoom ? '14.5px' : '12.5px', fontWeight: 700, color: grp.stepColor, marginTop: '3px', lineHeight: 1.25 }}>
                        {grp.stepText}
                      </div>
                    </div>
                  </div>

                  {/* Body Row: Description Text */}
                  <div style={{ marginTop: isLowZoom ? '22px' : '20px', paddingLeft: '40px' }}>
                    <div style={{ fontSize: isLowZoom ? '16px' : '14px', fontWeight: 600, color: '#334155', lineHeight: 1.5 }}>
                      {grp.nameHi}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
