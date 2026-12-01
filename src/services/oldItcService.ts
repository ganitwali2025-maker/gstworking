import {
  cleanStr,
  cleanInv,
  round2,
  ALL_FY_MONTHS,
  getFyMonthList,
  isMonthAllowedInReco,
  getMonthChronologicalIndex,
  getMonthPriority,
  parseRecordMonth,
  computeLiveReconciliation,
  ReconciledItem
} from './recoSyncService';
import defaultRegisters from '../data/defaultRegisters.json';

export interface OldItcItem {
  id: string;
  originalMonth: string;
  date: string;
  invNo: string;
  gInvNo?: string;
  gGstin?: string;
  gTradeName?: string;
  gDate?: string;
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
 * Parses GSTR-2B records identically to recoSyncService.ts
 */
function loadNormalized2bRecords(): Array<{
  id: string;
  date: string;
  invNo: string;
  gstin: string;
  supplierName: string;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  month: string;
}> {
  let raw2bList: any[] = [];
  try {
    const raw = localStorage.getItem('gstr2b_register_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        raw2bList = parsed;
      }
    }
  } catch {}
  if (raw2bList.length === 0 && Array.isArray((defaultRegisters as any)?.g2b)) {
    raw2bList = (defaultRegisters as any).g2b;
  }

  return raw2bList.map((item: any, idx: number) => {
    const rawTaxable = typeof item.taxable === 'number' ? item.taxable : (typeof item.t === 'number' ? item.t : 0);
    const rawIgst = typeof item.igst === 'number' ? item.igst : (typeof item.i === 'number' ? item.i : 0);
    const rawCgst = typeof item.cgst === 'number' ? item.cgst : (typeof item.c === 'number' ? item.c : 0);
    const rawSgst = typeof item.sgst === 'number' ? item.sgst : (typeof item.s === 'number' ? item.s : 0);
    const isPaise = Math.abs(rawTaxable) >= 100000;
    const monthFormatted = parseRecordMonth(item, 'Oct');

    return {
      id: item.id || `g2b-${idx}`,
      date: item.d || item.date || '',
      invNo: item.invNo || item.n || '',
      gstin: item.gstin || item.g || '',
      supplierName: item.tradeName || item.p || item.supplierName || '',
      taxable: isPaise ? rawTaxable / 100 : rawTaxable,
      igst: isPaise ? rawIgst / 100 : rawIgst,
      cgst: isPaise ? rawCgst / 100 : rawCgst,
      sgst: isPaise ? rawSgst / 100 : rawSgst,
      month: monthFormatted
    };
  });
}

/**
 * Syncs and updates the Old ITC pool for the current working month
 * using existing computeLiveReconciliation and exact 6-field matching.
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
  // Load audit notes (sync with Reco gst_reco_audit_v1)
  let auditNotes: Record<string, { status: string; note: string; updatedAt?: string }> = {};
  try {
    const aRaw =
      localStorage.getItem('gst_reco_audit_v1') ||
      localStorage.getItem(STORAGE_KEY_AUDIT_NOTES) ||
      localStorage.getItem('gst_reco_audit_notes');
    if (aRaw) auditNotes = JSON.parse(aRaw);
  } catch {}

  const fyMonths = getFyMonthList(workingMonth);
  const currentMonthIdx = fyMonths.findIndex((m) => m.value === workingMonth);
  const effectiveMonthIdx = currentMonthIdx === -1 ? 6 : currentMonthIdx;
  const monthsToCheck = fyMonths.slice(0, effectiveMonthIdx + 1).map((m) => m.value);
  if (monthsToCheck.length === 0) {
    monthsToCheck.push(workingMonth);
  }

  // Run existing Reco engine for each month up to workingMonth (finish on workingMonth so cache stays on workingMonth)
  const recoByMonth = new Map<string, ReturnType<typeof computeLiveReconciliation>>();
  monthsToCheck.forEach((m) => {
    recoByMonth.set(m, computeLiveReconciliation(m));
  });

  const gstr2bRecords = loadNormalized2bRecords();
  const candidate2bRecords = gstr2bRecords.filter((g) => isMonthAllowedInReco(g.month, workingMonth));
  const sorted2bRecords = [...candidate2bRecords].sort(
    (a, b) => getMonthPriority(a.month, workingMonth) - getMonthPriority(b.month, workingMonth)
  );

  // Mark every 2B record already paired by Reco (Matched or Not Match) in any month <= workingMonth to prevent double counting
  const used2bIds = new Set<string>();
  const markRecoPaired2b = (item: ReconciledItem, isMatched: boolean) => {
    const targetMonth = item.month2b;
    if (!targetMonth || targetMonth === '-') return;
    const itemGstin = cleanStr(isMatched ? item.gstin : (item.gGstin || item.gstin));
    const itemInv = cleanInv(isMatched ? item.invNo : (item.gInvNo || item.invNo));
    const itemTaxable = round2(isMatched ? item.taxable : (item.gTaxable ?? 0));
    const itemIgst = round2(isMatched ? item.igst : (item.gIgst ?? 0));
    const itemCgst = round2(isMatched ? item.cgst : (item.gCgst ?? 0));
    const itemSgst = round2(isMatched ? item.sgst : (item.gSgst ?? 0));

    for (const g of sorted2bRecords) {
      if (used2bIds.has(g.id)) continue;
      if (g.month !== targetMonth) continue;
      if (cleanStr(g.gstin) !== itemGstin) continue;

      if (isMatched) {
        const invMatch = cleanInv(g.invNo) === itemInv;
        const taxMatch = Math.abs(round2(g.taxable - itemTaxable)) <= 1.0;
        const igstMatch = Math.abs(round2(g.igst - itemIgst)) <= 1.0;
        const cgstMatch = Math.abs(round2(g.cgst - itemCgst)) <= 1.0;
        const sgstMatch = Math.abs(round2(g.sgst - itemSgst)) <= 1.0;
        if (invMatch && ((taxMatch && igstMatch && cgstMatch && sgstMatch) || item.auditStatus === 'Verified')) {
          used2bIds.add(g.id);
          return;
        }
      } else {
        if (Math.abs(round2(g.taxable - itemTaxable)) <= 1.0 && (cleanInv(g.invNo) === itemInv || !item.mismatchFields?.includes('Invoice No'))) {
          used2bIds.add(g.id);
          return;
        }
      }
    }
  };

  monthsToCheck.forEach((m) => {
    const reco = recoByMonth.get(m);
    if (!reco) return;
    reco.matched.forEach((item) => markRecoPaired2b(item, true));
    reco.notMatch.forEach((item) => markRecoPaired2b(item, false));
  });

  const currentPool = getOldItcPool();
  const existingPoolMap = new Map<string, OldItcItem>(currentPool.map((item) => [item.id, item]));

  const isPastDeadline = Boolean(
    itcClaimLastDate && new Date().toISOString().slice(0, 10) > itcClaimLastDate.trim()
  );

  // Collect unmatched Books invoices (Not in GSTR-2B and Not Match) from Apr up to workingMonth
  const poolArray: OldItcItem[] = [];
  const seenBookIds = new Set<string>();

  monthsToCheck.forEach((bookMonth) => {
    const reco = recoByMonth.get(bookMonth);
    if (!reco) return;

    const combinedUnmatched: ReconciledItem[] = [...reco.notIn2b, ...reco.notMatch];
    combinedUnmatched.forEach((r) => {
      if (seenBookIds.has(r.id)) return;
      const bTaxable = round2(r.taxable || 0);
      if (cleanInv(r.invNo).includes('DBN') || bTaxable < 0) return;

      seenBookIds.add(r.id);

      const bIgst = round2(r.igst || 0);
      const bCgst = round2(r.cgst || 0);
      const bSgst = round2(r.sgst || 0);
      const bTotal = round2(bTaxable + bIgst + bCgst + bSgst);
      const existing = existingPoolMap.get(r.id);
      const auditKey = `${cleanStr(r.gstin)}_${cleanInv(r.invNo)}`;
      const audit = auditNotes[r.id] || auditNotes[auditKey];

      const item: OldItcItem = {
        id: r.id,
        originalMonth: bookMonth,
        date: r.date || '',
        invNo: r.invNo || '',
        gInvNo: r.gInvNo,
        gGstin: r.gGstin,
        gTradeName: r.gTradeName,
        gDate: r.gDate,
        gstin: r.gstin || '',
        supplierName: r.supplierName || '',
        bTaxable,
        bIgst,
        bCgst,
        bSgst,
        bTotal,
        gTaxable: round2(r.gTaxable || 0),
        gIgst: round2(r.gIgst || 0),
        gCgst: round2(r.gCgst || 0),
        gSgst: round2(r.gSgst || 0),
        gTotal: round2(r.gTotal || 0),
        reason: r.reason || 'Not in 2B: supplier ne return file nahi kiya (possible quarterly filer)',
        mismatchFields: r.mismatchFields || ['GSTR-2B Missing'],
        itcMatchRatio: r.status === 'Not Match' ? '2/6' : '0/6',
        status: 'Pending',
        month2b: r.month2b && r.month2b !== '-' ? r.month2b : undefined,
        claimMonth: undefined,
        pendingMonthsCount: calculatePendingMonths(bookMonth, workingMonth),
        auditStatus: audit?.status || existing?.auditStatus || r.auditStatus,
        auditNote: audit?.note || existing?.auditNote || r.auditNote,
        auditUpdatedAt: audit?.updatedAt || existing?.auditUpdatedAt,
        manualNotClaim: existing?.manualNotClaim,
        updatedAt: Date.now()
      };

      if (item.manualNotClaim) {
        item.status = 'Not Claim';
        poolArray.push(item);
        return;
      }

      if (isPastDeadline) {
        item.status = 'Not Claim';
        item.reason = `Section 16(4) Time Barred: Deadline ${itcClaimLastDate} lapsed`;
        item.mismatchFields = ['Time Limit Expired [Sec 16(4)]'];
        poolArray.push(item);
        return;
      }

      // Only earlier-month unmatched invoices can carry-forward match against later 2B months up to workingMonth
      if (bookMonth !== workingMonth) {
        const bGstinClean = cleanStr(item.gstin);
        const bInvClean = cleanInv(item.invNo);

        let perfect2b: (typeof sorted2bRecords)[0] | null = null;
        let partial2b: (typeof sorted2bRecords)[0] | null = null;
        let highestFieldMatch = 0;
        let partialMismatches: string[] = [];

        for (const g of sorted2bRecords) {
          if (used2bIds.has(g.id)) continue;
          const gGstinClean = cleanStr(g.gstin);
          if (gGstinClean !== bGstinClean) continue;

          const gInvClean = cleanInv(g.invNo);
          const invMatch = gInvClean === bInvClean;
          const taxMatch = Math.abs(round2(item.bTaxable - g.taxable)) <= 1.0;
          const igstMatch = Math.abs(round2(item.bIgst - g.igst)) <= 1.0;
          const cgstMatch = Math.abs(round2(item.bCgst - g.cgst)) <= 1.0;
          const sgstMatch = Math.abs(round2(item.bSgst - g.sgst)) <= 1.0;

          let matchCount = 0;
          const mismatches: string[] = [];
          if (invMatch) matchCount++; else mismatches.push('Invoice No.');
          matchCount++; // GSTIN matched
          if (taxMatch) matchCount++; else mismatches.push('Taxable Value');
          if (igstMatch) matchCount++; else mismatches.push('IGST');
          if (cgstMatch) matchCount++; else mismatches.push('CGST');
          if (sgstMatch) matchCount++; else mismatches.push('SGST');

          if (matchCount === 6) {
            perfect2b = g;
            break;
          } else if (matchCount > highestFieldMatch && (invMatch || taxMatch)) {
            highestFieldMatch = matchCount;
            partial2b = g;
            partialMismatches = mismatches;
          }
        }

        if (perfect2b) {
          used2bIds.add(perfect2b.id);
          const existingClaimValid =
            existing?.status === 'Matched - Claim' &&
            existing.claimMonth &&
            getMonthChronologicalIndex(existing.claimMonth) <= getMonthChronologicalIndex(workingMonth);

          item.status = 'Matched - Claim';
          item.month2b = perfect2b.month;
          item.claimMonth = existingClaimValid ? existing!.claimMonth : workingMonth;
          item.itcMatchRatio = '6/6';
          item.reason = `6/6 Match – Reflected in 2B (${perfect2b.month})`;
          item.mismatchFields = [];
          item.gInvNo = perfect2b.invNo;
          item.gGstin = perfect2b.gstin;
          item.gTradeName = perfect2b.supplierName;
          item.gDate = perfect2b.date;
          item.gTaxable = round2(perfect2b.taxable);
          item.gIgst = round2(perfect2b.igst);
          item.gCgst = round2(perfect2b.cgst);
          item.gSgst = round2(perfect2b.sgst);
          item.gTotal = round2(perfect2b.taxable + perfect2b.igst + perfect2b.cgst + perfect2b.sgst);
        } else if (partial2b && r.status === 'Not in GSTR-2B') {
          item.status = 'Pending';
          item.month2b = partial2b.month;
          item.claimMonth = undefined;
          item.itcMatchRatio = `${highestFieldMatch}/6`;
          item.reason = `Not Match: ${partialMismatches.join(', ')}`;
          item.mismatchFields = partialMismatches;
          item.gInvNo = partial2b.invNo;
          item.gGstin = partial2b.gstin;
          item.gTradeName = partial2b.supplierName;
          item.gDate = partial2b.date;
          item.gTaxable = round2(partial2b.taxable);
          item.gIgst = round2(partial2b.igst);
          item.gCgst = round2(partial2b.cgst);
          item.gSgst = round2(partial2b.sgst);
          item.gTotal = round2(partial2b.taxable + partial2b.igst + partial2b.cgst + partial2b.sgst);
        }
      }

      poolArray.push(item);
    });
  });

  // Preserve valid claims made in later working months (> workingMonth) so switching back to an earlier month
  // (e.g. Apr-2026 after claiming in May-2026) keeps "Claimed – May-2026" intact in Not in GSTR-2B!
  const workChronoIdx = getMonthChronologicalIndex(workingMonth);
  const poolToPersistMap = new Map<string, OldItcItem>();
  currentPool.forEach((oldItem) => {
    if (
      oldItem.status === 'Matched - Claim' &&
      oldItem.claimMonth &&
      getMonthChronologicalIndex(oldItem.claimMonth) > workChronoIdx
    ) {
      const stillMatchesInClaimMonth = gstr2bRecords.some((g) => {
        if (!isMonthAllowedInReco(g.month, oldItem.claimMonth!)) return false;
        return (
          cleanStr(g.gstin) === cleanStr(oldItem.gstin) &&
          cleanInv(g.invNo) === cleanInv(oldItem.invNo) &&
          Math.abs(round2(oldItem.bTaxable - g.taxable)) <= 1.0 &&
          Math.abs(round2(oldItem.bIgst - g.igst)) <= 1.0 &&
          Math.abs(round2(oldItem.bCgst - g.cgst)) <= 1.0 &&
          Math.abs(round2(oldItem.bSgst - g.sgst)) <= 1.0
        );
      });
      if (stillMatchesInClaimMonth) {
        poolToPersistMap.set(oldItem.id, oldItem);
      }
    }
  });
  poolArray.forEach((item) => {
    if (!poolToPersistMap.has(item.id)) {
      poolToPersistMap.set(item.id, item);
    }
  });

  saveOldItcPool(Array.from(poolToPersistMap.values()), false);

  const pendingItems = poolArray.filter((x) => x.status === 'Pending');
  const matchedClaimItems = poolArray.filter((x) => x.status === 'Matched - Claim');
  const notClaimItems = poolArray.filter((x) => x.status === 'Not Claim');
  const unmatchedItems = poolArray.filter((x) => x.status !== 'Matched - Claim');

  const pendingTotalItc = round2(pendingItems.reduce((acc, r) => acc + (r.bIgst + r.bCgst + r.bSgst), 0));
  const matchedTotalItc = round2(matchedClaimItems.reduce((acc, r) => acc + (r.bIgst + r.bCgst + r.bSgst), 0));
  const notClaimTotalItc = round2(unmatchedItems.reduce((acc, r) => acc + (r.bIgst + r.bCgst + r.bSgst), 0));

  // Supplier risk summary based on all unmatched items in Not Claim / Not Match sheet
  const riskMap = new Map<string, SupplierItcRiskSummary>();
  unmatchedItems.forEach((r) => {
    const key = r.gstin || r.supplierName;
    const itc = round2(r.bIgst + r.bCgst + r.bSgst);
    const existingRisk = riskMap.get(key);
    if (existingRisk) {
      existingRisk.count += 1;
      existingRisk.taxableAtRisk = round2(existingRisk.taxableAtRisk + r.bTaxable);
      existingRisk.itcAtRisk = round2(existingRisk.itcAtRisk + itc);
    } else {
      riskMap.set(key, {
        supplierName: r.supplierName,
        gstin: r.gstin,
        count: 1,
        taxableAtRisk: r.bTaxable,
        itcAtRisk: itc
      });
    }
  });

  const supplierRiskSummary = Array.from(riskMap.values()).sort((a, b) => b.itcAtRisk - a.itcAtRisk);

  return {
    oldItcItems: poolArray,
    pendingItems,
    matchedClaimItems,
    notClaimItems,
    unmatchedItems,
    supplierRiskSummary,
    pendingCount: pendingItems.length,
    pendingTotalItc,
    matchedCount: matchedClaimItems.length,
    matchedTotalItc,
    notClaimCount: unmatchedItems.length,
    notClaimTotalItc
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
