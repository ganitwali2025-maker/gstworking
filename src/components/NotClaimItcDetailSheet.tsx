import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import {
  syncOldItcPool,
  updateOldItcAudit,
  OldItcItem
} from '../services/oldItcService';
import { cleanStr, cleanInv, useLiveReconciliation, round2 } from '../services/recoSyncService';
import { isWorkingMonthLocked, GST_LOCK_CHANGED_EVENT } from '../services/lockService';
import { saveRegisterRow, REGISTER_TABS } from '../services/registerService';
import defaultRegisters from '../data/defaultRegisters.json';

interface NotClaimItcDetailSheetProps {
  onBack: () => void;
  showToast: (msg: string) => void;
  workingMonth?: string;
}

interface AuditFieldChangeLog {
  id: string;
  invNo: string;
  gstin: string;
  field: string;
  oldValue: string;
  newValue: string;
  user: string;
  timestamp: string;
}

interface AuditEditState {
  gstin: string;
  invNo: string;
  supplierName: string;
  date: string;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  note: string;
  status: string;
}

function formatInr(val: number): string {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export default function NotClaimItcDetailSheet({
  onBack,
  showToast,
  workingMonth = 'Oct-2026'
}: NotClaimItcDetailSheetProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [poolVersion, setPoolVersion] = useState(0);

  // Selected invoice for View modal (GST RecoManager style)
  const [viewItem, setViewItem] = useState<OldItcItem | null>(null);

  // Selected invoice for Audit modal (GST RecoManager Audit Mode)
  const [auditItem, setAuditItem] = useState<OldItcItem | null>(null);
  const [auditSavingStatus, setAuditSavingStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [auditEditState, setAuditEditState] = useState<AuditEditState>({
    gstin: '',
    invNo: '',
    supplierName: '',
    date: '',
    taxable: 0,
    igst: 0,
    cgst: 0,
    sgst: 0,
    note: '',
    status: 'Verified'
  });
  const [auditChangeLogs, setAuditChangeLogs] = useState<AuditFieldChangeLog[]>(() => {
    try {
      const saved = localStorage.getItem('gst_audit_change_logs_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  const [isLocked, setIsLocked] = useState<boolean>(() => isWorkingMonthLocked(workingMonth));

  useEffect(() => {
    setIsLocked(isWorkingMonthLocked(workingMonth));
    const handleLockEvt = () => setIsLocked(isWorkingMonthLocked(workingMonth));
    window.addEventListener(GST_LOCK_CHANGED_EVENT, handleLockEvt);
    return () => window.removeEventListener(GST_LOCK_CHANGED_EVENT, handleLockEvt);
  }, [workingMonth]);

  // Single Source of Truth: Reco engine + Old ITC carry-forward pool
  const recoData = useLiveReconciliation(workingMonth);

  const syncResult = useMemo(() => {
    return syncOldItcPool(workingMonth);
  }, [workingMonth, recoData, poolVersion]);

  const baseItems = useMemo<OldItcItem[]>(() => {
    return syncResult.unmatchedItems || [];
  }, [syncResult.unmatchedItems]);

  // Listen to old-itc-updated, register-synced, and storage events
  useEffect(() => {
    const handleUpdate = () => setPoolVersion((v) => v + 1);
    window.addEventListener('old-itc-updated', handleUpdate);
    window.addEventListener('register-synced', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('old-itc-updated', handleUpdate);
      window.removeEventListener('register-synced', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  // Filter Not Claim / Not Match items from all unmatched pool items
  const filteredItems = useMemo<OldItcItem[]>(() => {
    let items = baseItems;
    if (monthFilter && monthFilter !== 'ALL') {
      items = items.filter((i) => i.originalMonth === monthFilter);
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      items = items.filter(
        (i) =>
          (i.invNo && i.invNo.toLowerCase().includes(q)) ||
          (i.supplierName && i.supplierName.toLowerCase().includes(q)) ||
          (i.gstin && i.gstin.toLowerCase().includes(q))
      );
    }
    return items;
  }, [baseItems, monthFilter, searchTerm]);

  // Unique months available
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    baseItems.forEach((i) => {
      if (i.originalMonth) set.add(i.originalMonth);
    });
    return Array.from(set);
  }, [baseItems]);

  // Totals of filtered items (Books & 2B)
  const summaryValues = useMemo(() => {
    let taxable = 0;
    let igst = 0;
    let cgst = 0;
    let sgst = 0;
    let grandTotal = 0;
    let gTaxable = 0;
    let gIgst = 0;
    let gCgst = 0;
    let gSgst = 0;
    let gTotal = 0;

    filteredItems.forEach((r) => {
      taxable += r.bTaxable || 0;
      igst += r.bIgst || 0;
      cgst += r.bCgst || 0;
      sgst += r.bSgst || 0;
      grandTotal += r.bTotal || 0;

      const has2b = Boolean(r.month2b || r.gTaxable || r.gIgst || r.gCgst || r.gSgst) && !r.reason?.includes('Not in 2B');
      if (has2b) {
        gTaxable += r.gTaxable || 0;
        gIgst += r.gIgst || 0;
        gCgst += r.gCgst || 0;
        gSgst += r.gSgst || 0;
        gTotal += r.gTotal || 0;
      }
    });

    const totalTax = igst + cgst + sgst;
    return {
      taxable: round2(taxable),
      igst: round2(igst),
      cgst: round2(cgst),
      sgst: round2(sgst),
      totalTax: round2(totalTax),
      grandTotal: round2(grandTotal),
      gTaxable: round2(gTaxable),
      gIgst: round2(gIgst),
      gCgst: round2(gCgst),
      gSgst: round2(gSgst),
      gTotal: round2(gTotal)
    };
  }, [filteredItems]);

  // Open Audit Modal (GST RecoManager Audit Mode)
  const handleOpenAudit = (item: OldItcItem) => {
    if (isLocked) {
      showToast('Reconciliation locked hai! Audit edit nahi ho sakta.');
      return;
    }
    setAuditItem(item);
    setAuditEditState({
      gstin: item.gstin || '',
      invNo: item.invNo || '',
      supplierName: item.supplierName || '',
      date: item.date || '',
      taxable: item.bTaxable || 0,
      igst: item.bIgst || 0,
      cgst: item.bCgst || 0,
      sgst: item.bSgst || 0,
      note: item.auditNote || '',
      status: item.auditStatus || 'Verified'
    });
  };

  // Save Audit Note & Edited Books Values (Identical to ReconciliationView)
  const handleSaveAudit = async () => {
    if (isLocked) {
      showToast('This month is locked. Audit notes cannot be changed.');
      return;
    }
    if (!auditItem) return;
    setAuditSavingStatus('saving');
    try {
      const curTaxable = Number(auditEditState.taxable) || 0;
      const curIgst = Number(auditEditState.igst) || 0;
      const curCgst = Number(auditEditState.cgst) || 0;
      const curSgst = Number(auditEditState.sgst) || 0;
      const curTotal = round2(curTaxable + curIgst + curCgst + curSgst);

      // 1. Identify changes for audit change logs
      const changes: { field: string; oldVal: string; newVal: string }[] = [];
      if (cleanStr(auditItem.gstin) !== cleanStr(auditEditState.gstin)) {
        changes.push({ field: 'Supplier GSTIN', oldVal: auditItem.gstin || '-', newVal: auditEditState.gstin });
      }
      if (cleanInv(auditItem.invNo) !== cleanInv(auditEditState.invNo)) {
        changes.push({ field: 'Invoice No.', oldVal: auditItem.invNo || '-', newVal: auditEditState.invNo });
      }
      if (cleanStr(auditItem.supplierName) !== cleanStr(auditEditState.supplierName)) {
        changes.push({ field: 'Supplier Name', oldVal: auditItem.supplierName || '-', newVal: auditEditState.supplierName });
      }
      if (auditEditState.date && auditItem.date !== auditEditState.date) {
        changes.push({ field: 'Invoice Date', oldVal: auditItem.date || '-', newVal: auditEditState.date });
      }
      if (Math.abs(round2(auditItem.bTaxable - curTaxable)) > 0.01) {
        changes.push({ field: 'Taxable Value', oldVal: formatInr(auditItem.bTaxable), newVal: formatInr(curTaxable) });
      }
      if (Math.abs(round2(auditItem.bIgst - curIgst)) > 0.01) {
        changes.push({ field: 'IGST', oldVal: formatInr(auditItem.bIgst), newVal: formatInr(curIgst) });
      }
      if (Math.abs(round2(auditItem.bCgst - curCgst)) > 0.01) {
        changes.push({ field: 'CGST', oldVal: formatInr(auditItem.bCgst), newVal: formatInr(curCgst) });
      }
      if (Math.abs(round2(auditItem.bSgst - curSgst)) > 0.01) {
        changes.push({ field: 'SGST', oldVal: formatInr(auditItem.bSgst), newVal: formatInr(curSgst) });
      }

      const nowTime = new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });

      if (changes.length > 0) {
        const newLogs: AuditFieldChangeLog[] = changes.map((c) => ({
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          invNo: auditEditState.invNo || auditItem.invNo,
          gstin: auditEditState.gstin || auditItem.gstin,
          field: c.field,
          oldValue: c.oldVal,
          newValue: c.newVal,
          user: 'User',
          timestamp: nowTime
        }));
        const updatedLogs = [...newLogs, ...auditChangeLogs];
        setAuditChangeLogs(updatedLogs);
        try {
          localStorage.setItem('gst_audit_change_logs_v1', JSON.stringify(updatedLogs));
        } catch {}
      }

      // 2. Update Books Data in localStorage and database
      let rawList: any[] = [];
      try {
        const saved = localStorage.getItem('itc_register_v1');
        if (saved) rawList = JSON.parse(saved);
      } catch {}
      if (!Array.isArray(rawList) || rawList.length === 0) {
        if (Array.isArray((defaultRegisters as any)?.itc)) {
          rawList = [...(defaultRegisters as any).itc];
        }
      }

      const isPaise = rawList.some(
        (b) => (b.taxable && Math.abs(b.taxable) >= 100000) || (b.t && Math.abs(b.t) >= 100000)
      );

      const bGstinClean = cleanStr(auditItem.gstin);
      const bInvClean = cleanInv(auditItem.invNo);

      let foundIdx = rawList.findIndex((r) => r.id === auditItem.id);
      if (foundIdx === -1) {
        foundIdx = rawList.findIndex(
          (r) => cleanStr(r.g || r.gstin) === bGstinClean && cleanInv(r.n || r.invNo) === bInvClean
        );
      }

      const tVal = isPaise ? Math.round(curTaxable * 100) : curTaxable;
      const iVal = isPaise ? Math.round(curIgst * 100) : curIgst;
      const cVal = isPaise ? Math.round(curCgst * 100) : curCgst;
      const sVal = isPaise ? Math.round(curSgst * 100) : curSgst;
      const totalVal = isPaise ? Math.round(curTotal * 100) : curTotal;

      if (foundIdx !== -1) {
        const targetBookRow = {
          ...rawList[foundIdx],
          g: auditEditState.gstin,
          gstin: auditEditState.gstin,
          gstNo: auditEditState.gstin,
          n: auditEditState.invNo,
          invNo: auditEditState.invNo,
          p: auditEditState.supplierName,
          tradeName: auditEditState.supplierName,
          party: auditEditState.supplierName,
          partyName: auditEditState.supplierName,
          supplierName: auditEditState.supplierName,
          d: auditEditState.date,
          t: tVal,
          taxable: tVal,
          taxableValue: tVal,
          amount: tVal,
          i: iVal,
          igst: iVal,
          c: cVal,
          cgst: cVal,
          s: sVal,
          sgst: sVal,
          invVal: totalVal,
          totalInvoiceValue: totalVal
        };
        rawList[foundIdx] = targetBookRow;
        try {
          localStorage.setItem('itc_register_v1', JSON.stringify(rawList));
        } catch {}
        try {
          await saveRegisterRow(REGISTER_TABS.ITC_PURCHASE, targetBookRow);
        } catch {}
      }

      // 3. Check if all 6 fields match 2B
      const has2b = Boolean(auditItem.month2b || auditItem.gTaxable || auditItem.gIgst || auditItem.gCgst || auditItem.gSgst) && !auditItem.reason?.includes('Not in 2B');
      const liveAllMatch =
        has2b &&
        cleanStr(auditEditState.gstin) === cleanStr(auditItem.gGstin || auditItem.gstin) &&
        cleanInv(auditEditState.invNo) === cleanInv(auditItem.gInvNo || auditItem.invNo) &&
        Math.abs(round2(curTaxable - (auditItem.gTaxable || 0))) <= 1.0 &&
        Math.abs(round2(curIgst - (auditItem.gIgst || 0))) <= 1.0 &&
        Math.abs(round2(curCgst - (auditItem.gCgst || 0))) <= 1.0 &&
        Math.abs(round2(curSgst - (auditItem.gSgst || 0))) <= 1.0;

      const finalStatus = liveAllMatch ? 'Verified' : auditEditState.status;
      const finalNote =
        auditEditState.note.trim() ||
        (changes.length > 0
          ? `Audited and updated Books data (${changes.map((c) => c.field).join(', ')})`
          : 'Audited and verified');

      try {
        const stored = localStorage.getItem('gst_reco_audit_v1');
        const notesMap = stored ? JSON.parse(stored) : {};
        const entry = { status: finalStatus, note: finalNote, updatedAt: nowTime };
        notesMap[auditItem.id] = entry;
        notesMap[`${cleanStr(auditEditState.gstin)}_${cleanInv(auditEditState.invNo)}`] = entry;
        localStorage.setItem('gst_reco_audit_v1', JSON.stringify(notesMap));
      } catch {}

      updateOldItcAudit(auditItem.id, finalStatus, finalNote);

      window.dispatchEvent(new CustomEvent('register-synced', { detail: { tab: REGISTER_TABS.ITC_PURCHASE } }));
      window.dispatchEvent(new Event('storage'));
      await new Promise((resolve) => setTimeout(resolve, 250));

      setAuditSavingStatus('idle');
      setAuditItem(null);
      setPoolVersion((v) => v + 1);
      showToast(
        liveAllMatch
          ? `Audit saved! ${auditEditState.invNo} is now Matched (ITC Verified).`
          : `Audit changes saved for ${auditEditState.invNo}.`
      );
    } catch (e) {
      console.error(e);
      setAuditSavingStatus('idle');
      showToast('Failed to save audit note.');
    }
  };

  // Helper function to normalize mismatch field label
  const formatMismatchLabel = (field: string): string => {
    const f = field.trim().toLowerCase();
    if (f.includes('taxable')) return 'Not Match Taxable';
    if (f.includes('igst')) return 'Not Match IGST';
    if (f.includes('cgst')) return 'Not Match CGST';
    if (f.includes('sgst')) return 'Not Match SGST';
    if (f.includes('invoice')) return 'Not Match Invoice No';
    return `Not Match ${field.trim()}`;
  };

  // Helper function to format Reason according to user specification
  const getDisplayReason = (item: OldItcItem) => {
    if (item.reason && item.reason.includes('Section 16(4)')) {
      return item.reason;
    }
    if (
      item.mismatchFields &&
      item.mismatchFields.length > 0 &&
      !item.mismatchFields.includes('GSTR-2B Missing')
    ) {
      const labels = Array.from(new Set(item.mismatchFields.map(formatMismatchLabel)));
      return labels.join('\n');
    }
    if (item.reason && (item.reason.includes('Not Match:') || item.reason.includes('Wrong detail in 2B:'))) {
      const rawPart = item.reason.split(':').slice(1).join(':');
      const parts = rawPart.split(/[,/]/).map((s) => s.trim()).filter(Boolean);
      if (parts.length > 0) {
        return Array.from(new Set(parts.map(formatMismatchLabel))).join('\n');
      }
      return 'Not Match Taxable';
    }
    return 'Not in 2B\nQuarterly? -Not Filed';
  };

  // Render tag badges for status/mismatches and plain text (no box) for Quarterly? -Not Filed
  const renderReasonTags = (reasonText: string, compact = true) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: compact ? '4px' : '6px', alignItems: 'center' }}>
      {reasonText.split('\n').filter(Boolean).map((tagText, tIdx) => {
        if (tagText.includes('Quarterly?')) {
          return (
            <span
              key={tIdx}
              style={{
                fontSize: compact ? '11.5px' : '12px',
                fontWeight: 600,
                color: '#dc2626',
                whiteSpace: 'nowrap',
                lineHeight: 1.3
              }}
            >
              {tagText}
            </span>
          );
        }
        const isNotMatchTag = tagText.startsWith('Not Match') || tagText.includes('Section 16(4)');
        return (
          <span
            key={tIdx}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: compact ? '3px 8px' : '3px 9px',
              fontSize: compact ? '11px' : '11.5px',
              fontWeight: 700,
              background: isNotMatchTag ? '#FEE2E2' : '#FEF3C7',
              color: isNotMatchTag ? '#DC2626' : '#B45309',
              border: `1px solid ${isNotMatchTag ? '#FCA5A5' : '#FACC15'}`,
              borderRadius: 0,
              whiteSpace: 'nowrap',
              lineHeight: 1.25
            }}
          >
            <span style={{ fontSize: '9px', lineHeight: 1 }}>●</span>
            <span>{tagText}</span>
          </span>
        );
      })}
    </div>
  );

  // Export to Excel
  const handleExportExcel = () => {
    try {
      const exportData = filteredItems.map((r, i) => {
        const has2b = Boolean(r.month2b || r.gTaxable || r.gIgst || r.gCgst || r.gSgst) && !r.reason?.includes('Not in 2B');
        return {
          'S.No': i + 1,
          'Original Month': r.originalMonth,
          'Pending': `${r.pendingMonthsCount} Months`,
          'Reason': getDisplayReason(r),
          'Date': r.date,
          'Invoice No.': r.invNo,
          'Supplier GSTIN': r.gstin,
          'Supplier Name': r.supplierName,
          'Books Taxable (₹)': r.bTaxable,
          'Books IGST (₹)': r.bIgst,
          'Books CGST (₹)': r.bCgst,
          'Books SGST (₹)': r.bSgst,
          'Books Total (₹)': r.bTotal,
          '2B Taxable (₹)': has2b ? r.gTaxable : '-',
          '2B IGST (₹)': has2b ? r.gIgst : '-',
          '2B CGST (₹)': has2b ? r.gCgst : '-',
          '2B SGST (₹)': has2b ? r.gSgst : '-',
          '2B Total (₹)': has2b ? r.gTotal : '-'
        };
      });

      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Not_Claim_Not_Match_ITC');
      XLSX.writeFile(wb, `Not_Claim_Not_Match_ITC_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showToast('Not Claim / Not Match ITC Excel downloaded successfully!');
    } catch (e) {
      console.error(e);
      showToast('Failed to export Excel.');
    }
  };

  return (
    <section className="detail-sheet-page" style={{ padding: '4px 0 24px 0' }}>
      {/* 1. Unified Single Header & Metrics Template */}
      <div
        style={{
          background: '#ffffff',
          border: '1.5px solid #e2e8f0',
          padding: '12px 20px',
          marginBottom: '14px',
          borderRadius: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '20px',
          flexWrap: 'wrap'
        }}
      >
        {/* Left: Title & Working Month info */}
        <div style={{ minWidth: '220px', borderRight: '1.5px solid #e2e8f0', paddingRight: '20px' }}>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#241a3d', letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
            Not Claim / Not Match ITC – Follow up with Supplier
          </h2>
          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '3px', fontWeight: 600, whiteSpace: 'nowrap' }}>
            {filteredItems.length} invoices | Working Month: {workingMonth}
          </div>
        </div>

        {/* Right: 4 Metrics in single row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flex: 1,
            gap: '16px',
            minWidth: '520px'
          }}
        >
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Invoices At Risk
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#7F1D1D', marginTop: '3px' }}>
              {syncResult.notClaimCount}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Taxable At Risk
            </div>
            <div style={{ fontSize: '19px', fontWeight: 800, color: '#241a3d', marginTop: '4px' }}>
              ₹{formatInr(summaryValues.taxable)}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total ITC At Risk
            </div>
            <div style={{ fontSize: '21px', fontWeight: 800, color: '#7F1D1D', marginTop: '3px' }}>
              ₹{formatInr(syncResult.notClaimTotalItc)}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Suppliers At Risk
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#241a3d', marginTop: '3px' }}>
              {syncResult.supplierRiskSummary.length}
            </div>
          </div>
        </div>
      </div>

      {/* 3. 5 Summary Metric Boxes */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '10px',
          marginBottom: '16px'
        }}
      >
        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>Taxable Value</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#241a3d', marginTop: '4px' }}>
            ₹{formatInr(summaryValues.taxable)}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>IGST at Risk</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#241a3d', marginTop: '4px' }}>
            ₹{formatInr(summaryValues.igst)}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>CGST at Risk</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#241a3d', marginTop: '4px' }}>
            ₹{formatInr(summaryValues.cgst)}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>SGST at Risk</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#241a3d', marginTop: '4px' }}>
            ₹{formatInr(summaryValues.sgst)}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>Total ITC at Risk</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#7F1D1D', marginTop: '4px' }}>
            ₹{formatInr(summaryValues.totalTax)}
          </div>
        </div>
      </div>

      {/* 4. Main Not Claim Table Card Container with Controls & Table */}
      <div className="card gstr1-card" style={{ width: '100%', background: '#ffffff', border: '1px solid var(--line)', padding: '20px', borderRadius: 0, boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)', boxSizing: 'border-box' }}>
        {/* Controls: Search, Filter & Excel Export */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '16px',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '240px', flexWrap: 'wrap' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search Supplier Name, GSTIN, Invoice No..."
              style={{
                width: '100%',
                maxWidth: '300px',
                border: '1px solid #cbd5e1',
                padding: '6px 12px',
                fontSize: '12.5px',
                outline: 'none',
                borderRadius: 0
              }}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b', fontSize: '13px' }}
              >
                ✕ Clear
              </button>
            )}

            {/* Month Filter */}
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              style={{
                border: '1px solid #cbd5e1',
                padding: '6px 10px',
                fontSize: '12px',
                fontWeight: 600,
                color: '#334155',
                borderRadius: 0,
                background: '#f8fafc'
              }}
            >
              <option value="ALL">All Original Months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>
              Showing {filteredItems.length} of {baseItems.length} records
            </span>
            <button
              type="button"
              onClick={handleExportExcel}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#7F1D1D',
                color: '#ffffff',
                border: 'none',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                borderRadius: 0
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Export Excel
            </button>
          </div>
        </div>

        {/* 5. Main Not Claim Table */}
        <div className="detail-sheet-table-wrapper" style={{ overflowX: 'auto', border: '1px solid #e2e8f0', background: '#ffffff', width: '100%' }}>
          <table className="detail-sheet-table not-claim-reco-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', color: '#1E1747' }}>
            <thead>
              {/* Top Multi-Header Row */}
              <tr style={{ background: '#350B5E', color: '#ffffff', textAlign: 'center' }}>
                <th
                  colSpan={8}
                  style={{
                    padding: '7px 10px',
                    fontSize: '13px',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    textAlign: 'center',
                    borderRight: '1px solid rgba(255, 255, 255, 0.25)',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.15)',
                    background: '#350B5E',
                    fontFamily: "'Bricolage Grotesque', sans-serif"
                  }}
                >
                  Invoice &amp; Variance Details
                </th>
                <th
                  colSpan={5}
                  style={{
                    padding: '7px 10px',
                    fontSize: '13px',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    textAlign: 'center',
                    background: '#350B5E',
                    borderRight: '1px solid rgba(255, 255, 255, 0.25)',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.15)',
                    fontFamily: "'Bricolage Grotesque', sans-serif"
                  }}
                >
                  Books (Purchase Register)
                </th>
                <th
                  colSpan={5}
                  style={{
                    padding: '7px 10px',
                    fontSize: '13px',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    textAlign: 'center',
                    background: '#350B5E',
                    borderRight: '1px solid rgba(255, 255, 255, 0.25)',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.15)',
                    fontFamily: "'Bricolage Grotesque', sans-serif"
                  }}
                >
                  Govt GSTR-2B
                </th>
                <th
                  rowSpan={2}
                  style={{
                    padding: '10px 12px',
                    fontSize: '12px',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    textAlign: 'center',
                    minWidth: '130px',
                    width: '130px',
                    background: '#350B5E',
                    color: '#ffffff',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.15)',
                    fontFamily: "'Bricolage Grotesque', sans-serif"
                  }}
                >
                  Actions
                </th>
              </tr>

              {/* Column Header Row */}
              <tr
                style={{
                  background: '#350B5E',
                  color: '#ffffff',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap',
                  fontFamily: "'Bricolage Grotesque', sans-serif"
                }}
              >
                {/* 1. S.No */}
                <th style={{ width: '45px', minWidth: '45px', padding: '6px 8px', textAlign: 'center', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  S.No
                </th>
                {/* 2. Original Month */}
                <th style={{ width: '95px', minWidth: '95px', padding: '6px 8px', textAlign: 'center', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Original Month
                </th>
                {/* 3. Pending */}
                <th style={{ width: '85px', minWidth: '85px', padding: '6px 8px', textAlign: 'center', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Pending
                </th>
                {/* 4. Reason */}
                <th style={{ width: '230px', minWidth: '230px', padding: '6px 10px', textAlign: 'left', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Reason
                </th>
                {/* 5. Date */}
                <th style={{ width: '90px', minWidth: '90px', padding: '6px 8px', textAlign: 'center', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Date
                </th>
                {/* 6. Invoice No. */}
                <th style={{ width: '130px', minWidth: '130px', padding: '6px 10px', textAlign: 'left', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Invoice No.
                </th>
                {/* 7. Supplier GSTIN */}
                <th style={{ width: '145px', minWidth: '145px', padding: '6px 10px', textAlign: 'left', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Supplier GSTIN
                </th>
                {/* 8. Supplier Name */}
                <th style={{ width: '200px', minWidth: '200px', padding: '6px 10px', textAlign: 'left', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Supplier Name
                </th>

                {/* BOOKS (Purchase Register) 5 Columns */}
                <th style={{ width: '110px', minWidth: '110px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Taxable
                </th>
                <th style={{ width: '95px', minWidth: '95px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  IGST
                </th>
                <th style={{ width: '95px', minWidth: '95px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  CGST
                </th>
                <th style={{ width: '95px', minWidth: '95px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  SGST
                </th>
                <th style={{ width: '115px', minWidth: '115px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderRight: '1px solid rgba(255, 255, 255, 0.25)', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Total
                </th>

                {/* GOVT GSTR-2B 5 Columns */}
                <th style={{ width: '110px', minWidth: '110px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Taxable
                </th>
                <th style={{ width: '95px', minWidth: '95px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  IGST
                </th>
                <th style={{ width: '95px', minWidth: '95px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  CGST
                </th>
                <th style={{ width: '95px', minWidth: '95px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  SGST
                </th>
                <th style={{ width: '115px', minWidth: '115px', padding: '6px 8px', textAlign: 'right', background: '#350B5E', borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={19} style={{ textAlign: 'center', padding: '36px', color: '#64748b', fontSize: '14px' }}>
                    No data
                  </td>
                </tr>
              ) : (
                filteredItems.map((item, idx) => {
                  const displayReason = getDisplayReason(item);
                  const has2b = Boolean(item.month2b || item.gTaxable || item.gIgst || item.gCgst || item.gSgst) && !item.reason?.includes('Not in 2B');

                  // Render 2B amount with comparison arrow (green ▲ higher, red ▼ lower)
                  const render2bCell = (gAmt: number, bAmt: number) => {
                    if (!has2b) return <span style={{ color: '#94a3b8' }}>-</span>;
                    let arrow = null;
                    if (Math.abs(gAmt - bAmt) > 0.01) {
                      if (gAmt > bAmt) {
                        arrow = <span style={{ color: '#15803d', fontSize: '10px', marginLeft: '3px' }}>▲</span>;
                      } else {
                        arrow = <span style={{ color: '#b91c1c', fontSize: '10px', marginLeft: '3px' }}>▼</span>;
                      }
                    }
                    return (
                      <span>
                        {gAmt === 0 ? <span style={{ color: '#94a3b8' }}>0.00</span> : formatInr(gAmt)}
                        {arrow}
                      </span>
                    );
                  };

                  return (
                    <tr
                      key={item.id}
                      style={{
                        background: idx % 2 === 0 ? '#FAF8FD' : '#ffffff',
                        borderBottom: '1px solid #e2e8f0',
                        height: '42px'
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#F3EBFE')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = idx % 2 === 0 ? '#FAF8FD' : '#ffffff')}
                    >
                      {/* 1. S.No */}
                      <td style={{ width: '45px', minWidth: '45px', padding: '8px 8px', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                        {idx + 1}
                      </td>

                      {/* 2. Original Month */}
                      <td style={{ width: '95px', minWidth: '95px', padding: '8px 8px', textAlign: 'center', fontWeight: 700, color: '#334155' }}>
                        {item.originalMonth}
                      </td>

                      {/* 3. Pending */}
                      <td style={{ width: '85px', minWidth: '85px', padding: '8px 8px', textAlign: 'center', color: '#b91c1c', fontWeight: 700, fontSize: '12px' }}>
                        {item.pendingMonthsCount} Months
                      </td>

                      {/* 4. Reason: Tag badge + plain reason text */}
                      <td
                        style={{
                          width: '230px',
                          minWidth: '230px',
                          padding: '6px 10px',
                          textAlign: 'left',
                          verticalAlign: 'middle'
                        }}
                        title={displayReason}
                      >
                        {renderReasonTags(displayReason, true)}
                      </td>

                      {/* 5. Date */}
                      <td style={{ width: '90px', minWidth: '90px', padding: '8px 8px', textAlign: 'center', whiteSpace: 'nowrap', color: '#475569', fontSize: '12px' }}>
                        {item.date}
                      </td>

                      {/* 6. Invoice No. */}
                      <td style={{ width: '130px', minWidth: '130px', padding: '8px 10px', textAlign: 'left', fontWeight: 700, color: '#1E1747', fontSize: '13px' }}>
                        {item.invNo}
                      </td>

                      {/* 7. Supplier GSTIN */}
                      <td style={{ width: '145px', minWidth: '145px', padding: '8px 10px', textAlign: 'left', fontFamily: 'monospace', fontSize: '12px' }}>
                        {item.gstin}
                      </td>

                      {/* 8. Supplier Name */}
                      <td style={{ width: '200px', minWidth: '200px', padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#1E1747' }}>
                        {item.supplierName}
                      </td>

                      {/* BOOKS 5 Columns (Reco Lavender #F3EBFE) */}
                      <td style={{ width: '110px', minWidth: '110px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 600, color: '#2A2161' }}>
                        {item.bTaxable === 0 ? <span style={{ color: '#94a3b8' }}>0.00</span> : formatInr(item.bTaxable)}
                      </td>
                      <td style={{ width: '95px', minWidth: '95px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 600, color: '#2A2161' }}>
                        {item.bIgst === 0 ? <span style={{ color: '#94a3b8' }}>0.00</span> : formatInr(item.bIgst)}
                      </td>
                      <td style={{ width: '95px', minWidth: '95px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 600, color: '#2A2161' }}>
                        {item.bCgst === 0 ? <span style={{ color: '#94a3b8' }}>0.00</span> : formatInr(item.bCgst)}
                      </td>
                      <td style={{ width: '95px', minWidth: '95px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 600, color: '#2A2161' }}>
                        {item.bSgst === 0 ? <span style={{ color: '#94a3b8' }}>0.00</span> : formatInr(item.bSgst)}
                      </td>
                      <td style={{ width: '115px', minWidth: '115px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', borderRight: '1px solid #DDD6FE', fontWeight: 800, color: '#3C1A7A' }}>
                        {formatInr(item.bTotal)}
                      </td>

                      {/* GOVT GSTR-2B 5 Columns (Reco Lavender #F3EBFE) */}
                      <td style={{ width: '110px', minWidth: '110px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 600, color: '#2A2161' }}>
                        {render2bCell(item.gTaxable, item.bTaxable)}
                      </td>
                      <td style={{ width: '95px', minWidth: '95px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 600, color: '#2A2161' }}>
                        {render2bCell(item.gIgst, item.bIgst)}
                      </td>
                      <td style={{ width: '95px', minWidth: '95px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 600, color: '#2A2161' }}>
                        {render2bCell(item.gCgst, item.bCgst)}
                      </td>
                      <td style={{ width: '95px', minWidth: '95px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 600, color: '#2A2161' }}>
                        {render2bCell(item.gSgst, item.bSgst)}
                      </td>
                      <td style={{ width: '115px', minWidth: '115px', padding: '8px 8px', textAlign: 'right', background: '#F3EBFE', borderBottom: '1px solid #E6D9FA', fontWeight: 800, color: '#3C1A7A' }}>
                        {render2bCell(item.gTotal, item.bTotal)}
                      </td>

                      {/* Action Column: View, Audit (Matching ReconciliationView) */}
                      <td className="reco-actions-col" style={{ width: '145px', minWidth: '145px', padding: '8px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn-action-view"
                          onClick={() => setViewItem(item)}
                          title="View Side-by-Side Comparison"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                            <circle cx="12" cy="12" r="3"></circle>
                          </svg>
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          className="btn-action-audit"
                          onClick={() => handleOpenAudit(item)}
                          disabled={isLocked}
                          style={isLocked ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                          title={isLocked ? 'Reconciliation locked hai! Audit note edit nahi ho sakta.' : 'Add Audit Note & Mark Verified/Query'}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M12 20h9"></path>
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                          </svg>
                          <span>Audit</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ======================================================== */}
      {/* VIEW MODAL (GST RecoManager Side-by-Side Style)          */}
      {/* ======================================================== */}
      {viewItem && (() => {
        const has2b = Boolean(viewItem.month2b || viewItem.gTaxable || viewItem.gIgst || viewItem.gCgst || viewItem.gSgst) && !viewItem.reason?.includes('Not in 2B');
        const bTotalGst = round2(viewItem.bIgst + viewItem.bCgst + viewItem.bSgst);
        const gTotalGst = round2((viewItem.gIgst || 0) + (viewItem.gCgst || 0) + (viewItem.gSgst || 0));
        const dTotalGst = round2(bTotalGst - gTotalGst);

        const isGstinMatch = has2b && cleanStr(viewItem.gstin) === cleanStr(viewItem.gGstin || viewItem.gstin);
        const isInvMatch = has2b && cleanInv(viewItem.invNo) === cleanInv(viewItem.gInvNo || viewItem.invNo);
        const isTaxableMatch = has2b && Math.abs(round2(viewItem.bTaxable - (viewItem.gTaxable || 0))) <= 1.0;
        const isIgstMatch = has2b && Math.abs(round2(viewItem.bIgst - (viewItem.gIgst || 0))) <= 1.0;
        const isCgstMatch = has2b && Math.abs(round2(viewItem.bCgst - (viewItem.gCgst || 0))) <= 1.0;
        const isSgstMatch = has2b && Math.abs(round2(viewItem.bSgst - (viewItem.gSgst || 0))) <= 1.0;
        const isMatched = isGstinMatch && isInvMatch && isTaxableMatch && isIgstMatch && isCgstMatch && isSgstMatch;
        const statusLabel = has2b ? 'Not Match' : 'Not in GSTR-2B';
        const invoiceLogs = auditChangeLogs.filter(
          (l) => cleanInv(l.invNo) === cleanInv(viewItem.invNo) || cleanStr(l.gstin) === cleanStr(viewItem.gstin)
        );

        return (
          <div
            className="reco-modal-backdrop"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(3px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1050,
              padding: '16px'
            }}
            onClick={() => setViewItem(null)}
          >
            <div
              className="reco-modal-card"
              style={{
                maxWidth: '920px',
                width: '96%',
                background: '#ffffff',
                borderRadius: '16px',
                boxShadow: '0 25px 50px -12px rgba(42, 18, 80, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.05)',
                fontFamily: "'Bricolage Grotesque', system-ui, -apple-system, 'Segoe UI', sans-serif",
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Top Title Header: GST RecoManager */}
              <div
                style={{
                  padding: '20px 24px 16px 24px',
                  background: '#ffffff',
                  borderBottom: '1px solid #F0ECF8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px'
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: '21px', fontWeight: 700, color: '#350B5E', letterSpacing: '-0.01em' }}>
                    GST RecoManager
                  </h2>
                  <div style={{ margin: '6px 0 0 0', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px' }}>
                    <div style={{ fontSize: '13px', color: isMatched ? '#15803D' : '#DC2626', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '14px' }}>{isMatched ? '✓' : '⚠'}</span>
                      <span>
                        {!has2b
                          ? 'Not in GSTR-2B – Ineligible for ITC until reflected in Govt portal'
                          : `Mismatch Detected (${viewItem.itcMatchRatio || ''}) – ITC Verification Required`}
                      </span>
                    </div>

                    {/* Field Match / Mismatch Tags */}
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      {[
                        { label: 'GST No', match: isGstinMatch },
                        { label: 'Invoice', match: isInvMatch },
                        { label: 'Taxable', match: isTaxableMatch },
                        { label: 'IGST', match: isIgstMatch },
                        { label: 'CGST', match: isCgstMatch },
                        { label: 'SGST', match: isSgstMatch }
                      ].map((f) => (
                        <span
                          key={f.label}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            background: f.match ? '#DCFCE7' : '#FEE2E2',
                            color: f.match ? '#15803D' : '#B42318',
                            border: f.match ? '1px solid #86EFAC' : '1px solid #FCA5A5'
                          }}
                        >
                          <span>{f.label}</span>
                          <strong style={{ fontWeight: 800 }}>{f.match ? '✓' : '✕'}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 12px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      background: isMatched ? '#DCFCE7' : '#FEE2E2',
                      color: isMatched ? '#14532D' : '#991B1B',
                      border: isMatched ? '1px solid #86EFAC' : '1px solid #FCA5A5'
                    }}
                  >
                    <span>●</span>
                    <span>{statusLabel}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewItem(null)}
                    style={{
                      width: '36px',
                      height: '36px',
                      minWidth: '36px',
                      borderRadius: '8px',
                      background: '#F4EFFC',
                      border: 'none',
                      color: '#350B5E',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      fontSize: '16px',
                      fontWeight: 700,
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#E8DDF7')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = '#F4EFFC')}
                    title="Close"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div style={{ padding: '20px 24px', maxHeight: '76vh', overflowY: 'auto' }}>
                {/* 1. Two Party Cards (Side by Side) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginBottom: '18px' }}>
                  {/* Books Party */}
                  <div style={{ background: '#FAF5FE', border: '1.5px solid #DDD6FE', borderRadius: '12px', padding: '16px 20px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#5B21B6', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '8px' }}>
                      BOOKS PARTY (AS PER PURCHASE REGISTER)
                    </div>
                    <div style={{ fontSize: '17px', fontWeight: 700, color: '#1E1B4B', lineHeight: 1.25 }}>
                      {viewItem.supplierName || 'Unknown Supplier'}
                    </div>
                    <div style={{ fontSize: '13px', color: '#4B5563', marginTop: '10px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>GSTIN:</span>
                      <strong style={{ color: '#0F172A', fontWeight: 600, letterSpacing: '0.02em' }}>{viewItem.gstin || '-'}</strong>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          background: isGstinMatch ? '#DCFCE7' : '#FEE2E2',
                          color: isGstinMatch ? '#15803D' : '#B42318',
                          fontSize: '11px',
                          fontWeight: 800,
                          lineHeight: 1
                        }}
                      >
                        {isGstinMatch ? '✓' : '✕'}
                      </span>
                    </div>
                  </div>

                  {/* GST Portal Party */}
                  <div style={{ background: '#F0FDFA', border: '1.5px solid #A7F3D0', borderRadius: '12px', padding: '16px 20px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '8px' }}>
                      GST PORTAL PARTY (AS PER GSTR-2B)
                    </div>
                    <div style={{ fontSize: '17px', fontWeight: 700, color: '#0F172A', lineHeight: 1.25 }}>
                      {has2b ? (viewItem.gTradeName || viewItem.supplierName || 'Unknown Supplier').toUpperCase() : '-'}
                    </div>
                    <div style={{ fontSize: '13px', color: '#4B5563', marginTop: '10px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>GSTIN:</span>
                      <strong style={{ color: '#0F172A', fontWeight: 600, letterSpacing: '0.02em' }}>{has2b ? (viewItem.gGstin || viewItem.gstin || '-') : '-'}</strong>
                      {has2b && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: '18px',
                            height: '18px',
                            borderRadius: '50%',
                            background: '#DCFCE7',
                            color: '#15803D',
                            fontSize: '11px',
                            fontWeight: 800,
                            lineHeight: 1
                          }}
                        >
                          ✓
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. Card 1: BOOKS (PURCHASE REGISTER) */}
                <div style={{ border: '1.5px solid #DDD6FE', borderRadius: '12px', overflow: 'hidden', background: '#ffffff', marginBottom: '16px', boxShadow: '0 2px 8px rgba(53, 11, 94, 0.04)' }}>
                  <div style={{ padding: '10px 16px', background: '#F3E8FF', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #E9D5FF' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#4C1D95', letterSpacing: '0.03em' }}>
                      BOOKS (PURCHASE REGISTER)
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#581C87', fontWeight: 600 }}>
                      {viewItem.supplierName || '-'} • {viewItem.gstin || '-'}
                    </div>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ background: '#350B5E' }}>
                        <th style={{ padding: '10px 12px', textAlign: 'left', width: '22%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>SOURCE / INV NO.</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '15%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TAXABLE AMOUNT (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '10%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>IGST (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '10%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>CGST (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '10%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>SGST (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '16%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TOTAL GST (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '17%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TOTAL VALUE (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ height: '52px', background: '#ffffff' }}>
                        <td style={{ padding: '10px 12px', textAlign: 'left' }}>
                          <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>{viewItem.invNo || '-'}</span>
                            <span style={{ fontSize: '12px', fontWeight: 800, color: isInvMatch ? '#15803D' : '#DC2626' }}>
                              {isInvMatch ? '✓' : '✕'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(viewItem.bTaxable)}</span>
                          <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: isTaxableMatch ? '#15803D' : '#DC2626' }}>
                            {isTaxableMatch ? '✓' : '✕'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(viewItem.bIgst)}</span>
                          <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: isIgstMatch ? '#15803D' : '#DC2626' }}>
                            {isIgstMatch ? '✓' : '✕'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(viewItem.bCgst)}</span>
                          <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: isCgstMatch ? '#15803D' : '#DC2626' }}>
                            {isCgstMatch ? '✓' : '✕'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(viewItem.bSgst)}</span>
                          <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: isSgstMatch ? '#15803D' : '#DC2626' }}>
                            {isSgstMatch ? '✓' : '✕'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#350B5E', fontSize: '13.5px', fontVariantNumeric: 'tabular-nums' }}>
                          <span>{formatInr(bTotalGst)}</span>
                          <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: has2b && Math.abs(dTotalGst) <= 1 ? '#15803D' : '#DC2626' }}>
                            {has2b && Math.abs(dTotalGst) <= 1 ? '✓' : '✕'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#350B5E', fontSize: '13.5px', fontVariantNumeric: 'tabular-nums' }}>
                          <span>{formatInr(viewItem.bTotal)}</span>
                          <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: has2b && Math.abs(viewItem.bTotal - (viewItem.gTotal || 0)) <= 1 ? '#15803D' : '#DC2626' }}>
                            {has2b && Math.abs(viewItem.bTotal - (viewItem.gTotal || 0)) <= 1 ? '✓' : '✕'}
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 3. Card 2: GOVT GSTR-2B */}
                <div style={{ border: '1.5px solid #A5F3FC', borderRadius: '12px', overflow: 'hidden', background: '#ffffff', marginBottom: '18px', boxShadow: '0 2px 8px rgba(14, 116, 144, 0.04)' }}>
                  <div style={{ padding: '10px 16px', background: '#CFFAFE', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #A5F3FC' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#0E7490', letterSpacing: '0.03em' }}>
                      GOVT GSTR-2B
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#0369A1', fontWeight: 600 }}>
                      {has2b ? `${(viewItem.gTradeName || viewItem.supplierName || '-').toUpperCase()} • ${viewItem.gGstin || viewItem.gstin || '-'}` : 'Not available in Govt GSTR-2B'}
                    </div>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ background: '#155E75' }}>
                        <th style={{ padding: '10px 12px', textAlign: 'left', width: '22%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>SOURCE / INV NO.</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '15%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TAXABLE AMOUNT (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '10%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>IGST (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '10%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>CGST (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '10%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>SGST (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '16%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TOTAL GST (₹)</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: '17%', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TOTAL VALUE (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ height: '52px', background: '#ffffff' }}>
                        <td style={{ padding: '10px 12px', textAlign: 'left' }}>
                          <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>{has2b ? (viewItem.gInvNo || viewItem.invNo || '-') : '-'}</span>
                            {has2b && <span style={{ fontSize: '12px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                          </div>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(has2b ? viewItem.gTaxable : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(has2b ? viewItem.gIgst : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(has2b ? viewItem.gCgst : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(has2b ? viewItem.gSgst : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#0E7490', fontSize: '13.5px', fontVariantNumeric: 'tabular-nums' }}>
                          <span>{formatInr(has2b ? gTotalGst : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#0E7490', fontSize: '13.5px', fontVariantNumeric: 'tabular-nums' }}>
                          <span>{formatInr(has2b ? viewItem.gTotal : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '12px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 4. Action Guidance */}
                <div
                  style={{
                    marginTop: '12px',
                    fontSize: '13px',
                    fontWeight: 500,
                    color: '#DC2626',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <span style={{ fontSize: '14px', fontWeight: 700 }}>⚠</span>
                  <span>
                    {has2b
                      ? 'Books GST and 2B GST not match. Please check original invoice copy & verify.'
                      : 'Not available in Govt GSTR-2B portal. Ineligible for ITC until reflected in GSTR-2B.'}
                  </span>
                </div>

                {/* Audit Observation inside View Modal if available */}
                {viewItem.auditNote && (
                  <div style={{ marginTop: '16px', padding: '12px 16px', background: '#F8F6FC', borderRadius: '10px', borderLeft: '4px solid #3B1A6B' }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#3B1A6B', textTransform: 'uppercase', marginBottom: '4px' }}>
                      Saved Audit Observation ({viewItem.auditStatus || 'Pending'}):
                    </div>
                    <div style={{ fontSize: '13px', color: '#1E293B', fontWeight: 500 }}>{viewItem.auditNote}</div>
                    {viewItem.auditUpdatedAt && (
                      <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px', fontWeight: 500 }}>
                        Updated: {viewItem.auditUpdatedAt}
                      </div>
                    )}
                  </div>
                )}

                {/* Audit Change Log in View Modal */}
                {invoiceLogs.length > 0 && (
                  <div style={{ marginTop: '16px', background: '#FBFAFD', border: '1px solid #EBE4F3', borderRadius: '10px', padding: '12px 16px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#3B1A6B', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                      <span>📋</span>
                      <span>Audit Change Trail (Audit Log):</span>
                      <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 500 }}>({invoiceLogs.length} changes recorded)</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '130px', overflowY: 'auto' }}>
                      {invoiceLogs.map((log) => (
                        <div key={log.id} style={{ fontSize: '12px', background: '#ffffff', border: '1px solid #EAE5F2', borderRadius: '6px', padding: '6px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <strong style={{ color: '#2A1250' }}>{log.field}:</strong>{' '}
                            <span style={{ color: '#B42318', textDecoration: 'line-through' }}>{log.oldValue}</span>{' '}
                            ➔{' '}
                            <span style={{ color: '#166534', fontWeight: 700 }}>{log.newValue}</span>
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', whiteSpace: 'nowrap', marginLeft: '12px' }}>
                            by <strong>{log.user}</strong> on {log.timestamp}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div
                style={{
                  padding: '14px 24px',
                  background: '#FBFAFD',
                  borderTop: '1px solid #EBE6F3',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center'
                }}
              >
                <button
                  type="button"
                  onClick={() => setViewItem(null)}
                  style={{
                    height: '42px',
                    padding: '0 24px',
                    borderRadius: '8px',
                    background: '#350B5E',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 2px 8px rgba(53, 11, 94, 0.25)',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#250742')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = '#350B5E')}
                >
                  Close View
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ======================================================== */}
      {/* AUDIT MODAL (GST RecoManager Audit Mode - Same as Reco)  */}
      {/* ======================================================== */}
      {auditItem && (() => {
        const has2b = Boolean(auditItem.month2b || auditItem.gTaxable || auditItem.gIgst || auditItem.gCgst || auditItem.gSgst) && !auditItem.reason?.includes('Not in 2B');
        const curTaxable = Number(auditEditState.taxable) || 0;
        const curIgst = Number(auditEditState.igst) || 0;
        const curCgst = Number(auditEditState.cgst) || 0;
        const curSgst = Number(auditEditState.sgst) || 0;
        const curTotal = round2(curTaxable + curIgst + curCgst + curSgst);

        const diffTaxable = round2(curTaxable - (auditItem.gTaxable || 0));
        const diffIgst = round2(curIgst - (auditItem.gIgst || 0));
        const diffCgst = round2(curCgst - (auditItem.gCgst || 0));
        const diffSgst = round2(curSgst - (auditItem.gSgst || 0));
        const diffTotal = round2(curTotal - (auditItem.gTotal || 0));

        const isGstinMatch = has2b && cleanStr(auditEditState.gstin) === cleanStr(auditItem.gGstin || auditItem.gstin);
        const isInvMatch = has2b && cleanInv(auditEditState.invNo) === cleanInv(auditItem.gInvNo || auditItem.invNo);
        const isTaxableMatch = has2b && Math.abs(diffTaxable) <= 1.0;
        const isIgstMatch = has2b && Math.abs(diffIgst) <= 1.0;
        const isCgstMatch = has2b && Math.abs(diffCgst) <= 1.0;
        const isSgstMatch = has2b && Math.abs(diffSgst) <= 1.0;

        const all6Match = isGstinMatch && isInvMatch && isTaxableMatch && isIgstMatch && isCgstMatch && isSgstMatch;

        const invoiceLogs = auditChangeLogs.filter(
          (l) => cleanInv(l.invNo) === cleanInv(auditItem.invNo) || cleanStr(l.gstin) === cleanStr(auditItem.gstin)
        );

        const handleCopyAllFrom2b = () => {
          if (!has2b) return;
          setAuditEditState((prev) => ({
            ...prev,
            gstin: auditItem.gGstin || auditItem.gstin || prev.gstin,
            invNo: auditItem.gInvNo || auditItem.invNo || prev.invNo,
            supplierName: auditItem.gTradeName || auditItem.supplierName || prev.supplierName,
            date: auditItem.gDate || auditItem.date || prev.date,
            taxable: auditItem.gTaxable || 0,
            igst: auditItem.gIgst || 0,
            cgst: auditItem.gCgst || 0,
            sgst: auditItem.gSgst || 0
          }));
          showToast('Copied GSTR-2B values to Books inputs.');
        };

        const gTotalGst = round2((auditItem.gIgst || 0) + (auditItem.gCgst || 0) + (auditItem.gSgst || 0));
        const curTotalGst = round2(curIgst + curCgst + curSgst);
        const diffTotalGst = round2(curTotalGst - gTotalGst);

        return (
          <div
            className="reco-modal-backdrop"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(3px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1050,
              padding: '16px'
            }}
            onClick={() => setAuditItem(null)}
          >
            <div
              className="reco-modal-card"
              style={{
                maxWidth: '920px',
                width: '96%',
                maxHeight: '90vh',
                background: '#ffffff',
                borderRadius: '16px',
                boxShadow: '0 25px 50px -12px rgba(42, 18, 80, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.05)',
                fontFamily: "'Bricolage Grotesque', system-ui, -apple-system, 'Segoe UI', sans-serif",
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* In-Modal Quick Normal Round Spinner */}
              {auditSavingStatus === 'saving' && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(255, 255, 255, 0.82)',
                    backdropFilter: 'blur(2px)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 200,
                    borderRadius: '16px'
                  }}
                >
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      border: '3.5px solid #E2E8F0',
                      borderTopColor: '#15803D',
                      borderRadius: '50%',
                      animation: 'spin 0.6s linear infinite',
                      marginBottom: '10px'
                    }}
                  />
                  <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#1E293B' }}>
                    Saving...
                  </div>
                </div>
              )}

              {/* Top Title Header: GST RecoManager (Audit Mode) */}
              <div
                style={{
                  padding: '14px 20px 12px 20px',
                  background: '#ffffff',
                  borderBottom: '1px solid #F0ECF8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 700, color: '#350B5E', letterSpacing: '-0.01em' }}>
                      GST RecoManager
                    </h2>
                    <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', background: '#F4EFFC', color: '#350B5E', border: '1px solid #DDD6FE' }}>
                      AUDIT MODE
                    </span>
                  </div>
                  <div style={{ margin: '4px 0 0 0', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 10px' }}>
                    <div style={{ fontSize: '12.5px', color: all6Match ? '#15803D' : '#DC2626', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <span style={{ fontSize: '13px' }}>{all6Match ? '✓' : '⚠'}</span>
                      <span>
                        {all6Match
                          ? `6/6 Fields Match – Verified & Eligible for ITC Claim (${auditItem.month2b || workingMonth})`
                          : !has2b
                            ? 'Not in GSTR-2B – Ineligible for ITC until reflected in Govt portal'
                            : `Mismatch Detected (${auditItem.itcMatchRatio || ''}) – ITC Verification Required`}
                      </span>
                    </div>

                    {/* Field Match / Mismatch Tags */}
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                      {[
                        { label: 'GST No', match: isGstinMatch },
                        { label: 'Invoice', match: isInvMatch },
                        { label: 'Taxable', match: isTaxableMatch },
                        { label: 'IGST', match: isIgstMatch },
                        { label: 'CGST', match: isCgstMatch },
                        { label: 'SGST', match: isSgstMatch }
                      ].map((f) => (
                        <span
                          key={f.label}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '10.5px',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            background: f.match ? '#DCFCE7' : '#FEE2E2',
                            color: f.match ? '#15803D' : '#B42318',
                            border: f.match ? '1px solid #86EFAC' : '1px solid #FCA5A5'
                          }}
                        >
                          <span>{f.label}</span>
                          <strong style={{ fontWeight: 800 }}>{f.match ? '✓' : '✕'}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      background: all6Match ? '#DCFCE7' : '#FEE2E2',
                      color: all6Match ? '#14532D' : '#991B1B',
                      border: all6Match ? '1px solid #86EFAC' : '1px solid #FCA5A5'
                    }}
                  >
                    <span>●</span>
                    <span>{all6Match ? 'Matched (Auto)' : has2b ? 'Not Match' : 'Not in GSTR-2B'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setAuditItem(null)}
                    style={{
                      width: '32px',
                      height: '32px',
                      minWidth: '32px',
                      borderRadius: '8px',
                      background: '#F4EFFC',
                      border: 'none',
                      color: '#350B5E',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      fontSize: '15px',
                      fontWeight: 700,
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#E8DDF7')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = '#F4EFFC')}
                    title="Close"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div style={{ padding: '14px 20px', maxHeight: 'calc(90vh - 125px)', overflowY: 'auto' }}>
                {/* 1. Two Party Cards (Side by Side) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                  {/* Books Party */}
                  <div style={{ background: '#FAF5FE', border: '1.5px solid #DDD6FE', borderRadius: '10px', padding: '10px 14px' }}>
                    <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#5B21B6', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '5px' }}>
                      BOOKS PARTY (AS PER PURCHASE REGISTER)
                    </div>
                    <input
                      type="text"
                      value={auditEditState.supplierName}
                      onChange={(e) => setAuditEditState((prev) => ({ ...prev, supplierName: e.target.value }))}
                      placeholder="Supplier Name..."
                      title="Edit Supplier Name in Books"
                      style={{
                        width: '100%',
                        height: '28px',
                        padding: '0 8px',
                        border: '1.5px solid #DDD6FE',
                        borderRadius: '6px',
                        background: '#ffffff',
                        color: '#1E1B4B',
                        fontWeight: 700,
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box'
                      }}
                    />
                    <div style={{ fontSize: '12.5px', color: '#4B5563', marginTop: '6px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>GSTIN:</span>
                      <input
                        type="text"
                        value={auditEditState.gstin}
                        onChange={(e) => setAuditEditState((prev) => ({ ...prev, gstin: e.target.value.toUpperCase() }))}
                        maxLength={15}
                        placeholder="15-digit GSTIN"
                        title="Edit GSTIN in Books"
                        style={{
                          width: '165px',
                          height: '26px',
                          padding: '0 8px',
                          border: isGstinMatch ? '1.5px solid #86EFAC' : '1.5px solid #FCA5A5',
                          borderRadius: '6px',
                          background: '#ffffff',
                          color: '#0F172A',
                          fontWeight: 600,
                          fontSize: '12px',
                          outline: 'none',
                          boxSizing: 'border-box',
                          letterSpacing: '0.02em'
                        }}
                      />
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '17px',
                          height: '17px',
                          borderRadius: '50%',
                          background: isGstinMatch ? '#DCFCE7' : '#FEE2E2',
                          color: isGstinMatch ? '#15803D' : '#B42318',
                          fontSize: '10.5px',
                          fontWeight: 800,
                          lineHeight: 1
                        }}
                      >
                        {isGstinMatch ? '✓' : '✕'}
                      </span>
                    </div>
                  </div>

                  {/* GST Portal Party */}
                  <div style={{ background: '#F0FDFA', border: '1.5px solid #A7F3D0', borderRadius: '10px', padding: '10px 14px' }}>
                    <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#0E7490', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '5px' }}>
                      GST PORTAL PARTY (AS PER GSTR-2B)
                    </div>
                    <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F172A', lineHeight: 1.25, height: '28px', display: 'flex', alignItems: 'center' }}>
                      {has2b ? (auditItem.gTradeName || auditItem.supplierName || 'Unknown Supplier').toUpperCase() : '-'}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#4B5563', marginTop: '6px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>GSTIN:</span>
                      <strong style={{ color: '#0F172A', fontWeight: 600, letterSpacing: '0.02em' }}>{has2b ? (auditItem.gGstin || auditItem.gstin || '-') : '-'}</strong>
                      {has2b && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: '17px',
                            height: '17px',
                            borderRadius: '50%',
                            background: '#DCFCE7',
                            color: '#15803D',
                            fontSize: '10.5px',
                            fontWeight: 800,
                            lineHeight: 1
                          }}
                        >
                          ✓
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. Card 1: BOOKS (PURCHASE REGISTER) - Editable in Audit */}
                <div style={{ border: '1.5px solid #DDD6FE', borderRadius: '10px', overflow: 'hidden', background: '#ffffff', marginBottom: '12px', boxShadow: '0 2px 8px rgba(53, 11, 94, 0.04)' }}>
                  <div style={{ padding: '7px 14px', background: '#F3E8FF', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #E9D5FF' }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#4C1D95', letterSpacing: '0.03em' }}>
                      BOOKS (PURCHASE REGISTER)
                    </div>
                    {has2b && (
                      <button
                        type="button"
                        onClick={handleCopyAllFrom2b}
                        style={{
                          background: '#350B5E',
                          color: '#ffffff',
                          border: 'none',
                          padding: '3px 10px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          borderRadius: '6px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          boxShadow: '0 2px 4px rgba(53, 11, 94, 0.15)',
                          transition: 'all 0.15s ease'
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#250742')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#350B5E')}
                        title="Auto-fill Books with 2B values to match"
                      >
                        <span>⚡</span>
                        <span>Copy with 2B</span>
                      </button>
                    )}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                    <thead>
                      <tr style={{ background: '#350B5E' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left', width: '21%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>SOURCE / INV NO.</th>
                        <th style={{ padding: '8px 8px', textAlign: 'right', width: '15%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TAXABLE AMOUNT (₹)</th>
                        <th style={{ padding: '8px 8px', textAlign: 'right', width: '11%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>IGST (₹)</th>
                        <th style={{ padding: '8px 8px', textAlign: 'right', width: '10%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>CGST (₹)</th>
                        <th style={{ padding: '8px 8px', textAlign: 'right', width: '10%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>SGST (₹)</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: '16%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TOTAL GST (₹)</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: '17%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TOTAL VALUE (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ height: '46px', background: '#ffffff' }}>
                        <td style={{ padding: '6px 10px', textAlign: 'left' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <input
                              type="text"
                              value={auditEditState.invNo}
                              onChange={(e) => setAuditEditState((prev) => ({ ...prev, invNo: e.target.value }))}
                              placeholder="Invoice No."
                              style={{
                                width: '100%',
                                height: '28px',
                                padding: '0 7px',
                                border: isInvMatch ? '1px solid #CBD5E1' : '1.5px solid #FCA5A5',
                                borderRadius: '6px',
                                background: isInvMatch ? '#ffffff' : '#FEF2F2',
                                color: '#0F172A',
                                fontWeight: 600,
                                fontSize: '12px',
                                outline: 'none',
                                boxSizing: 'border-box'
                              }}
                            />
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: isInvMatch ? '#15803D' : '#DC2626' }}>
                              {isInvMatch ? '✓' : '✕'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                            <input
                              type="number"
                              step="0.01"
                              value={auditEditState.taxable}
                              onChange={(e) => setAuditEditState((prev) => ({ ...prev, taxable: parseFloat(e.target.value) || 0 }))}
                              style={{
                                width: '86px',
                                height: '28px',
                                padding: '0 5px',
                                border: isTaxableMatch ? '1px solid #CBD5E1' : '1.5px solid #FCA5A5',
                                borderRadius: '6px',
                                background: isTaxableMatch ? '#ffffff' : '#FEF2F2',
                                color: '#0F172A',
                                fontWeight: 600,
                                fontSize: '12px',
                                textAlign: 'right',
                                outline: 'none',
                                boxSizing: 'border-box',
                                fontVariantNumeric: 'tabular-nums'
                              }}
                            />
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: isTaxableMatch ? '#15803D' : '#DC2626' }}>
                              {isTaxableMatch ? '✓' : '✕'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                            <input
                              type="number"
                              step="0.01"
                              value={auditEditState.igst}
                              onChange={(e) => setAuditEditState((prev) => ({ ...prev, igst: parseFloat(e.target.value) || 0 }))}
                              style={{
                                width: '74px',
                                height: '28px',
                                padding: '0 5px',
                                border: isIgstMatch ? '1px solid #CBD5E1' : '1.5px solid #FCA5A5',
                                borderRadius: '6px',
                                background: isIgstMatch ? '#ffffff' : '#FEF2F2',
                                color: '#0F172A',
                                fontWeight: 600,
                                fontSize: '12px',
                                textAlign: 'right',
                                outline: 'none',
                                boxSizing: 'border-box',
                                fontVariantNumeric: 'tabular-nums'
                              }}
                            />
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: isIgstMatch ? '#15803D' : '#DC2626' }}>
                              {isIgstMatch ? '✓' : '✕'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                            <input
                              type="number"
                              step="0.01"
                              value={auditEditState.cgst}
                              onChange={(e) => setAuditEditState((prev) => ({ ...prev, cgst: parseFloat(e.target.value) || 0 }))}
                              style={{
                                width: '66px',
                                height: '28px',
                                padding: '0 5px',
                                border: isCgstMatch ? '1px solid #CBD5E1' : '1.5px solid #FCA5A5',
                                borderRadius: '6px',
                                background: isCgstMatch ? '#ffffff' : '#FEF2F2',
                                color: '#0F172A',
                                fontWeight: 600,
                                fontSize: '12px',
                                textAlign: 'right',
                                outline: 'none',
                                boxSizing: 'border-box',
                                fontVariantNumeric: 'tabular-nums'
                              }}
                            />
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: isCgstMatch ? '#15803D' : '#DC2626' }}>
                              {isCgstMatch ? '✓' : '✕'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                            <input
                              type="number"
                              step="0.01"
                              value={auditEditState.sgst}
                              onChange={(e) => setAuditEditState((prev) => ({ ...prev, sgst: parseFloat(e.target.value) || 0 }))}
                              style={{
                                width: '66px',
                                height: '28px',
                                padding: '0 5px',
                                border: isSgstMatch ? '1px solid #CBD5E1' : '1.5px solid #FCA5A5',
                                borderRadius: '6px',
                                background: isSgstMatch ? '#ffffff' : '#FEF2F2',
                                color: '#0F172A',
                                fontWeight: 600,
                                fontSize: '12px',
                                textAlign: 'right',
                                outline: 'none',
                                boxSizing: 'border-box',
                                fontVariantNumeric: 'tabular-nums'
                              }}
                            />
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: isSgstMatch ? '#15803D' : '#DC2626' }}>
                              {isSgstMatch ? '✓' : '✕'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 600, color: '#350B5E', fontSize: '13px', fontVariantNumeric: 'tabular-nums' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                            <span>{formatInr(curTotalGst)}</span>
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: has2b && Math.abs(diffTotalGst) <= 1 ? '#15803D' : '#DC2626' }}>
                              {has2b && Math.abs(diffTotalGst) <= 1 ? '✓' : '✕'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 600, color: '#350B5E', fontSize: '13px', fontVariantNumeric: 'tabular-nums' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                            <span>{formatInr(curTotal)}</span>
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: has2b && Math.abs(diffTotal) <= 1 ? '#15803D' : '#DC2626' }}>
                              {has2b && Math.abs(diffTotal) <= 1 ? '✓' : '✕'}
                            </span>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 3. Card 2: GOVT GSTR-2B */}
                <div style={{ border: '1.5px solid #A5F3FC', borderRadius: '10px', overflow: 'hidden', background: '#ffffff', marginBottom: '10px', boxShadow: '0 2px 8px rgba(14, 116, 144, 0.04)' }}>
                  <div style={{ padding: '7px 14px', background: '#CFFAFE', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #A5F3FC' }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#0E7490', letterSpacing: '0.03em' }}>
                      GOVT GSTR-2B
                    </div>
                    <div style={{ fontSize: '11px', color: '#0369A1', fontWeight: 600 }}>
                      {has2b ? `${(auditItem.gTradeName || auditItem.supplierName || '-').toUpperCase()} • ${auditItem.gGstin || auditItem.gstin || '-'}` : 'Not available in Govt GSTR-2B'}
                    </div>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                    <thead>
                      <tr style={{ background: '#155E75' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left', width: '21%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>SOURCE / INV NO.</th>
                        <th style={{ padding: '8px 8px', textAlign: 'right', width: '15%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TAXABLE AMOUNT (₹)</th>
                        <th style={{ padding: '8px 8px', textAlign: 'right', width: '11%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>IGST (₹)</th>
                        <th style={{ padding: '8px 8px', textAlign: 'right', width: '10%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>CGST (₹)</th>
                        <th style={{ padding: '8px 8px', textAlign: 'right', width: '10%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>SGST (₹)</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: '16%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TOTAL GST (₹)</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: '17%', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', color: '#ffffff' }}>TOTAL VALUE (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ height: '42px', background: '#ffffff' }}>
                        <td style={{ padding: '8px 10px', textAlign: 'left' }}>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>{has2b ? (auditItem.gInvNo || auditItem.invNo || '-') : '-'}</span>
                            {has2b && <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                          </div>
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(has2b ? auditItem.gTaxable : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(has2b ? auditItem.gIgst : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(has2b ? auditItem.gCgst : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: '#0F172A' }}>
                          <span>{formatInr(has2b ? auditItem.gSgst : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, color: '#0E7490', fontSize: '13px', fontVariantNumeric: 'tabular-nums' }}>
                          <span>{formatInr(has2b ? gTotalGst : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, color: '#0E7490', fontSize: '13px', fontVariantNumeric: 'tabular-nums' }}>
                          <span>{formatInr(has2b ? auditItem.gTotal : 0)}</span>
                          {has2b && <span style={{ marginLeft: '5px', fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>✓</span>}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 4. Action Guidance */}
                <div
                  style={{
                    marginTop: '8px',
                    fontSize: '12.5px',
                    fontWeight: 500,
                    color: all6Match ? '#15803D' : '#DC2626',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <span style={{ fontSize: '13.5px', fontWeight: 700 }}>{all6Match ? '✓' : '⚠'}</span>
                  <span>
                    {all6Match
                      ? 'Books & GSTR-2B matched. Verified for ITC claim.'
                      : has2b
                        ? 'Books GST and 2B GST not match. Please check original invoice copy & verify.'
                        : 'Not available in Govt GSTR-2B. You can edit Books details or record an audit note.'}
                  </span>
                </div>

                {/* 5. Audit Observation Remarks */}
                <div style={{ marginTop: '10px' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#350B5E', marginBottom: '4px' }}>
                    Audit Observation / Remark (Optional)
                  </label>
                  <textarea
                    value={auditEditState.note}
                    onChange={(e) => setAuditEditState((prev) => ({ ...prev, note: e.target.value }))}
                    placeholder="Enter audit explanation or reference..."
                    style={{
                      width: '100%',
                      height: '48px',
                      padding: '8px 12px',
                      border: '1.5px solid #DCCFF3',
                      borderRadius: '8px',
                      background: '#ffffff',
                      color: '#1E293B',
                      fontSize: '12.5px',
                      fontFamily: "'Bricolage Grotesque', system-ui, sans-serif",
                      outline: 'none',
                      resize: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                {/* 6. Audit Change Trail */}
                {invoiceLogs.length > 0 && (
                  <div style={{ marginTop: '10px', background: '#FBFAFD', border: '1px solid #EBE4F3', borderRadius: '8px', padding: '10px 12px' }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#350B5E', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                      <span>📋</span>
                      <span>Audit Change Trail (Audit Log History):</span>
                      <span style={{ fontSize: '10.5px', color: '#64748B', fontWeight: 500 }}>({invoiceLogs.length} changes recorded)</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '90px', overflowY: 'auto' }}>
                      {invoiceLogs.map((log) => (
                        <div key={log.id} style={{ fontSize: '11.5px', background: '#ffffff', border: '1px solid #EAE5F2', borderRadius: '6px', padding: '5px 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <strong style={{ color: '#2A1250' }}>{log.field}:</strong>{' '}
                            <span style={{ color: '#B42318', textDecoration: 'line-through' }}>{log.oldValue}</span>{' '}
                            ➔{' '}
                            <span style={{ color: '#166534', fontWeight: 700 }}>{log.newValue}</span>
                          </div>
                          <div style={{ fontSize: '10.5px', color: '#64748B', whiteSpace: 'nowrap', marginLeft: '12px' }}>
                            by <strong>{log.user}</strong> on {log.timestamp}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div
                style={{
                  padding: '10px 20px',
                  background: '#FBFAFD',
                  borderTop: '1px solid #EBE6F3',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: '10px'
                }}
              >
                <button
                  type="button"
                  disabled={auditSavingStatus !== 'idle'}
                  onClick={() => setAuditItem(null)}
                  style={{
                    height: '38px',
                    padding: '0 18px',
                    borderRadius: '8px',
                    background: '#ffffff',
                    color: '#475569',
                    border: '1.5px solid #CBD5E1',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: auditSavingStatus !== 'idle' ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: auditSavingStatus !== 'idle' ? 0.6 : 1,
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    if (auditSavingStatus === 'idle') e.currentTarget.style.background = '#F8FAFC';
                  }}
                  onMouseLeave={(e) => {
                    if (auditSavingStatus === 'idle') e.currentTarget.style.background = '#ffffff';
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isLocked || auditSavingStatus !== 'idle'}
                  onClick={handleSaveAudit}
                  style={{
                    height: '38px',
                    padding: '0 20px',
                    borderRadius: '8px',
                    background: isLocked || auditSavingStatus !== 'idle' ? '#94a3b8' : '#15803D',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: isLocked || auditSavingStatus !== 'idle' ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    boxShadow: isLocked || auditSavingStatus !== 'idle' ? 'none' : '0 2px 8px rgba(21, 128, 61, 0.25)',
                    opacity: isLocked || auditSavingStatus !== 'idle' ? 0.7 : 1,
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    if (!isLocked && auditSavingStatus === 'idle') e.currentTarget.style.background = '#166534';
                  }}
                  onMouseLeave={(e) => {
                    if (!isLocked && auditSavingStatus === 'idle') e.currentTarget.style.background = '#15803D';
                  }}
                >
                  {auditSavingStatus === 'saving' && (
                    <div
                      style={{
                        width: '14px',
                        height: '14px',
                        border: '2px solid rgba(255, 255, 255, 0.4)',
                        borderTopColor: '#ffffff',
                        borderRadius: '50%',
                        animation: 'spin 0.75s linear infinite'
                      }}
                    />
                  )}
                  {auditSavingStatus === 'saving' ? 'Saving...' : 'Save Audit'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
