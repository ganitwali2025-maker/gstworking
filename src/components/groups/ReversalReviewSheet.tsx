import React, { useState, useMemo } from 'react';
import { useLiveReconciliation } from '../../services/recoSyncService';
import { exportToExcel } from '../../utils/sheetExport';

interface ReversalReviewSheetProps {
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

const STORAGE_KEY_RULE37 = 'gst_reversal_rule37_v1';
const STORAGE_KEY_RULE37A = 'gst_reversal_rule37a_v1';
const STORAGE_KEY_SEC17_5 = 'gst_reversal_sec17_5_v1';
const STORAGE_KEY_RULE42_43 = 'gst_reversal_rule42_43_v1';

export default function ReversalReviewSheet({ workingMonth, onBack, showToast }: ReversalReviewSheetProps) {
  const [activeTab, setActiveTab] = useState<'rule37' | 'rule37a' | 'sec17_5' | 'rule42_43'>('rule37');
  const [search, setSearch] = useState('');
  const recoData = useLiveReconciliation(workingMonth);

  // Matched invoices (where ITC is eligible / claimed)
  const matchedInvoices = useMemo(() => {
    return recoData.matched || [];
  }, [recoData.matched]);

  // Tab (a) Rule 37 data (payment_date & paid_amount)
  const [rule37Data, setRule37Data] = useState<Record<string, { paymentDate?: string; paidAmount?: number }>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_RULE37);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Tab (b) Rule 37A supplier-level flags
  const [rule37aSuppliers, setRule37aSuppliers] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_RULE37A);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Tab (c) Section 17(5) Blocked credit invoice-level flags
  const [sec175Flags, setSec175Flags] = useState<Record<string, { isBlocked: boolean; reason: string }>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SEC17_5);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Tab (d) Rule 42 / 43 manual amounts
  const [rule4243Values, setRule4243Values] = useState<{ rule42Amount: number; rule43Amount: number; notes: string }>(() => {
    try {
      const raw = localStorage.getItem(`${STORAGE_KEY_RULE42_43}_${workingMonth}`);
      return raw ? JSON.parse(raw) : { rule42Amount: 0, rule43Amount: 0, notes: '' };
    } catch {
      return { rule42Amount: 0, rule43Amount: 0, notes: '' };
    }
  });

  const saveRule37 = (invId: string, paymentDate?: string, paidAmount?: number) => {
    const updated = {
      ...rule37Data,
      [invId]: {
        paymentDate: paymentDate !== undefined ? paymentDate : rule37Data[invId]?.paymentDate,
        paidAmount: paidAmount !== undefined ? paidAmount : rule37Data[invId]?.paidAmount
      }
    };
    setRule37Data(updated);
    try {
      localStorage.setItem(STORAGE_KEY_RULE37, JSON.stringify(updated));
    } catch {}
  };

  const toggleRule37aSupplier = (gstin: string) => {
    const updated = { ...rule37aSuppliers, [gstin]: !rule37aSuppliers[gstin] };
    setRule37aSuppliers(updated);
    try {
      localStorage.setItem(STORAGE_KEY_RULE37A, JSON.stringify(updated));
      if (showToast) showToast('Supplier GSTR-3B tax payment flag updated');
    } catch {}
  };

  const updateSec175 = (invId: string, isBlocked: boolean, reason: string) => {
    const updated = { ...sec175Flags, [invId]: { isBlocked, reason } };
    setSec175Flags(updated);
    try {
      localStorage.setItem(STORAGE_KEY_SEC17_5, JSON.stringify(updated));
      if (showToast) showToast('Section 17(5) Blocked status updated');
    } catch {}
  };

  const saveRule4243 = (r42: number, r43: number, notes: string) => {
    const val = { rule42Amount: r42, rule43Amount: r43, notes };
    setRule4243Values(val);
    try {
      localStorage.setItem(`${STORAGE_KEY_RULE42_43}_${workingMonth}`, JSON.stringify(val));
      if (showToast) showToast('Rule 42/43 Reversal amounts saved');
    } catch {}
  };

  const today = useMemo(() => new Date(), []);

  // Compute Rule 37 rows
  const rule37Rows = useMemo(() => {
    return matchedInvoices
      .map((inv) => {
        const u = rule37Data[inv.id] || {};
        let daysSince = 0;
        if (inv.date && inv.date.includes('/')) {
          const [d, m, y] = inv.date.split('/').map(Number);
          const invDate = new Date(y, m - 1, d);
          if (!isNaN(invDate.getTime())) {
            daysSince = Math.max(0, Math.floor((today.getTime() - invDate.getTime()) / (1000 * 60 * 60 * 24)));
          }
        }

        const totalItc = inv.igst + inv.cgst + inv.sgst;
        const invoiceVal = inv.total > 0 ? inv.total : inv.taxable + totalItc;
        const paid = typeof u.paidAmount === 'number' ? u.paidAmount : invoiceVal; // default paid unless user entered unpaid
        const unpaid = Math.max(0, invoiceVal - paid);

        // Reversal applies ONLY if 180 days passed AND unpaid > 0
        const isExceeded180 = daysSince > 180;
        const itcToReverse = isExceeded180 && invoiceVal > 0 ? totalItc * (unpaid / invoiceVal) : 0;

        return {
          id: inv.id,
          invNo: inv.invNo,
          gstin: inv.gstin,
          supplierName: inv.supplierName,
          date: inv.date,
          daysSince,
          invoiceVal,
          paid,
          unpaid,
          itcClaimed: totalItc,
          itcToReverse,
          paymentDate: u.paymentDate || '',
          isExceeded180
        };
      })
      .filter((r) => r.unpaid > 0 && r.isExceeded180);
  }, [matchedInvoices, rule37Data, today]);

  // Compute Rule 37A rows
  const rule37aRows = useMemo(() => {
    return matchedInvoices.filter((inv) => Boolean(rule37aSuppliers[inv.gstin]));
  }, [matchedInvoices, rule37aSuppliers]);

  // Compute Section 17(5) rows
  const sec175Rows = useMemo(() => {
    return matchedInvoices.filter((inv) => Boolean(sec175Flags[inv.id]?.isBlocked));
  }, [matchedInvoices, sec175Flags]);

  // Distinct suppliers for 37A tab
  const uniqueSuppliers = useMemo(() => {
    const map = new Map<string, { gstin: string; name: string; invCount: number; itcTotal: number }>();
    matchedInvoices.forEach((inv) => {
      const existing = map.get(inv.gstin) || { gstin: inv.gstin, name: inv.supplierName, invCount: 0, itcTotal: 0 };
      existing.invCount += 1;
      existing.itcTotal += inv.igst + inv.cgst + inv.sgst;
      map.set(inv.gstin, existing);
    });
    return Array.from(map.values());
  }, [matchedInvoices]);

  const totalFlaggedCount = rule37Rows.length + rule37aRows.length + sec175Rows.length + (rule4243Values.rule42Amount > 0 || rule4243Values.rule43Amount > 0 ? 1 : 0);

  const handleExport = () => {
    if (activeTab === 'rule37') {
      const data = rule37Rows.map((r, i) => ({
        '#': i + 1,
        'Invoice No': r.invNo,
        'GSTIN': r.gstin,
        'Supplier Name': r.supplierName,
        'Invoice Date': r.date,
        'Days Since': r.daysSince,
        'Invoice Value': r.invoiceVal,
        'Paid': r.paid,
        'Unpaid': r.unpaid,
        'ITC Claimed': r.itcClaimed,
        'ITC to Reverse': r.itcToReverse
      }));
      exportToExcel(data, `Rule37_Reversal_${workingMonth}`);
    } else if (activeTab === 'rule37a') {
      const data = rule37aRows.map((r, i) => ({
        '#': i + 1,
        'Invoice No': r.invNo,
        'GSTIN': r.gstin,
        'Supplier Name': r.supplierName,
        'ITC at Risk': r.igst + r.cgst + r.sgst
      }));
      exportToExcel(data, `Rule37A_Reversal_${workingMonth}`);
    } else if (activeTab === 'sec17_5') {
      const data = sec175Rows.map((r, i) => ({
        '#': i + 1,
        'Invoice No': r.invNo,
        'GSTIN': r.gstin,
        'Supplier Name': r.supplierName,
        'Reason': sec175Flags[r.id]?.reason || 'Blocked',
        'ITC to Reverse': r.igst + r.cgst + r.sgst
      }));
      exportToExcel(data, `Sec17_5_Blocked_${workingMonth}`);
    }
    if (showToast) showToast('Excel exported');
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
              ITC Reversal Review (ITC रिवर्सल की जाँच)
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Rule 37 (180 days unpaid), Rule 37A, blocked credit Section 17(5), Rule 42/43. Total Flagged: {totalFlaggedCount}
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

      {/* 4 Tabs */}
      <div
        style={{
          background: '#2B0A4F',
          padding: '8px 20px',
          display: 'flex',
          gap: '8px',
          borderBottom: '2px solid #3b0764'
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('rule37')}
          style={{
            background: activeTab === 'rule37' ? '#ffffff' : 'rgba(255, 255, 255, 0.15)',
            color: activeTab === 'rule37' ? '#2B0A4F' : '#ffffff',
            border: 'none',
            padding: '6px 14px',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          (a) Rule 37 (180 Days Unpaid: {rule37Rows.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('rule37a')}
          style={{
            background: activeTab === 'rule37a' ? '#ffffff' : 'rgba(255, 255, 255, 0.15)',
            color: activeTab === 'rule37a' ? '#2B0A4F' : '#ffffff',
            border: 'none',
            padding: '6px 14px',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          (b) Rule 37A (Supplier Tax Unpaid: {rule37aRows.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sec17_5')}
          style={{
            background: activeTab === 'sec17_5' ? '#ffffff' : 'rgba(255, 255, 255, 0.15)',
            color: activeTab === 'sec17_5' ? '#2B0A4F' : '#ffffff',
            border: 'none',
            padding: '6px 14px',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          (c) Blocked Credit Sec 17(5) ({sec175Rows.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('rule42_43')}
          style={{
            background: activeTab === 'rule42_43' ? '#ffffff' : 'rgba(255, 255, 255, 0.15)',
            color: activeTab === 'rule42_43' ? '#2B0A4F' : '#ffffff',
            border: 'none',
            padding: '6px 14px',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          (d) Rule 42 / 43 (Manual Entry)
        </button>
      </div>

      {/* Tab Contents */}
      <div style={{ padding: '16px 20px' }}>
        {activeTab === 'rule37' && (
          <div>
            <div style={{ marginBottom: '12px', fontSize: '13px', color: '#475569' }}>
              <strong>Rule 37:</strong> If payment to supplier is unpaid beyond 180 days from invoice date, ITC is reversed proportionally. Enter paid amount / payment date for invoices to track.
            </div>
            <div style={{ overflowX: 'auto', maxHeight: '500px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1' }}>
                    <th style={{ padding: '8px' }}>#</th>
                    <th style={{ padding: '8px' }}>Inv No.</th>
                    <th style={{ padding: '8px' }}>Supplier GSTIN</th>
                    <th style={{ padding: '8px' }}>Supplier Name</th>
                    <th style={{ padding: '8px' }}>Inv Date</th>
                    <th style={{ padding: '8px', textAlign: 'center' }}>Days Since</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Inv Value</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Paid Amount</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Unpaid</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>ITC Claimed</th>
                    <th style={{ padding: '8px', textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>ITC to Reverse</th>
                  </tr>
                </thead>
                <tbody>
                  {rule37Rows.length === 0 ? (
                    <tr>
                      <td colSpan={11} style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
                        No invoices flagged for Rule 37 reversal. (Only invoices older than 180 days with unpaid amount appear here).
                      </td>
                    </tr>
                  ) : (
                    rule37Rows.map((r, idx) => (
                      <tr key={r.id} style={{ borderBottom: '1px solid #e2e8f0', background: idx % 2 === 0 ? '#fff' : '#f8fafc' }}>
                        <td style={{ padding: '8px' }}>{idx + 1}</td>
                        <td style={{ padding: '8px', fontWeight: 600 }}>{r.invNo}</td>
                        <td style={{ padding: '8px', fontFamily: 'monospace' }}>{r.gstin}</td>
                        <td style={{ padding: '8px' }}>{r.supplierName}</td>
                        <td style={{ padding: '8px' }}>{r.date}</td>
                        <td style={{ padding: '8px', textAlign: 'center', fontWeight: 700, color: '#b91c1c' }}>{r.daysSince}d</td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>{formatInr(r.invoiceVal)}</td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>
                          <input
                            type="number"
                            value={r.paid}
                            onChange={(e) => saveRule37(r.id, undefined, parseFloat(e.target.value) || 0)}
                            style={{ width: '90px', padding: '2px 4px', fontSize: '11px', textAlign: 'right' }}
                          />
                        </td>
                        <td style={{ padding: '8px', textAlign: 'right', color: '#dc2626' }}>{formatInr(r.unpaid)}</td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>{formatInr(r.itcClaimed)}</td>
                        <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700, color: '#dc2626' }}>
                          {formatInr(r.itcToReverse)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'rule37a' && (
          <div>
            <div style={{ marginBottom: '12px', fontSize: '13px', color: '#475569' }}>
              <strong>Rule 37A:</strong> Mark suppliers who failed to pay tax via GSTR-3B. All claimed invoices from these suppliers will be flagged for reversal.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              {/* Suppliers List to Toggle */}
              <div>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '13px' }}>Suppliers in {workingMonth} ({uniqueSuppliers.length}):</h4>
                <div style={{ maxHeight: '400px', overflowY: 'auto', border: '1px solid #cbd5e1' }}>
                  {uniqueSuppliers.map((s) => (
                    <div
                      key={s.gstin}
                      style={{
                        padding: '8px 12px',
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        background: rule37aSuppliers[s.gstin] ? '#fee2e2' : '#ffffff'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{s.name}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{s.gstin} | {s.invCount} invoices</div>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(rule37aSuppliers[s.gstin])}
                          onChange={() => toggleRule37aSupplier(s.gstin)}
                        />
                        <span style={{ color: rule37aSuppliers[s.gstin] ? '#dc2626' : '#64748b', fontWeight: 600 }}>
                          GSTR-3B Tax Unpaid
                        </span>
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              {/* Invoices Flagged */}
              <div>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '13px', color: '#dc2626' }}>
                  Flagged Invoices under Rule 37A ({rule37aRows.length}):
                </h4>
                <div style={{ maxHeight: '400px', overflowY: 'auto', border: '1px solid #cbd5e1', padding: '8px' }}>
                  {rule37aRows.length === 0 ? (
                    <div style={{ color: '#64748b', fontSize: '12.5px', padding: '12px' }}>
                      No supplier marked as tax unpaid.
                    </div>
                  ) : (
                    rule37aRows.map((inv) => (
                      <div key={inv.id} style={{ padding: '6px', borderBottom: '1px solid #f1f5f9', fontSize: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ fontWeight: 600 }}>{inv.invNo}</span>
                          <span style={{ color: '#dc2626', fontWeight: 700 }}>₹{formatInr(inv.igst + inv.cgst + inv.sgst)}</span>
                        </div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{inv.supplierName} ({inv.gstin})</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'sec17_5' && (
          <div>
            <div style={{ marginBottom: '12px', fontSize: '13px', color: '#475569' }}>
              <strong>Section 17(5) Blocked Credit:</strong> Mark invoices whose ITC is blocked (e.g. motor vehicles, food & beverages, personal consumption).
            </div>
            <div style={{ maxHeight: '450px', overflowY: 'auto', border: '1px solid #cbd5e1' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', borderBottom: '1.5px solid #cbd5e1' }}>
                    <th style={{ padding: '8px' }}>#</th>
                    <th style={{ padding: '8px' }}>Inv No.</th>
                    <th style={{ padding: '8px' }}>Supplier</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>ITC Amount</th>
                    <th style={{ padding: '8px' }}>Blocked under 17(5)?</th>
                    <th style={{ padding: '8px' }}>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {matchedInvoices.slice(0, 30).map((inv, idx) => {
                    const isB = Boolean(sec175Flags[inv.id]?.isBlocked);
                    const rz = sec175Flags[inv.id]?.reason || '';
                    return (
                      <tr key={inv.id} style={{ borderBottom: '1px solid #e2e8f0', background: isB ? '#fee2e2' : idx % 2 === 0 ? '#fff' : '#f8fafc' }}>
                        <td style={{ padding: '8px' }}>{idx + 1}</td>
                        <td style={{ padding: '8px', fontWeight: 600 }}>{inv.invNo}</td>
                        <td style={{ padding: '8px' }}>{inv.supplierName}</td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>{formatInr(inv.igst + inv.cgst + inv.sgst)}</td>
                        <td style={{ padding: '8px' }}>
                          <input
                            type="checkbox"
                            checked={isB}
                            onChange={(e) => updateSec175(inv.id, e.target.checked, rz)}
                          />
                        </td>
                        <td style={{ padding: '8px' }}>
                          {isB ? (
                            <input
                              type="text"
                              value={rz}
                              placeholder="e.g. Food / Vehicle"
                              onChange={(e) => updateSec175(inv.id, true, e.target.value)}
                              style={{ padding: '2px 6px', fontSize: '11px', width: '180px' }}
                            />
                          ) : (
                            <span style={{ color: '#94a3b8' }}>-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'rule42_43' && (
          <div style={{ maxWidth: '600px' }}>
            <div style={{ marginBottom: '14px', fontSize: '13px', color: '#475569' }}>
              <strong>Rule 42 & 43 Reversals:</strong> User enters the reversal amount manually as calculated by CA/Accountant. App does not guess formulas.
            </div>
            <div style={{ background: '#f8fafc', padding: '16px', border: '1px solid #cbd5e1' }}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '4px' }}>
                  Rule 42 Reversal (Common Input Credit on Exempt Supplies) [₹]:
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={rule4243Values.rule42Amount || ''}
                  onChange={(e) => saveRule4243(parseFloat(e.target.value) || 0, rule4243Values.rule43Amount, rule4243Values.notes)}
                  placeholder="0.00"
                  style={{ width: '100%', padding: '6px 10px', fontSize: '13px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '4px' }}>
                  Rule 43 Reversal (Capital Goods Credit Reversal) [₹]:
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={rule4243Values.rule43Amount || ''}
                  onChange={(e) => saveRule4243(rule4243Values.rule42Amount, parseFloat(e.target.value) || 0, rule4243Values.notes)}
                  placeholder="0.00"
                  style={{ width: '100%', padding: '6px 10px', fontSize: '13px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '4px' }}>
                  Calculation Remarks / Notes:
                </label>
                <textarea
                  value={rule4243Values.notes || ''}
                  onChange={(e) => saveRule4243(rule4243Values.rule42Amount, rule4243Values.rule43Amount, e.target.value)}
                  placeholder="Optional CA notes or working reference..."
                  rows={3}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '13px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ fontWeight: 700, color: '#4A1A7A', fontSize: '14px' }}>
                Total Rule 42/43 Reversal: ₹{formatInr(rule4243Values.rule42Amount + rule4243Values.rule43Amount)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
