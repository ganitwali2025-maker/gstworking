import { cleanStr, cleanInv, round2, ALL_FY_MONTHS, getFyMonthList, isMonthAllowedInReco } from './recoSyncService';
import defaultRegisters from '../data/defaultRegisters.json';

export interface OldItcItem {
  id: string;
  originalMonth: string;
  date: string;
  invNo: string;
  gInvNo?: string;
  gstin: string;
  supplierName: string;

  // Books amounts
  bTaxable: number;
  bIgst: number;
  bCgst: number;
  bSgst: number;
  bTotal: number;

  // 2B amounts
  gTaxable: number;
  gIgst: number;
  gCgst: number;
  gSgst: number;
  gTotal: number;

  // Mismatch & Reason
  reason: string;
  mismatchFields: string[];
  itcMatchRatio: string; // e.g. "4/6"

  // Status
  status: 'Pending' | 'Matched - Claim' | 'Not Claim';
  month2b?: string;
  claimMonth?: string;
  pendingMonthsCount: number;

  // Audit notes
  auditStatus?: string;
  auditNote?: string;
  auditUpdatedAt?: string;

  manualNotClaim?: boolean;
  updatedAt: number;
}

export interface SupplierItcRiskSummary {
  supplierName: string;
  gstin: string;
  count: number;
  taxableAtRisk: number;
  itcAtRisk: number;
}

const STORAGE_KEY_OLD_ITC = 'gst_old_itc_pool_v2';
const STORAGE_KEY_AUDIT_NOTES = 'gst_reco_audit_notes_v1';

export function getOldItcPool(): OldItcItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_OLD_ITC);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveOldItcPool(items: OldItcItem[], emitEvent: boolean = false): void {
  try {
    localStorage.setItem(STORAGE_KEY_OLD_ITC, JSON.stringify(items));
    if (emitEvent) {
      window.dispatchEvent(new CustomEvent('old-itc-updated'));
    }
  } catch (e) {
    console.warn('Failed to save Old ITC pool:', e);
  }
}

/**
 * Calculates how many months have passed between originalMonth and workingMonth
 */
export function calculatePendingMonths(originalMonth: string, workingMonth: string): number {
  const monthList = getFyMonthList(workingMonth);
  const origIdx = monthList.findIndex((m) => m.value === originalMonth);
  const workIdx = monthList.findIndex((m) => m.value === workingMonth);
  if (origIdx === -1 || workIdx === -1 || workIdx < origIdx) return 1;
  return workIdx - origIdx + 1;
}

/**
 * Syncs and updates the Old ITC pool for the current working month
 */
export function syncOldItcPool(workingMonth: string = 'Oct-2026', itcClaimLastDate?: string): {
  oldItcItems: OldItcItem[];
  pendingItems: OldItcItem[];
  matchedClaimItems: OldItcItem[];
  notClaimItems: OldItcItem[];
  unmatchedItems: OldItcItem[];
  supplierRiskSummary: SupplierItcRiskSummary[];
  pendingCount: number;
  pendingTotalItc: number;
  matchedCount: number;
  matchedTotalItc: number;
  notClaimCount: number;
  notClaimTotalItc: number;
} {
  // TODO: naya logic yahan
  return {
    oldItcItems: [],
    pendingItems: [],
    matchedClaimItems: [],
    notClaimItems: [],
    unmatchedItems: [],
    supplierRiskSummary: [],
    pendingCount: 0,
    pendingTotalItc: 0,
    matchedCount: 0,
    matchedTotalItc: 0,
    notClaimCount: 0,
    notClaimTotalItc: 0
  };
}

/**
 * When a month is locked, save its Not Match and Not in 2B invoices to carry pool
 */
export function saveLockedMonthToPool(workingMonth: string, reconciledInvoices: any[]): void {
  // TODO: naya logic yahan
}

export function moveToNotClaim(id: string, reason?: string): void {
  const pool = getOldItcPool();
  const target = pool.find((x) => x.id === id);
  if (target) {
    target.status = 'Not Claim';
    target.manualNotClaim = true;
    if (reason) target.reason = reason;
    target.updatedAt = Date.now();
    saveOldItcPool(pool, true);
  }
}

export function moveBackToOldItc(id: string): void {
  const pool = getOldItcPool();
  const target = pool.find((x) => x.id === id);
  if (target) {
    target.status = 'Pending';
    target.manualNotClaim = false;
    target.updatedAt = Date.now();
    saveOldItcPool(pool, true);
  }
}

export function updateOldItcAudit(id: string, auditStatus: string, auditNote: string): void {
  const pool = getOldItcPool();
  const target = pool.find((x) => x.id === id);
  if (target) {
    target.auditStatus = auditStatus;
    target.auditNote = auditNote;
    target.auditUpdatedAt = new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    target.updatedAt = Date.now();
    saveOldItcPool(pool, true);
  }
}
