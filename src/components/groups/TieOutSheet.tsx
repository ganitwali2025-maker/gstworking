import React, { useState, useMemo } from 'react';
import { useLiveReconciliation } from '../../services/recoSyncService';
import { exportToExcel } from '../../utils/sheetExport';

interface TieOutSheetProps {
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

const STORAGE_KEY_TIE_OUT = 'gst_books_tie_out_v1';

export default function TieOutSheet({ workingMonth, onBack, showToast }: TieOutSheetProps) {
  const recoData = useLiveReconciliation(workingMonth);

  // User-entered Books ledger balances
  const [booksBalances, setBooksBalances] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(`${STORAGE_KEY_TIE_OUT}_${workingMonth}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const saveBalance = (accountKey: string, amount: number) => {
    const updated = { ...booksBalances, [accountKey]: amount };
    setBooksBalances(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY_TIE_OUT}_${workingMonth}`, JSON.stringify(updated));
    } catch {}
  };

  // Return figures derived from live records
  // Purchase A/c return total = GSTR-2B total
  // Input GST = Matched ITC claimed
  // Output GST = Books GSTR-1
  const returnFigures = useMemo(() => {
    const itcClaimedIgst = (recoData.matched || []).reduce((a, b) => a + b.igst, 0);
    const itcClaimedCgst = (recoData.matched || []).reduce((a, b) => a + b.cgst, 0);
    const itcClaimedSgst = (recoData.matched || []).reduce((a, b) => a + b.sgst, 0);
    const gstr2bTotal = (recoData.allInvoices || [])
      .filter((r) => r.status === 'Matched' || r.status === 'Not in Purchase Register')
      .reduce((a, b) => a + (b.gTotal ?? b.total), 0);

    return {
      salesReturn: 0, // from GSTR-1
      purchase2b: gstr2bTotal,
      inputIgst: itcClaimedIgst,
      inputCgst: itcClaimedCgst,
      inputSgst: itcClaimedSgst,
      outputIgst: 0,
      outputCgst: 0,
      outputSgst: 0
    };
  }, [recoData]);

  const accounts = useMemo(() => {
    return [
      {
        key: 'sales',
        name: 'Sales A/c vs GSTR-1',
        returnAmount: returnFigures.salesReturn,
        booksAmount: booksBalances['sales'] ?? 0
      },
      {
        key: 'purchase',
        name: 'Purchase A/c vs GSTR-2B',
        returnAmount: returnFigures.purchase2b,
        booksAmount: booksBalances['purchase'] ?? returnFigures.purchase2b
      },
      {
        key: 'input_igst',
        name: 'Input GST A/c (IGST) vs ITC Claimed',
        returnAmount: returnFigures.inputIgst,
        booksAmount: booksBalances['input_igst'] ?? returnFigures.inputIgst
      },
      {
        key: 'input_cgst',
        name: 'Input GST A/c (CGST) vs ITC Claimed',
        returnAmount: returnFigures.inputCgst,
        booksAmount: booksBalances['input_cgst'] ?? returnFigures.inputCgst
      },
      {
        key: 'input_sgst',
        name: 'Input GST A/c (SGST) vs ITC Claimed',
        returnAmount: returnFigures.inputSgst,
        booksAmount: booksBalances['input_sgst'] ?? returnFigures.inputSgst
      },
      {
        key: 'output_igst',
        name: 'Output GST A/c (IGST) vs GSTR-3B',
        returnAmount: returnFigures.outputIgst,
        booksAmount: booksBalances['output_igst'] ?? 0
      },
      {
        key: 'output_cgst',
        name: 'Output GST A/c (CGST) vs GSTR-3B',
        returnAmount: returnFigures.outputCgst,
        booksAmount: booksBalances['output_cgst'] ?? 0
      },
      {
        key: 'output_sgst',
        name: 'Output GST A/c (SGST) vs GSTR-3B',
        returnAmount: returnFigures.outputSgst,
        booksAmount: booksBalances['output_sgst'] ?? 0
      }
    ];
  }, [returnFigures, booksBalances]);

  const rowsWithDiff = useMemo(() => {
    return accounts.map((acc) => {
      const diff = Math.abs(acc.booksAmount - acc.returnAmount);
      const isMismatch = diff > 1.0;
      return {
        ...acc,
        diff,
        isMismatch,
        status: isMismatch ? 'Check' : 'Match'
      };
    });
  }, [accounts]);

  const mismatchCount = rowsWithDiff.filter((r) => r.isMismatch).length;

  const handleExport = () => {
    const dataToExport = rowsWithDiff.map((r, i) => ({
      '#': i + 1,
      'Account': r.name,
      'As per Books': r.booksAmount,
      'As per Return': r.returnAmount,
      'Difference': r.diff,
      'Status': r.status
    }));
    exportToExcel(dataToExport, `Books_Returns_Tie_Out_${workingMonth}`);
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
              ← Back to Group D
            </button>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
              Books-Returns Tie-out (खातों का रिटर्न से मिलान)
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Match books ledger accounts with GST returns. Difference should be zero. Discrepancies: {mismatchCount}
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
          Working Month: <strong>{workingMonth}</strong> | You can directly enter or edit Books Ledger figures below.
        </span>
        <span style={{ color: mismatchCount > 0 ? '#fca5a5' : '#86efac', fontWeight: 600 }}>
          {mismatchCount === 0 ? '✓ All Accounts Matched' : `⚠ ${mismatchCount} Account(s) Differ > ₹1`}
        </span>
      </div>

      {/* Table */}
      <div style={{ padding: '16px 20px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1' }}>
              <th style={{ padding: '10px 12px' }}>#</th>
              <th style={{ padding: '10px 12px' }}>Account Name</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>As per Books (₹) [Editable]</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>As per Return (₹)</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Difference (₹)</th>
              <th style={{ padding: '10px 12px', textAlign: 'center' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {rowsWithDiff.map((r, idx) => (
              <tr
                key={r.key}
                style={{
                  borderBottom: '1px solid #e2e8f0',
                  background: r.isMismatch ? '#fef2f2' : idx % 2 === 0 ? '#ffffff' : '#f8fafc'
                }}
              >
                <td style={{ padding: '10px 12px', color: '#64748b' }}>{idx + 1}</td>
                <td style={{ padding: '10px 12px', fontWeight: 600 }}>{r.name}</td>
                <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                  <input
                    type="number"
                    step="0.01"
                    value={r.booksAmount}
                    onChange={(e) => saveBalance(r.key, parseFloat(e.target.value) || 0)}
                    style={{
                      width: '140px',
                      padding: '4px 8px',
                      fontSize: '12.5px',
                      textAlign: 'right',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff'
                    }}
                  />
                </td>
                <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600 }}>
                  {formatInr(r.returnAmount)}
                </td>
                <td
                  style={{
                    padding: '10px 12px',
                    textAlign: 'right',
                    fontWeight: 700,
                    color: r.isMismatch ? '#dc2626' : '#15803d'
                  }}
                >
                  {formatInr(r.diff)}
                </td>
                <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                  <span
                    style={{
                      background: r.isMismatch ? '#fee2e2' : '#dcfce7',
                      color: r.isMismatch ? '#b91c1c' : '#15803d',
                      padding: '2px 10px',
                      fontSize: '11px',
                      fontWeight: 700
                    }}
                  >
                    {r.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
