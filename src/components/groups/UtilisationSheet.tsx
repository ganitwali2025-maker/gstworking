import React, { useState, useMemo } from 'react';
import { useLiveReconciliation } from '../../services/recoSyncService';
import { exportToExcel } from '../../utils/sheetExport';
import { BusinessSettings } from '../../types/gst';

interface UtilisationSheetProps {
  workingMonth: string;
  settings?: BusinessSettings;
  onBack: () => void;
  showToast?: (msg: string) => void;
}

function formatInr(val: number): string {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

const STORAGE_KEY_OPENING_BALANCES = 'gst_opening_ledgers_v1';

export default function UtilisationSheet({
  workingMonth,
  settings,
  onBack,
  showToast
}: UtilisationSheetProps) {
  const recoData = useLiveReconciliation(workingMonth);

  // User-entered Opening Balances of Electronic Credit Ledger & Cash Ledger
  const [openingBalances, setOpeningBalances] = useState<{
    openingIgst: number;
    openingCgst: number;
    openingSgst: number;
    openingCash: number;
  }>(() => {
    try {
      const raw = localStorage.getItem(`${STORAGE_KEY_OPENING_BALANCES}_${workingMonth}`);
      return raw ? JSON.parse(raw) : { openingIgst: 0, openingCgst: 0, openingSgst: 0, openingCash: 0 };
    } catch {
      return { openingIgst: 0, openingCgst: 0, openingSgst: 0, openingCash: 0 };
    }
  });

  const saveOpening = (field: keyof typeof openingBalances, val: number) => {
    const updated = { ...openingBalances, [field]: val };
    setOpeningBalances(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY_OPENING_BALANCES}_${workingMonth}`, JSON.stringify(updated));
    } catch {}
  };

  // Matched ITC generated in this month
  const currentItc = useMemo(() => {
    const matched = recoData.matched || [];
    return {
      igst: matched.reduce((a, b) => a + b.igst, 0),
      cgst: matched.reduce((a, b) => a + b.cgst, 0),
      sgst: matched.reduce((a, b) => a + b.sgst, 0)
    };
  }, [recoData.matched]);

  // Total available ITC = Opening + Current
  const totalAvailableItc = useMemo(() => {
    return {
      igst: openingBalances.openingIgst + currentItc.igst,
      cgst: openingBalances.openingCgst + currentItc.cgst,
      sgst: openingBalances.openingSgst + currentItc.sgst
    };
  }, [openingBalances, currentItc]);

  // Simulated Gross Liability (derived from GSTR-1 & RCM)
  const liabilities = useMemo(() => {
    try {
      const rawG1 = localStorage.getItem('gstr1_register_v1');
      const rawRcm = localStorage.getItem('rcm_register_v1');
      let outIgst = 0, outCgst = 0, outSgst = 0;
      let rcmIgst = 0, rcmCgst = 0, rcmSgst = 0;

      if (rawG1) {
        const list = JSON.parse(rawG1);
        if (Array.isArray(list)) {
          const mRows = list.filter((r) => (r.m || r.month || '').toLowerCase().includes(workingMonth.toLowerCase().slice(0, 3)));
          outIgst = mRows.reduce((a, b) => a + (b.igst || b.i || 0), 0);
          outCgst = mRows.reduce((a, b) => a + (b.cgst || b.c || 0), 0);
          outSgst = mRows.reduce((a, b) => a + (b.sgst || b.s || 0), 0);
        }
      }
      if (rawRcm) {
        const list = JSON.parse(rawRcm);
        if (Array.isArray(list)) {
          const mRows = list.filter((r) => (r.m || r.month || '').toLowerCase().includes(workingMonth.toLowerCase().slice(0, 3)));
          rcmIgst = mRows.reduce((a, b) => a + (b.igst || b.i || 0), 0);
          rcmCgst = mRows.reduce((a, b) => a + (b.cgst || b.c || 0), 0);
          rcmSgst = mRows.reduce((a, b) => a + (b.sgst || b.s || 0), 0);
        }
      }
      return {
        igst: outIgst,
        cgst: outCgst,
        sgst: outSgst,
        rcmTotal: rcmIgst + rcmCgst + rcmSgst
      };
    } catch {}
    return { igst: 0, cgst: 0, sgst: 0, rcmTotal: 0 };
  }, [workingMonth]);

  // Section 49 Order of Utilisation:
  // 1. IGST ITC first pays IGST liability, then CGST liability, then SGST liability.
  // 2. CGST ITC pays remaining CGST liability, then remaining IGST liability.
  // 3. SGST ITC pays remaining SGST liability, then remaining IGST liability.
  // 4. CGST & SGST cross-utilisation is prohibited.
  // 5. RCM liability is paid 100% in CASH only.
  const utilisation = useMemo(() => {
    let remIgstCredit = totalAvailableItc.igst;
    let remCgstCredit = totalAvailableItc.cgst;
    let remSgstCredit = totalAvailableItc.sgst;

    let remIgstLiab = liabilities.igst;
    let remCgstLiab = liabilities.cgst;
    let remSgstLiab = liabilities.sgst;

    // (A) IGST Credit against IGST Liab
    const igstUsedForIgst = Math.min(remIgstCredit, remIgstLiab);
    remIgstCredit -= igstUsedForIgst;
    remIgstLiab -= igstUsedForIgst;

    // (B) IGST Credit against CGST Liab
    const igstUsedForCgst = Math.min(remIgstCredit, remCgstLiab);
    remIgstCredit -= igstUsedForCgst;
    remCgstLiab -= igstUsedForCgst;

    // (C) IGST Credit against SGST Liab
    const igstUsedForSgst = Math.min(remIgstCredit, remSgstLiab);
    remIgstCredit -= igstUsedForSgst;
    remSgstLiab -= igstUsedForSgst;

    // (D) CGST Credit against CGST Liab
    const cgstUsedForCgst = Math.min(remCgstCredit, remCgstLiab);
    remCgstCredit -= cgstUsedForCgst;
    remCgstLiab -= cgstUsedForCgst;

    // (E) CGST Credit against IGST Liab
    const cgstUsedForIgst = Math.min(remCgstCredit, remIgstLiab);
    remCgstCredit -= cgstUsedForIgst;
    remIgstLiab -= cgstUsedForIgst;

    // (F) SGST Credit against SGST Liab
    const sgstUsedForSgst = Math.min(remSgstCredit, remSgstLiab);
    remSgstCredit -= sgstUsedForSgst;
    remSgstLiab -= sgstUsedForSgst;

    // (G) SGST Credit against IGST Liab
    const sgstUsedForIgst = Math.min(remSgstCredit, remIgstLiab);
    remSgstCredit -= sgstUsedForIgst;
    remIgstLiab -= sgstUsedForIgst;

    // Check Rule 86B (if active, min 1% cash payment on taxable value if over threshold)
    const rule86bActive = Boolean(settings?.rule86bApplicable);
    const minCashPct = parseFloat(String(settings?.rule86bCashMinPct || '1')) || 1;

    let cashIgst = remIgstLiab;
    let cashCgst = remCgstLiab;
    let cashSgst = remSgstLiab;

    // If Rule 86B active, ensure at least minimum cash % is paid
    if (rule86bActive && liabilities.igst + liabilities.cgst + liabilities.sgst > 0) {
      const totalOut = liabilities.igst + liabilities.cgst + liabilities.sgst;
      const minCash = (totalOut * minCashPct) / 100;
      if (cashIgst + cashCgst + cashSgst < minCash) {
        cashIgst = Math.max(cashIgst, (minCash / 3));
        cashCgst = Math.max(cashCgst, (minCash / 3));
        cashSgst = Math.max(cashSgst, (minCash / 3));
      }
    }

    return {
      heads: [
        {
          head: 'IGST Liability',
          liability: liabilities.igst,
          itcIgst: igstUsedForIgst,
          itcCgst: cgstUsedForIgst,
          itcSgst: sgstUsedForIgst,
          cashPayable: cashIgst,
          closingCredit: remIgstCredit
        },
        {
          head: 'CGST Liability',
          liability: liabilities.cgst,
          itcIgst: igstUsedForCgst,
          itcCgst: cgstUsedForCgst,
          itcSgst: 0, // Cross-utilisation prohibited
          cashPayable: cashCgst,
          closingCredit: remCgstCredit
        },
        {
          head: 'SGST Liability',
          liability: liabilities.sgst,
          itcIgst: igstUsedForSgst,
          itcCgst: 0, // Cross-utilisation prohibited
          itcSgst: sgstUsedForSgst,
          cashPayable: cashSgst,
          closingCredit: remSgstCredit
        },
        {
          head: 'RCM Liability (Cash Only)',
          liability: liabilities.rcmTotal,
          itcIgst: 0,
          itcCgst: 0,
          itcSgst: 0,
          cashPayable: liabilities.rcmTotal, // SAKHT NIYAM: RCM tax can only be paid in cash!
          closingCredit: 0
        }
      ],
      totalCash: cashIgst + cashCgst + cashSgst + liabilities.rcmTotal,
      closingBalance: remIgstCredit + remCgstCredit + remSgstCredit
    };
  }, [totalAvailableItc, liabilities, settings]);

  const handleExport = () => {
    const dataToExport = utilisation.heads.map((h) => ({
      'Head': h.head,
      'Liability (₹)': h.liability,
      'Paid via IGST ITC': h.itcIgst,
      'Paid via CGST ITC': h.itcCgst,
      'Paid via SGST ITC': h.itcSgst,
      'Cash Payable (₹)': h.cashPayable
    }));
    exportToExcel(dataToExport, `Ledger_Utilisation_Section49_${workingMonth}`);
    if (showToast) showToast('Excel downloaded');
  };

  return (
    <div className="card" style={{ padding: '0', borderRadius: '0', border: '1.5px solid #e2e8f0' }}>
      {/* Header */}
      <div
        style={{
          background: '#4A1A7A',
          color: '#ffffff',
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={onBack}
              style={{
                background: 'rgba(255, 255, 255, 0.2)',
                color: '#ffffff',
                border: 'none',
                padding: '6px 12px',
                borderRadius: '0',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px'
              }}
            >
              ← Back to Group E
            </button>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
              Credit / Cash Ledger Utilisation [Section 49]
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Order of utilisation under Section 49. Total Cash Payable: ₹{formatInr(utilisation.totalCash)}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          style={{
            background: '#15803d',
            color: '#ffffff',
            border: 'none',
            padding: '6px 14px',
            borderRadius: '0',
            fontWeight: 600,
            fontSize: '13px',
            cursor: 'pointer'
          }}
        >
          Export Excel
        </button>
      </div>

      {/* Opening Balances Entry */}
      <div style={{ background: '#f8fafc', padding: '14px 20px', borderBottom: '1.5px solid #e2e8f0' }}>
        <h4 style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#1e293b' }}>
          Opening Electronic Credit Ledger & Cash Ledger Balances (₹):
        </h4>
        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: '11.5px', display: 'block', color: '#64748b', fontWeight: 600 }}>Opening IGST Credit</label>
            <input
              type="number"
              step="0.01"
              value={openingBalances.openingIgst || ''}
              onChange={(e) => saveOpening('openingIgst', parseFloat(e.target.value) || 0)}
              placeholder="0.00"
              style={{ padding: '4px 8px', fontSize: '12px', border: '1px solid #cbd5e1', width: '130px' }}
            />
          </div>
          <div>
            <label style={{ fontSize: '11.5px', display: 'block', color: '#64748b', fontWeight: 600 }}>Opening CGST Credit</label>
            <input
              type="number"
              step="0.01"
              value={openingBalances.openingCgst || ''}
              onChange={(e) => saveOpening('openingCgst', parseFloat(e.target.value) || 0)}
              placeholder="0.00"
              style={{ padding: '4px 8px', fontSize: '12px', border: '1px solid #cbd5e1', width: '130px' }}
            />
          </div>
          <div>
            <label style={{ fontSize: '11.5px', display: 'block', color: '#64748b', fontWeight: 600 }}>Opening SGST Credit</label>
            <input
              type="number"
              step="0.01"
              value={openingBalances.openingSgst || ''}
              onChange={(e) => saveOpening('openingSgst', parseFloat(e.target.value) || 0)}
              placeholder="0.00"
              style={{ padding: '4px 8px', fontSize: '12px', border: '1px solid #cbd5e1', width: '130px' }}
            />
          </div>
          <div>
            <label style={{ fontSize: '11.5px', display: 'block', color: '#64748b', fontWeight: 600 }}>Opening Cash Ledger</label>
            <input
              type="number"
              step="0.01"
              value={openingBalances.openingCash || ''}
              onChange={(e) => saveOpening('openingCash', parseFloat(e.target.value) || 0)}
              placeholder="0.00"
              style={{ padding: '4px 8px', fontSize: '12px', border: '1px solid #cbd5e1', width: '130px' }}
            />
          </div>
        </div>
      </div>

      {/* Info Strip */}
      <div
        style={{
          background: '#2B0A4F',
          color: '#e9d5ff',
          padding: '8px 20px',
          fontSize: '12.5px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <span>
          Section 49 Rules: IGST ITC applies first; CGST/SGST cannot cross-utilise; RCM tax is 100% Cash only.
        </span>
        <span style={{ color: '#fed7aa', fontWeight: 700 }}>
          Cash Payable: ₹{formatInr(utilisation.totalCash)}
        </span>
      </div>

      {/* Table */}
      <div style={{ padding: '16px 20px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1' }}>
              <th style={{ padding: '10px 12px' }}>Tax Head / Liability</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Liability (₹)</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Paid via IGST ITC (₹)</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Paid via CGST ITC (₹)</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Paid via SGST ITC (₹)</th>
              <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: '#dc2626' }}>Cash Payable (₹)</th>
            </tr>
          </thead>
          <tbody>
            {utilisation.heads.map((h, idx) => (
              <tr
                key={idx}
                style={{
                  borderBottom: '1px solid #e2e8f0',
                  background: idx % 2 === 0 ? '#ffffff' : '#f8fafc'
                }}
              >
                <td style={{ padding: '10px 12px', fontWeight: 600 }}>{h.head}</td>
                <td style={{ padding: '10px 12px', textAlign: 'right' }}>{formatInr(h.liability)}</td>
                <td style={{ padding: '10px 12px', textAlign: 'right', color: '#15803d' }}>{formatInr(h.itcIgst)}</td>
                <td style={{ padding: '10px 12px', textAlign: 'right', color: '#15803d' }}>{formatInr(h.itcCgst)}</td>
                <td style={{ padding: '10px 12px', textAlign: 'right', color: '#15803d' }}>{formatInr(h.itcSgst)}</td>
                <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: '#dc2626' }}>
                  {formatInr(h.cashPayable)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ background: '#f8fafc', fontWeight: 800, borderTop: '2px solid #cbd5e1' }}>
              <td style={{ padding: '12px' }}>Total Utilisation Summary:</td>
              <td style={{ padding: '12px', textAlign: 'right' }}>
                {formatInr(utilisation.heads.reduce((a, b) => a + b.liability, 0))}
              </td>
              <td style={{ padding: '12px', textAlign: 'right', color: '#15803d' }}>
                {formatInr(utilisation.heads.reduce((a, b) => a + b.itcIgst, 0))}
              </td>
              <td style={{ padding: '12px', textAlign: 'right', color: '#15803d' }}>
                {formatInr(utilisation.heads.reduce((a, b) => a + b.itcCgst, 0))}
              </td>
              <td style={{ padding: '12px', textAlign: 'right', color: '#15803d' }}>
                {formatInr(utilisation.heads.reduce((a, b) => a + b.itcSgst, 0))}
              </td>
              <td style={{ padding: '12px', textAlign: 'right', color: '#dc2626', fontSize: '14px' }}>
                ₹{formatInr(utilisation.totalCash)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
