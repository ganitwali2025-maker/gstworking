import React, { useState, useEffect, useMemo } from 'react';
import {
  GST_LOCKS_STORAGE_KEY,
  GST_LOCK_CHANGED_EVENT,
  setWorkingMonthLock
} from '../../services/lockService';
import { exportToExcel } from '../../utils/sheetExport';

interface PeriodLockSheetProps {
  workingMonth: string;
  fy: string;
  onBack: () => void;
  showToast?: (msg: string) => void;
}

export default function PeriodLockSheet({
  workingMonth,
  fy,
  onBack,
  showToast
}: PeriodLockSheetProps) {
  const [locks, setLocks] = useState<Record<string, any>>(() => {
    try {
      const raw = localStorage.getItem(GST_LOCKS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const reloadLocks = () => {
    try {
      const raw = localStorage.getItem(GST_LOCKS_STORAGE_KEY);
      setLocks(raw ? JSON.parse(raw) : {});
    } catch {}
  };

  useEffect(() => {
    const handleEvt = () => reloadLocks();
    window.addEventListener(GST_LOCK_CHANGED_EVENT, handleEvt);
    return () => window.removeEventListener(GST_LOCK_CHANGED_EVENT, handleEvt);
  }, []);

  const months = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

  const rows = useMemo(() => {
    const yr = fy.replace(/[^0-9]/g, '').slice(0, 4) || '2026';
    const startYr = parseInt(yr, 10);
    const endYr = startYr + 1;

    return months.map((m) => {
      const isPostJan = ['Jan', 'Feb', 'Mar'].includes(m);
      const mYr = isPostJan ? endYr : startYr;
      const key = `${m}-${mYr}`;
      const data = locks[key] || {};
      const isLocked = Boolean(data.isLocked);

      return {
        key,
        monthName: `${m} ${mYr}`,
        isLocked,
        lockedOn: data.lockedAt ? new Date(data.lockedAt).toLocaleString('en-IN') : '-',
        lockedBy: data.lockedBy || '-'
      };
    });
  }, [locks, fy]);

  const lockedCount = rows.filter((r) => r.isLocked).length;

  const handleToggle = (mKey: string, currentlyLocked: boolean) => {
    const action = currentlyLocked ? 'Unlock' : 'Lock';
    if (window.confirm(`Kya aap ${mKey} ko ${action} karna chahte hain?`)) {
      setWorkingMonthLock(mKey, !currentlyLocked, 'User');
      reloadLocks();
      if (showToast) showToast(`${mKey} ${currentlyLocked ? 'Unlocked' : 'Locked'}`);
    }
  };

  const handleExport = () => {
    const dataToExport = rows.map((r, i) => ({
      '#': i + 1,
      'Month Period': r.monthName,
      'Status': r.isLocked ? 'Locked' : 'Unlocked',
      'Locked On': r.lockedOn,
      'Locked By': r.lockedBy
    }));
    exportToExcel(dataToExport, `Period_Locks_${fy}`);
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
              Period Lock & Books Closure (महीना बंद एवं रिकॉर्ड)
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Lock a month to freeze its reconciliation result and carry forward unverified items. Locked Months: {lockedCount} / 12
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
          Financial Year: <strong>{fy}</strong> | Current Selected Month: <strong>{workingMonth}</strong>
        </span>
        <span style={{ color: '#fed7aa', fontWeight: 700 }}>
          {lockedCount} Locked Months
        </span>
      </div>

      {/* Table */}
      <div style={{ padding: '16px 20px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1' }}>
              <th style={{ padding: '10px 14px' }}>#</th>
              <th style={{ padding: '10px 14px' }}>Month Period</th>
              <th style={{ padding: '10px 14px' }}>Status</th>
              <th style={{ padding: '10px 14px' }}>Locked On</th>
              <th style={{ padding: '10px 14px' }}>Locked By</th>
              <th style={{ padding: '10px 14px', textAlign: 'center' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr
                key={r.key}
                style={{
                  borderBottom: '1px solid #e2e8f0',
                  background: r.isLocked ? '#f5f3ff' : idx % 2 === 0 ? '#ffffff' : '#f8fafc'
                }}
              >
                <td style={{ padding: '10px 14px', color: '#64748b' }}>{idx + 1}</td>
                <td style={{ padding: '10px 14px', fontWeight: 700 }}>
                  {r.monthName} {r.key === workingMonth && <span style={{ color: '#6b21a8' }}>(Active)</span>}
                </td>
                <td style={{ padding: '10px 14px' }}>
                  <span
                    style={{
                      background: r.isLocked ? '#ede9fe' : '#f1f5f9',
                      color: r.isLocked ? '#5b21b6' : '#64748b',
                      padding: '3px 10px',
                      fontSize: '11px',
                      fontWeight: 700
                    }}
                  >
                    {r.isLocked ? '🔒 Locked' : '🔓 Unlocked'}
                  </span>
                </td>
                <td style={{ padding: '10px 14px' }}>{r.lockedOn}</td>
                <td style={{ padding: '10px 14px' }}>{r.lockedBy}</td>
                <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                  <button
                    type="button"
                    onClick={() => handleToggle(r.key, r.isLocked)}
                    style={{
                      background: r.isLocked ? '#dc2626' : '#15803d',
                      color: '#ffffff',
                      border: 'none',
                      padding: '4px 14px',
                      fontSize: '12px',
                      fontWeight: 600,
                      borderRadius: '0',
                      cursor: 'pointer'
                    }}
                  >
                    {r.isLocked ? 'Unlock Month' : 'Lock Month'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
