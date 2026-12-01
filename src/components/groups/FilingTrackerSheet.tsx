import React, { useState, useMemo } from 'react';
import { exportToExcel } from '../../utils/sheetExport';

interface FilingTrackerSheetProps {
  workingMonth: string;
  fy: string;
  onBack: () => void;
  showToast?: (msg: string) => void;
}

const STORAGE_KEY_FILING_TRACKER = 'gst_return_filing_tracker_v1';

export interface ReturnFilingEntry {
  id: string;
  returnType: 'GSTR-1' | 'GSTR-3B' | 'GSTR-9';
  period: string;
  dueDate: string;
  filedDate: string;
  arn: string;
  status: 'Pending' | 'Filed' | 'Filed Late';
  daysLate: number;
}

export default function FilingTrackerSheet({
  workingMonth,
  fy,
  onBack,
  showToast
}: FilingTrackerSheetProps) {
  const [entries, setEntries] = useState<ReturnFilingEntry[]>(() => {
    try {
      const raw = localStorage.getItem(`${STORAGE_KEY_FILING_TRACKER}_${fy}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    // Defaults for 12 months for GSTR-1 & GSTR-3B
    const months = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
    const defs: ReturnFilingEntry[] = [];
    months.forEach((m, idx) => {
      defs.push({
        id: `g1-${m}`,
        returnType: 'GSTR-1',
        period: `${m} 2026`,
        dueDate: `2026-${String(idx + 5 > 12 ? idx - 7 : idx + 5).padStart(2, '0')}-11`,
        filedDate: '',
        arn: '',
        status: 'Pending',
        daysLate: 0
      });
      defs.push({
        id: `g3b-${m}`,
        returnType: 'GSTR-3B',
        period: `${m} 2026`,
        dueDate: `2026-${String(idx + 5 > 12 ? idx - 7 : idx + 5).padStart(2, '0')}-20`,
        filedDate: '',
        arn: '',
        status: 'Pending',
        daysLate: 0
      });
    });
    return defs;
  });

  const saveEntries = (updated: ReturnFilingEntry[]) => {
    setEntries(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY_FILING_TRACKER}_${fy}`, JSON.stringify(updated));
    } catch {}
  };

  const updateEntry = (id: string, field: keyof ReturnFilingEntry, val: any) => {
    const updated = entries.map((e) => {
      if (e.id !== id) return e;
      const next = { ...e, [field]: val };
      if (next.dueDate && next.filedDate) {
        const dDue = new Date(next.dueDate);
        const dFiled = new Date(next.filedDate);
        if (!isNaN(dDue.getTime()) && !isNaN(dFiled.getTime())) {
          const diffDays = Math.ceil((dFiled.getTime() - dDue.getTime()) / (1000 * 60 * 60 * 24));
          next.daysLate = Math.max(0, diffDays);
          next.status = diffDays > 0 ? 'Filed Late' : 'Filed';
        }
      } else if (!next.filedDate) {
        next.status = 'Pending';
        next.daysLate = 0;
      }
      return next;
    });
    saveEntries(updated);
  };

  const pendingCount = useMemo(() => entries.filter((e) => e.status === 'Pending').length, [entries]);

  const handleExport = () => {
    const dataToExport = entries.map((r, i) => ({
      '#': i + 1,
      'Return': r.returnType,
      'Period': r.period,
      'Due Date': r.dueDate,
      'Filed Date': r.filedDate || '-',
      'ARN': r.arn || '-',
      'Status': r.status,
      'Days Late': r.daysLate
    }));
    exportToExcel(dataToExport, `Return_Filing_Tracker_${fy}`);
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
              ← Back to Group F
            </button>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
              Return Filing Tracker (रिटर्न फाइलिंग ट्रैकर)
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Track GSTR-1 and GSTR-3B due dates, filing status and ARN. Pending Returns: {pendingCount}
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
          Financial Year: <strong>{fy}</strong> | <em>Notice: Filing GST portal par hi hoti hai, app sirf compliance records rakhta hai.</em>
        </span>
        <span style={{ color: '#fed7aa', fontWeight: 700 }}>
          {pendingCount} Pending Returns
        </span>
      </div>

      {/* Table */}
      <div style={{ padding: '16px 20px', overflowX: 'auto', maxHeight: '550px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1', whiteSpace: 'nowrap' }}>
              <th style={{ padding: '10px 12px' }}>#</th>
              <th style={{ padding: '10px 12px' }}>Return</th>
              <th style={{ padding: '10px 12px' }}>Period</th>
              <th style={{ padding: '10px 12px' }}>Due Date [Editable]</th>
              <th style={{ padding: '10px 12px' }}>Filed Date</th>
              <th style={{ padding: '10px 12px' }}>ARN (Ack. Ref No.)</th>
              <th style={{ padding: '10px 12px', textAlign: 'center' }}>Days Late</th>
              <th style={{ padding: '10px 12px', textAlign: 'center' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((r, idx) => (
              <tr
                key={r.id}
                style={{
                  borderBottom: '1px solid #e2e8f0',
                  background: r.status === 'Pending' ? '#fff' : r.status === 'Filed Late' ? '#fef2f2' : '#f0fdf4'
                }}
              >
                <td style={{ padding: '8px 12px', color: '#64748b' }}>{idx + 1}</td>
                <td style={{ padding: '8px 12px', fontWeight: 700 }}>{r.returnType}</td>
                <td style={{ padding: '8px 12px' }}>{r.period}</td>
                <td style={{ padding: '8px 12px' }}>
                  <input
                    type="date"
                    value={r.dueDate}
                    onChange={(e) => updateEntry(r.id, 'dueDate', e.target.value)}
                    style={{ fontSize: '12px', padding: '2px 6px', border: '1px solid #cbd5e1' }}
                  />
                </td>
                <td style={{ padding: '8px 12px' }}>
                  <input
                    type="date"
                    value={r.filedDate}
                    onChange={(e) => updateEntry(r.id, 'filedDate', e.target.value)}
                    style={{ fontSize: '12px', padding: '2px 6px', border: '1px solid #cbd5e1' }}
                  />
                </td>
                <td style={{ padding: '8px 12px' }}>
                  <input
                    type="text"
                    value={r.arn}
                    placeholder="Enter ARN..."
                    onChange={(e) => updateEntry(r.id, 'arn', e.target.value)}
                    style={{ fontSize: '12px', padding: '2px 6px', border: '1px solid #cbd5e1', width: '130px' }}
                  />
                </td>
                <td style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 700, color: r.daysLate > 0 ? '#b91c1c' : '#15803d' }}>
                  {r.daysLate}d
                </td>
                <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                  <span
                    style={{
                      background:
                        r.status === 'Pending' ? '#fef3c7' : r.status === 'Filed Late' ? '#fee2e2' : '#dcfce7',
                      color:
                        r.status === 'Pending' ? '#b45309' : r.status === 'Filed Late' ? '#b91c1c' : '#15803d',
                      padding: '3px 10px',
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
