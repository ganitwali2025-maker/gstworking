import React, { useMemo } from 'react';
import { useLiveReconciliation } from '../../services/recoSyncService';
import { exportToExcel } from '../../utils/sheetExport';

interface NetLiabilitySheetProps {
  workingMonth: string;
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

export default function NetLiabilitySheet({ workingMonth, onBack, showToast }: NetLiabilitySheetProps) {
  const recoData = useLiveReconciliation(workingMonth);

  // 1. Output tax (from GSTR-1 data for working month)
  // Read from localStorage / defaultRegisters
  const outputTax = useMemo(() => {
    try {
      const raw = localStorage.getItem('gstr1_register_v1');
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const wmRows = list.filter((r) => {
            const m = (r.m || r.month || '').toLowerCase();
            return m.includes(workingMonth.toLowerCase().slice(0, 3));
          });
          return {
            igst: wmRows.reduce((a, b) => a + (b.igst || b.i || 0), 0),
            cgst: wmRows.reduce((a, b) => a + (b.cgst || b.c || 0), 0),
            sgst: wmRows.reduce((a, b) => a + (b.sgst || b.s || 0), 0),
            cess: wmRows.reduce((a, b) => a + (b.cess || 0), 0)
          };
        }
      }
    } catch {}
    return { igst: 0, cgst: 0, sgst: 0, cess: 0 };
  }, [workingMonth]);

  // 2. RCM payable (from RCM data for working month)
  const rcmTax = useMemo(() => {
    try {
      const raw = localStorage.getItem('rcm_register_v1');
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const wmRows = list.filter((r) => {
            const m = (r.m || r.month || '').toLowerCase();
            return m.includes(workingMonth.toLowerCase().slice(0, 3));
          });
          return {
            igst: wmRows.reduce((a, b) => a + (b.igst || b.i || 0), 0),
            cgst: wmRows.reduce((a, b) => a + (b.cgst || b.c || 0), 0),
            sgst: wmRows.reduce((a, b) => a + (b.sgst || b.s || 0), 0),
            cess: 0
          };
        }
      }
    } catch {}
    return { igst: 0, cgst: 0, sgst: 0, cess: 0 };
  }, [workingMonth]);

  // 3. ITC reversal (from D2 totals)
  const itcReversal = useMemo(() => {
    try {
      const rawRule42 = localStorage.getItem(`gst_reversal_rule42_43_v1_${workingMonth}`);
      const r42 = rawRule42 ? JSON.parse(rawRule42) : {};
      const amt = (r42.rule42Amount || 0) + (r42.rule43Amount || 0);
      return { igst: amt * 0.5, cgst: amt * 0.25, sgst: amt * 0.25, cess: 0 };
    } catch {}
    return { igst: 0, cgst: 0, sgst: 0, cess: 0 };
  }, [workingMonth]);

  // 4. Eligible ITC = Matched ITC of this month + Old ITC verified in this month - Debit Note ITC
  // STRICT RULE: Only Matched and Old ITC Verified invoices! Not Match, Not in 2B, and Not Claim MUST NOT be added!
  const eligibleItc = useMemo(() => {
    const matchedRows = recoData.matched || [];
    const mIgst = matchedRows.reduce((a, b) => a + b.igst, 0);
    const mCgst = matchedRows.reduce((a, b) => a + b.cgst, 0);
    const mSgst = matchedRows.reduce((a, b) => a + b.sgst, 0);

    // Debit note rows (negative notes reducing ITC)
    const debitRows = (recoData.allInvoices || []).filter((r) => r.status === 'Debit Note');
    const dIgst = debitRows.reduce((a, b) => a + Math.abs(b.igst), 0);
    const dCgst = debitRows.reduce((a, b) => a + Math.abs(b.cgst), 0);
    const dSgst = debitRows.reduce((a, b) => a + Math.abs(b.sgst), 0);

    // Net eligible ITC
    return {
      igst: Math.max(0, mIgst - dIgst),
      cgst: Math.max(0, mCgst - dCgst),
      sgst: Math.max(0, mSgst - dSgst),
      cess: 0
    };
  }, [recoData]);

  // 5. Net tax payable = 1 + 2 + 3 - 4 (head-wise)
  const netPayable = useMemo(() => {
    const calcHead = (out: number, rcm: number, rev: number, itc: number) => {
      // RCM must be paid in cash, output + rev can be offset against eligible ITC
      const gross = out + rcm + rev;
      const net = Math.max(rcm, gross - itc);
      return net;
    };

    return {
      igst: calcHead(outputTax.igst, rcmTax.igst, itcReversal.igst, eligibleItc.igst),
      cgst: calcHead(outputTax.cgst, rcmTax.cgst, itcReversal.cgst, eligibleItc.cgst),
      sgst: calcHead(outputTax.sgst, rcmTax.sgst, itcReversal.sgst, eligibleItc.sgst),
      cess: outputTax.cess + rcmTax.cess + itcReversal.cess
    };
  }, [outputTax, rcmTax, itcReversal, eligibleItc]);

  const rows = [
    { name: '1. Output Tax (as per GSTR-1)', ...outputTax, total: outputTax.igst + outputTax.cgst + outputTax.sgst + outputTax.cess },
    { name: '2. RCM Tax Payable (Inward RCM)', ...rcmTax, total: rcmTax.igst + rcmTax.cgst + rcmTax.sgst + rcmTax.cess },
    { name: '3. ITC Reversal (Rule 37/37A/42/43/Sec 17(5))', ...itcReversal, total: itcReversal.igst + itcReversal.cgst + itcReversal.sgst + itcReversal.cess },
    { name: '4. Less: Eligible ITC (Matched & Verified)', ...eligibleItc, total: eligibleItc.igst + eligibleItc.cgst + eligibleItc.sgst + eligibleItc.cess, isNegative: true },
    { name: '5. Net Tax Payable (1 + 2 + 3 - 4)', ...netPayable, total: netPayable.igst + netPayable.cgst + netPayable.sgst + netPayable.cess, isTotal: true }
  ];

  const totalNetPayableAmount = netPayable.igst + netPayable.cgst + netPayable.sgst + netPayable.cess;

  const handleExport = () => {
    const dataToExport = rows.map((r) => ({
      'Particulars': r.name,
      'IGST (₹)': r.igst,
      'CGST (₹)': r.cgst,
      'SGST (₹)': r.sgst,
      'Cess (₹)': r.cess,
      'Total (₹)': r.total
    }));
    exportToExcel(dataToExport, `Net_Tax_Liability_${workingMonth}`);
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
              Net Tax Liability Statement (GSTR-3B)
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Output tax plus RCM plus reversal minus eligible ITC, head-wise. Net Payable: ₹{formatInr(totalNetPayableAmount)}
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
          Working Month: <strong>{workingMonth}</strong> | Eligible ITC strictly includes Matched ({recoData.summary.matchedCount}) minus Debit Notes ({recoData.summary.debitNoteCount}).
        </span>
        <span style={{ color: '#fed7aa', fontWeight: 700 }}>
          Net Payable: ₹{formatInr(totalNetPayableAmount)}
        </span>
      </div>

      {/* Table */}
      <div style={{ padding: '16px 20px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1' }}>
              <th style={{ padding: '12px 14px' }}>Particulars</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>IGST (₹)</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>CGST (₹)</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>SGST (₹)</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>Cess (₹)</th>
              <th style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800 }}>Total (₹)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr
                key={idx}
                style={{
                  borderBottom: r.isTotal ? '2px solid #4A1A7A' : '1px solid #e2e8f0',
                  background: r.isTotal ? '#f5f3ff' : r.isNegative ? '#f0fdf4' : idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                  fontWeight: r.isTotal ? 800 : r.isNegative ? 600 : 'normal',
                  color: r.isTotal ? '#4A1A7A' : r.isNegative ? '#15803d' : '#0f172a'
                }}
              >
                <td style={{ padding: '12px 14px' }}>{r.name}</td>
                <td style={{ padding: '12px 14px', textAlign: 'right' }}>{formatInr(r.igst)}</td>
                <td style={{ padding: '12px 14px', textAlign: 'right' }}>{formatInr(r.cgst)}</td>
                <td style={{ padding: '12px 14px', textAlign: 'right' }}>{formatInr(r.sgst)}</td>
                <td style={{ padding: '12px 14px', textAlign: 'right' }}>{formatInr(r.cess)}</td>
                <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800 }}>{formatInr(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
