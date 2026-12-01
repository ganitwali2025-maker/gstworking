import React, { useState, useMemo } from 'react';
import { exportToExcel } from '../../utils/sheetExport';
import { BusinessSettings } from '../../types/gst';

interface ExposureSheetProps {
  workingMonth: string;
  settings?: BusinessSettings;
  onBack: () => void;
  onOpenSettings?: () => void;
  showToast?: (msg: string) => void;
}

function formatInr(val: number): string {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

const STORAGE_KEY_EXPOSURE_DATES = 'gst_exposure_dates_v1';

export default function ExposureSheet({
  workingMonth,
  settings,
  onBack,
  onOpenSettings,
  showToast
}: ExposureSheetProps) {
  // Dates configured for the returns in working month
  const [returnDates, setReturnDates] = useState<
    Record<string, { dueDate?: string; filedDate?: string; taxAmount?: number }>
  >(() => {
    try {
      const raw = localStorage.getItem(`${STORAGE_KEY_EXPOSURE_DATES}_${workingMonth}`);
      return raw
        ? JSON.parse(raw)
        : {
            'GSTR-1': { dueDate: '', filedDate: '', taxAmount: 0 },
            'GSTR-3B': { dueDate: '', filedDate: '', taxAmount: 0 },
            'Excess ITC': { dueDate: '', filedDate: '', taxAmount: 0 }
          };
    } catch {
      return {};
    }
  });

  const saveReturnDate = (key: string, field: 'dueDate' | 'filedDate' | 'taxAmount', val: any) => {
    const current = returnDates[key] || {};
    const updated = {
      ...returnDates,
      [key]: {
        ...current,
        [field]: val
      }
    };
    setReturnDates(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY_EXPOSURE_DATES}_${workingMonth}`, JSON.stringify(updated));
    } catch {}
  };

  // Statutory Rates from Settings
  const rateLatePayment = parseFloat(String(settings?.interestRateLatePayment || '')) || 0;
  const rateExcessItc = parseFloat(String(settings?.interestRateExcessItc || '')) || 0;
  const lateFeeDayGstr1 = parseFloat(String(settings?.lateFeePerDayGstr1 || '')) || 0;
  const lateFeeDayGstr3b = parseFloat(String(settings?.lateFeePerDayGstr3b || '')) || 0;
  const capGstr1 = parseFloat(String(settings?.lateFeeCapGstr1 || '')) || Infinity;
  const capGstr3b = parseFloat(String(settings?.lateFeeCapGstr3b || '')) || Infinity;

  const hasAnyRates = rateLatePayment > 0 || rateExcessItc > 0 || lateFeeDayGstr1 > 0 || lateFeeDayGstr3b > 0;

  const returnsList = [
    { key: 'GSTR-1', name: 'GSTR-1 (Outward Supplies)', feePerDay: lateFeeDayGstr1, feeCap: capGstr1, rate: 0 },
    { key: 'GSTR-3B', name: 'GSTR-3B (Tax Payment)', feePerDay: lateFeeDayGstr3b, feeCap: capGstr3b, rate: rateLatePayment },
    { key: 'Excess ITC', name: 'Excess / Wrongly Availed ITC', feePerDay: 0, feeCap: 0, rate: rateExcessItc }
  ];

  const computedRows = useMemo(() => {
    return returnsList.map((r) => {
      const data = returnDates[r.key] || {};
      const dueDateStr = data.dueDate || '';
      const filedDateStr = data.filedDate || '';
      const taxAmount = data.taxAmount || 0;

      let daysLate = 0;
      if (dueDateStr && filedDateStr) {
        const dDue = new Date(dueDateStr);
        const dFiled = new Date(filedDateStr);
        if (!isNaN(dDue.getTime()) && !isNaN(dFiled.getTime())) {
          daysLate = Math.max(0, Math.ceil((dFiled.getTime() - dDue.getTime()) / (1000 * 60 * 60 * 24)));
        }
      }

      // Formula (sirf tab chale jab rate bhari ho)
      const interest = r.rate > 0 && daysLate > 0 ? (taxAmount * r.rate * daysLate) / (365 * 100) : 0;
      const rawFee = r.feePerDay > 0 && daysLate > 0 ? daysLate * r.feePerDay : 0;
      const lateFee = Math.min(r.feeCap, rawFee);
      const totalExposure = interest + lateFee;

      return {
        ...r,
        dueDateStr,
        filedDateStr,
        daysLate,
        taxAmount,
        interest,
        lateFee,
        totalExposure
      };
    });
  }, [returnsList, returnDates, rateLatePayment, rateExcessItc, lateFeeDayGstr1, lateFeeDayGstr3b, capGstr1, capGstr3b]);

  const totalExposureSum = computedRows.reduce((a, b) => a + b.totalExposure, 0);
  const exposureCount = computedRows.filter((r) => r.totalExposure > 0).length;

  const handleExport = () => {
    const dataToExport = computedRows.map((r, i) => ({
      '#': i + 1,
      'Return / Item': r.name,
      'Due Date': r.dueDateStr || '-',
      'Filed / Paid Date': r.filedDateStr || '-',
      'Days Late': r.daysLate,
      'Tax Amount': r.taxAmount,
      'Interest (₹)': r.interest,
      'Late Fee (₹)': r.lateFee,
      'Total Exposure (₹)': r.totalExposure
    }));
    exportToExcel(dataToExport, `Interest_Late_Fee_Exposure_${workingMonth}`);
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
              Interest & Late Fee Exposure (ब्याज एवं विलंब शुल्क अनुमान)
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Estimate of interest and late fee on late payment or wrongly availed ITC. Total Exposure: ₹{formatInr(totalExposureSum)}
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

      {/* Warning when rates are empty */}
      {!hasAnyRates && (
        <div
          style={{
            background: '#fef3c7',
            borderBottom: '1.5px solid #fde68a',
            color: '#92400e',
            padding: '12px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          <div>
            <strong>Settings me rate bhariye:</strong> कानून के अनुसार ब्याज दरें एवं लेट फीस सेटिंग्स में नहीं भरी गई हैं।
            कोई भी संख्या कोड में फिक्स नहीं है। कृपया Settings में जाकर दरें भरें।
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              style={{
                background: '#92400e',
                color: '#ffffff',
                border: 'none',
                padding: '4px 12px',
                fontSize: '12px',
                fontWeight: 600,
                borderRadius: '0',
                cursor: 'pointer'
              }}
            >
              Open Settings →
            </button>
          )}
        </div>
      )}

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
          Working Month: <strong>{workingMonth}</strong> | Late payment rate: {rateLatePayment}% | Wrong ITC rate: {rateExcessItc}% | GSTR-1 Late fee: ₹{lateFeeDayGstr1}/day | GSTR-3B Late fee: ₹{lateFeeDayGstr3b}/day
        </span>
        <span style={{ color: '#fed7aa', fontWeight: 700 }}>
          {exposureCount} Items with Exposure
        </span>
      </div>

      {/* Table */}
      <div style={{ padding: '16px 20px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1', whiteSpace: 'nowrap' }}>
              <th style={{ padding: '8px 10px' }}>#</th>
              <th style={{ padding: '8px 10px' }}>Return / Liability Item</th>
              <th style={{ padding: '8px 10px' }}>Due Date</th>
              <th style={{ padding: '8px 10px' }}>Filed / Paid Date</th>
              <th style={{ padding: '8px 10px', textAlign: 'center' }}>Days Late</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>Tax Amount (₹)</th>
              <th style={{ padding: '8px 10px', textAlign: 'right', color: '#b91c1c' }}>Interest (₹)</th>
              <th style={{ padding: '8px 10px', textAlign: 'right', color: '#b91c1c' }}>Late Fee (₹)</th>
              <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: '#dc2626' }}>Total Exposure (₹)</th>
            </tr>
          </thead>
          <tbody>
            {computedRows.map((r, idx) => (
              <tr
                key={r.key}
                style={{
                  borderBottom: '1px solid #e2e8f0',
                  background: r.totalExposure > 0 ? '#fef2f2' : idx % 2 === 0 ? '#ffffff' : '#f8fafc'
                }}
              >
                <td style={{ padding: '10px', color: '#64748b' }}>{idx + 1}</td>
                <td style={{ padding: '10px', fontWeight: 600 }}>{r.name}</td>
                <td style={{ padding: '10px' }}>
                  <input
                    type="date"
                    value={r.dueDateStr}
                    onChange={(e) => saveReturnDate(r.key, 'dueDate', e.target.value)}
                    style={{ fontSize: '12px', padding: '3px 6px', border: '1px solid #cbd5e1' }}
                  />
                </td>
                <td style={{ padding: '10px' }}>
                  <input
                    type="date"
                    value={r.filedDateStr}
                    onChange={(e) => saveReturnDate(r.key, 'filedDate', e.target.value)}
                    style={{ fontSize: '12px', padding: '3px 6px', border: '1px solid #cbd5e1' }}
                  />
                </td>
                <td style={{ padding: '10px', textAlign: 'center', fontWeight: 700, color: r.daysLate > 0 ? '#b91c1c' : '#15803d' }}>
                  {r.daysLate}d
                </td>
                <td style={{ padding: '10px', textAlign: 'right' }}>
                  <input
                    type="number"
                    step="0.01"
                    value={r.taxAmount}
                    onChange={(e) => saveReturnDate(r.key, 'taxAmount', parseFloat(e.target.value) || 0)}
                    style={{ width: '110px', padding: '3px 6px', fontSize: '12px', textAlign: 'right', border: '1px solid #cbd5e1' }}
                  />
                </td>
                <td style={{ padding: '10px', textAlign: 'right', fontWeight: 600, color: '#b91c1c' }}>
                  {formatInr(r.interest)}
                </td>
                <td style={{ padding: '10px', textAlign: 'right', fontWeight: 600, color: '#b91c1c' }}>
                  {formatInr(r.lateFee)}
                </td>
                <td style={{ padding: '10px', textAlign: 'right', fontWeight: 800, color: '#dc2626' }}>
                  {formatInr(r.totalExposure)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ background: '#f8fafc', fontWeight: 800, borderTop: '2px solid #cbd5e1' }}>
              <td colSpan={6} style={{ padding: '12px 10px', textAlign: 'right' }}>
                Total Estimated Statutory Exposure:
              </td>
              <td style={{ padding: '12px 10px', textAlign: 'right', color: '#b91c1c' }}>
                {formatInr(computedRows.reduce((a, b) => a + b.interest, 0))}
              </td>
              <td style={{ padding: '12px 10px', textAlign: 'right', color: '#b91c1c' }}>
                {formatInr(computedRows.reduce((a, b) => a + b.lateFee, 0))}
              </td>
              <td style={{ padding: '12px 10px', textAlign: 'right', color: '#dc2626', fontSize: '14px' }}>
                ₹{formatInr(totalExposureSum)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
