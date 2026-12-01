import React, { useState, useMemo } from 'react';
import { useLiveReconciliation } from '../../services/recoSyncService';
import { exportToExcel } from '../../utils/sheetExport';

interface VarianceSheetProps {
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

export default function VarianceSheet({ workingMonth, onBack, showToast }: VarianceSheetProps) {
  const [search, setSearch] = useState('');
  const recoData = useLiveReconciliation(workingMonth);

  // Directly read Reco Not Match items (No new matching logic!)
  const notMatchRows = useMemo(() => {
    return recoData.notMatch || [];
  }, [recoData.notMatch]);

  const filteredRows = useMemo(() => {
    if (!search.trim()) return notMatchRows;
    const q = search.toLowerCase().trim();
    return notMatchRows.filter(
      (r) =>
        r.invNo.toLowerCase().includes(q) ||
        r.gstin.toLowerCase().includes(q) ||
        r.supplierName.toLowerCase().includes(q) ||
        (r.reason || '').toLowerCase().includes(q)
    );
  }, [notMatchRows, search]);

  const handleExport = () => {
    const dataToExport = filteredRows.map((r, i) => ({
      'S.No': i + 1,
      'Book Month': workingMonth,
      '2B Month': r.month2b || '-',
      'Invoice No': r.invNo,
      'Supplier GSTIN': r.gstin,
      'Supplier Name': r.supplierName,
      'Reason': r.reason || 'Variance',
      'Books Taxable': r.taxable,
      'Books IGST': r.igst,
      'Books CGST': r.cgst,
      'Books SGST': r.sgst,
      'Books Total': r.total,
      '2B Taxable': r.gTaxable ?? 0,
      '2B IGST': r.gIgst ?? 0,
      '2B CGST': r.gCgst ?? 0,
      '2B SGST': r.gSgst ?? 0,
      '2B Total': r.gTotal ?? 0
    }));
    exportToExcel(dataToExport, `Value_Invoice_Variance_${workingMonth}`);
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
              ← Back to Group B
            </button>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
              Value / Invoice Variance (राशि या इनवॉइस नंबर में अंतर)
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            Found in both Books and GSTR-2B, but figure or invoice number differs. Reco Count: {notMatchRows.length}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <input
            type="text"
            placeholder="Search invoice, GSTIN, supplier..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              padding: '6px 12px',
              fontSize: '13px',
              borderRadius: '0',
              border: '1px solid #cbd5e1',
              color: '#0f172a',
              background: '#ffffff',
              minWidth: '240px'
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

      {/* Group Info Strip */}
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
          Showing {filteredRows.length} of {notMatchRows.length} variance invoices | Working Month: <strong>{workingMonth}</strong>
        </span>
        <span style={{ color: '#fca5a5' }}>
          Mismatch fields highlighted in red
        </span>
      </div>

      {/* Table */}
      <div style={{ overflowX: 'auto', maxHeight: '600px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
          <thead>
            {/* Top Multi-column Header */}
            <tr style={{ background: '#3b0764', color: '#ffffff', borderBottom: '1px solid #4c1d95' }}>
              <th colSpan={7} style={{ padding: '8px 10px', textAlign: 'center', borderRight: '1px solid #6b21a8' }}>
                Invoice & Mismatch Details
              </th>
              <th colSpan={5} style={{ padding: '8px 10px', textAlign: 'center', background: '#1e1b4b', borderRight: '1px solid #6b21a8' }}>
                Books (Purchase Register)
              </th>
              <th colSpan={5} style={{ padding: '8px 10px', textAlign: 'center', background: '#312e81' }}>
                Govt GSTR-2B
              </th>
            </tr>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1', whiteSpace: 'nowrap' }}>
              <th style={{ padding: '8px 10px' }}>#</th>
              <th style={{ padding: '8px 10px' }}>Book M.</th>
              <th style={{ padding: '8px 10px' }}>2B M.</th>
              <th style={{ padding: '8px 10px' }}>Invoice No.</th>
              <th style={{ padding: '8px 10px' }}>Supplier GSTIN</th>
              <th style={{ padding: '8px 10px' }}>Supplier Name</th>
              <th style={{ padding: '8px 10px', color: '#dc2626' }}>Reason / Variance</th>
              {/* Books */}
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>Taxable</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>IGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>CGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>SGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>Total</th>
              {/* 2B */}
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>Taxable</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>IGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>CGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>SGST</th>
              <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={17} style={{ textAlign: 'center', padding: '36px', color: '#64748b', fontSize: '14px' }}>
                  No variance invoices found for {workingMonth}.
                </td>
              </tr>
            ) : (
              filteredRows.map((r, idx) => {
                const diffTaxable = Math.abs(r.taxable - (r.gTaxable ?? 0)) > 1.0;
                const diffIgst = Math.abs(r.igst - (r.gIgst ?? 0)) > 1.0;
                const diffCgst = Math.abs(r.cgst - (r.gCgst ?? 0)) > 1.0;
                const diffSgst = Math.abs(r.sgst - (r.gSgst ?? 0)) > 1.0;

                return (
                  <tr
                    key={r.id || idx}
                    style={{
                      borderBottom: '1px solid #e2e8f0',
                      background: idx % 2 === 0 ? '#ffffff' : '#f8fafc'
                    }}
                  >
                    <td style={{ padding: '8px 10px', color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ padding: '8px 10px' }}>{workingMonth}</td>
                    <td style={{ padding: '8px 10px' }}>{r.month2b || '-'}</td>
                    <td style={{ padding: '8px 10px', fontWeight: 600 }}>{r.invNo}</td>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>{r.gstin}</td>
                    <td style={{ padding: '8px 10px' }}>{r.supplierName}</td>
                    <td style={{ padding: '8px 10px', color: '#dc2626', fontWeight: 600 }}>
                      {r.reason || 'Figure mismatch'}
                    </td>
                    {/* Books */}
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{formatInr(r.taxable)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{formatInr(r.igst)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{formatInr(r.cgst)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{formatInr(r.sgst)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>{formatInr(r.total)}</td>
                    {/* 2B */}
                    <td
                      style={{
                        padding: '8px 10px',
                        textAlign: 'right',
                        color: diffTaxable ? '#dc2626' : 'inherit',
                        fontWeight: diffTaxable ? 700 : 'normal'
                      }}
                    >
                      {formatInr(r.gTaxable ?? 0)}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        textAlign: 'right',
                        color: diffIgst ? '#dc2626' : 'inherit',
                        fontWeight: diffIgst ? 700 : 'normal'
                      }}
                    >
                      {formatInr(r.gIgst ?? 0)}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        textAlign: 'right',
                        color: diffCgst ? '#dc2626' : 'inherit',
                        fontWeight: diffCgst ? 700 : 'normal'
                      }}
                    >
                      {formatInr(r.gCgst ?? 0)}
                    </td>
                    <td
                      style={{
                        padding: '8px 10px',
                        textAlign: 'right',
                        color: diffSgst ? '#dc2626' : 'inherit',
                        fontWeight: diffSgst ? 700 : 'normal'
                      }}
                    >
                      {formatInr(r.gSgst ?? 0)}
                    </td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>
                      {formatInr(r.gTotal ?? 0)}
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
