import React, { useState, useMemo, useEffect } from 'react';
import { useLiveReconciliation } from '../../services/recoSyncService';
import { exportToExcel } from '../../utils/sheetExport';

interface TimeLimitSheetProps {
  workingMonth: string;
  fy: string;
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

const GSTR9_STORAGE_KEY = 'gst_gstr9_filing_dates_v1';

export default function TimeLimitSheet({ workingMonth, fy, onBack, showToast }: TimeLimitSheetProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Safe' | 'Near' | 'Expired'>('ALL');
  const recoData = useLiveReconciliation(workingMonth);

  // User-configured GSTR-9 filing date per FY (saved in localStorage)
  const [gstr9Dates, setGstr9Dates] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(GSTR9_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const saveGstr9Date = (forFy: string, dateStr: string) => {
    const updated = { ...gstr9Dates, [forFy]: dateStr };
    setGstr9Dates(updated);
    try {
      localStorage.setItem(GSTR9_STORAGE_KEY, JSON.stringify(updated));
      if (showToast) showToast(`GSTR-9 filing date saved for ${forFy}`);
    } catch {}
  };

  // Unclaimed invoices: Not Match, Not in GSTR-2B
  const unclaimedInvoices = useMemo(() => {
    const list = [...(recoData.notMatch || []), ...(recoData.notIn2b || [])];
    return list;
  }, [recoData.notMatch, recoData.notIn2b]);

  const today = useMemo(() => new Date(), []);

  // Compute 16(4) time-limit per invoice
  const computedRows = useMemo(() => {
    return unclaimedInvoices.map((inv, idx) => {
      // Determine invoice FY: e.g. FY 2026-27 or derived from date
      let invFy = fy;
      if (inv.date && inv.date.includes('/')) {
        const parts = inv.date.split('/');
        const yr = parseInt(parts[2], 10);
        const mo = parseInt(parts[1], 10);
        if (yr && mo) {
          const startYr = mo >= 4 ? yr : yr - 1;
          invFy = `FY ${startYr}-${String(startYr + 1).slice(2)}`;
        }
      }

      // Base Section 16(4) statutory date: 30 November of subsequent FY
      // E.g. For FY 2025-26 -> 30 Nov 2026. For FY 2026-27 -> 30 Nov 2027.
      const startYearNum = parseInt(invFy.replace(/[^0-9]/g, '').slice(0, 4), 10) || 2026;
      const subsequentNovYear = startYearNum + 1;
      const statutoryNov30 = new Date(subsequentNovYear, 10, 30); // Nov is month 10 (0-indexed)

      // GSTR-9 filed date for that FY, if provided by user
      const userGstr9Str = gstr9Dates[invFy];
      let effectiveLastDate = statutoryNov30;
      let usedGstr9 = false;

      if (userGstr9Str) {
        const gstr9DateObj = new Date(userGstr9Str);
        if (!isNaN(gstr9DateObj.getTime()) && gstr9DateObj < statutoryNov30) {
          effectiveLastDate = gstr9DateObj;
          usedGstr9 = true;
        }
      }

      // Difference in days
      const diffMs = effectiveLastDate.getTime() - today.getTime();
      const daysLeft = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

      let status: 'Safe' | 'Near' | 'Expired' = 'Safe';
      if (daysLeft === 0 || effectiveLastDate < today) {
        status = 'Expired';
      } else if (daysLeft <= 30) {
        status = 'Near';
      }

      const totalItc = inv.igst + inv.cgst + inv.sgst;

      return {
        id: inv.id || String(idx),
        bookMonth: workingMonth,
        invFy,
        invNo: inv.invNo,
        gstin: inv.gstin,
        supplierName: inv.supplierName,
        lastDateStr: effectiveLastDate.toISOString().split('T')[0],
        daysLeft,
        status,
        usedGstr9,
        igst: inv.igst,
        cgst: inv.cgst,
        sgst: inv.sgst,
        totalItc
      };
    });
  }, [unclaimedInvoices, fy, workingMonth, gstr9Dates, today]);

  // FY-wise summary
  const fySummary = useMemo(() => {
    const map: Record<string, { lastDateStr: string; minDaysLeft: number; totalAtRisk: number; count: number }> = {};
    computedRows.forEach((r) => {
      if (!map[r.invFy]) {
        map[r.invFy] = {
          lastDateStr: r.lastDateStr,
          minDaysLeft: r.daysLeft,
          totalAtRisk: 0,
          count: 0
        };
      }
      map[r.invFy].totalAtRisk += r.totalItc;
      map[r.invFy].count += 1;
      if (r.daysLeft < map[r.invFy].minDaysLeft) {
        map[r.invFy].minDaysLeft = r.daysLeft;
      }
    });
    return Object.entries(map).map(([fyKey, val]) => ({
      fy: fyKey,
      ...val
    }));
  }, [computedRows]);

  const filteredRows = useMemo(() => {
    return computedRows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        return (
          r.invNo.toLowerCase().includes(q) ||
          r.gstin.toLowerCase().includes(q) ||
          r.supplierName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [computedRows, statusFilter, search]);

  const handleExport = () => {
    const dataToExport = filteredRows.map((r, i) => ({
      'S.No': i + 1,
      'Book Month': r.bookMonth,
      'Invoice FY': r.invFy,
      'Invoice No': r.invNo,
      'Supplier GSTIN': r.gstin,
      'Supplier Name': r.supplierName,
      'Last Date (Sec 16(4))': r.lastDateStr,
      'Days Left': r.daysLeft,
      'Status': r.status,
      'IGST': r.igst,
      'CGST': r.cgst,
      'SGST': r.sgst,
      'Total ITC at Risk': r.totalItc
    }));
    exportToExcel(dataToExport, `ITC_Time_Limit_Section16_4_${workingMonth}`);
    if (showToast) showToast('Excel downloaded successfully');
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
              ITC Time-limit Monitor [Section 16(4)]
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Last date to claim ITC under Section 16(4). Days left and ITC at risk.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <input
            type="text"
            placeholder="Search invoice, GSTIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              padding: '6px 12px',
              fontSize: '13px',
              borderRadius: '0',
              border: '1px solid #cbd5e1',
              color: '#0f172a',
              background: '#ffffff',
              minWidth: '220px'
            }}
          />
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
      </div>

      {/* FY-wise Summary Box */}
      <div style={{ background: '#f8fafc', padding: '12px 20px', borderBottom: '1.5px solid #e2e8f0' }}>
        <h4 style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#1e293b' }}>
          FY-wise Section 16(4) Deadlines & GSTR-9 Filing Date Entry:
        </h4>
        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
          {fySummary.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: '#64748b' }}>No pending unclaimed invoices for {workingMonth}.</div>
          ) : (
            fySummary.map((fs) => (
              <div
                key={fs.fy}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  padding: '8px 14px',
                  borderRadius: '0',
                  fontSize: '12.5px'
                }}
              >
                <div>
                  <strong>{fs.fy}</strong> | Last Date: <span style={{ color: '#4c1d95', fontWeight: 700 }}>{fs.lastDateStr}</span> ({fs.minDaysLeft} days left)
                </div>
                <div style={{ color: '#dc2626', fontWeight: 700, marginTop: '2px' }}>
                  ITC at risk: ₹{formatInr(fs.totalAtRisk)} ({fs.count} invoices)
                </div>
                <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <label style={{ fontSize: '11px', color: '#64748b' }}>GSTR-9 Date (if filed earlier):</label>
                  <input
                    type="date"
                    value={gstr9Dates[fs.fy] || ''}
                    onChange={(e) => saveGstr9Date(fs.fy, e.target.value)}
                    style={{ fontSize: '11px', padding: '2px 6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        style={{
          background: '#2B0A4F',
          padding: '8px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <div style={{ display: 'flex', gap: '8px' }}>
          {(['ALL', 'Safe', 'Near', 'Expired'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              style={{
                background: statusFilter === tab ? '#ffffff' : 'rgba(255, 255, 255, 0.15)',
                color: statusFilter === tab ? '#2B0A4F' : '#ffffff',
                border: 'none',
                padding: '4px 12px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: '0',
                cursor: 'pointer'
              }}
            >
              {tab === 'Near' ? 'Near (<=30 Days)' : tab}
            </button>
          ))}
        </div>
        <span style={{ color: '#e9d5ff', fontSize: '12.5px' }}>
          Showing {filteredRows.length} unclaimed invoices
        </span>
      </div>

      {/* Table */}
      <div style={{ overflowX: 'auto', maxHeight: '550px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1', whiteSpace: 'nowrap' }}>
              <th style={{ padding: '8px 10px' }}>#</th>
              <th style={{ padding: '8px 10px' }}>Book Month</th>
              <th style={{ padding: '8px 10px' }}>Invoice FY</th>
              <th style={{ padding: '8px 10px' }}>Invoice No.</th>
              <th style={{ padding: '8px 10px' }}>Supplier GSTIN</th>
              <th style={{ padding: '8px 10px' }}>Supplier Name</th>
              <th style={{ padding: '8px 10px' }}>Last Date [16(4)]</th>
              <th style={{ padding: '8px 10px', textAlign: 'center' }}>Days Left</th>
              <th style={{ padding: '8px 10px' }}>Status</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>IGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>CGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>SGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>ITC at Risk</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={13} style={{ textAlign: 'center', padding: '36px', color: '#64748b', fontSize: '14px' }}>
                  No invoices under this time-limit filter.
                </td>
              </tr>
            ) : (
              filteredRows.map((r, idx) => {
                const badgeColor =
                  r.status === 'Expired' ? '#b91c1c' : r.status === 'Near' ? '#d97706' : '#15803d';
                const badgeBg =
                  r.status === 'Expired' ? '#fee2e2' : r.status === 'Near' ? '#fef3c7' : '#dcfce7';

                return (
                  <tr
                    key={r.id || idx}
                    style={{
                      borderBottom: '1px solid #e2e8f0',
                      background: idx % 2 === 0 ? '#ffffff' : '#f8fafc'
                    }}
                  >
                    <td style={{ padding: '8px 10px', color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ padding: '8px 10px' }}>{r.bookMonth}</td>
                    <td style={{ padding: '8px 10px' }}>{r.invFy}</td>
                    <td style={{ padding: '8px 10px', fontWeight: 600 }}>{r.invNo}</td>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>{r.gstin}</td>
                    <td style={{ padding: '8px 10px' }}>{r.supplierName}</td>
                    <td style={{ padding: '8px 10px', fontWeight: 600 }}>{r.lastDateStr}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'center', fontWeight: 700 }}>
                      {r.daysLeft}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <span
                        style={{
                          background: badgeBg,
                          color: badgeColor,
                          padding: '2px 8px',
                          fontSize: '11px',
                          fontWeight: 700
                        }}
                      >
                        {r.status === 'Near' ? 'Near (<=30d)' : r.status}
                      </span>
                    </td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{formatInr(r.igst)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{formatInr(r.cgst)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{formatInr(r.sgst)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: '#dc2626' }}>
                      {formatInr(r.totalItc)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
