import React, { useState, useMemo } from 'react';
import { useLiveReconciliation } from '../../services/recoSyncService';
import { exportToExcel } from '../../utils/sheetExport';

interface DebitNotesSheetProps {
  workingMonth: string;
  onBack: () => void;
  showToast?: (msg: string) => void;
}

function formatInr(val: number): string {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  return Math.abs(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function renderAmountCell(val: number, isTotal = false) {
  const isZero = Math.abs(val) < 0.005;
  const isNegative = val < -0.005;
  const formatted = Math.abs(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  let displayStr = isZero ? '0.00' : formatted;
  if (isNegative) displayStr = `-${formatted}`;

  let className = 'amt-cell';
  if (isZero) className += ' amt-cell-zero';
  if (isNegative) className += ' amt-cell-neg';

  return (
    <span className={className} style={isTotal ? { fontWeight: 800, fontSize: '14px' } : undefined}>
      {displayStr}
    </span>
  );
}

export default function DebitNotesSheet({ workingMonth, onBack, showToast }: DebitNotesSheetProps) {
  const [search, setSearch] = useState('');
  const recoData = useLiveReconciliation(workingMonth);

  // Directly read Reco Debit Note rows (Negative amounts reducing ITC)
  const debitNotes = useMemo(() => {
    return (recoData.allInvoices || []).filter((r) => r.status === 'Debit Note');
  }, [recoData.allInvoices]);

  const filteredRows = useMemo(() => {
    if (!search.trim()) return debitNotes;
    const q = search.toLowerCase().trim();
    return debitNotes.filter(
      (r) =>
        (r.invNo && r.invNo.toLowerCase().includes(q)) ||
        (r.gstin && r.gstin.toLowerCase().includes(q)) ||
        (r.supplierName && r.supplierName.toLowerCase().includes(q))
    );
  }, [debitNotes, search]);

  const totalTaxable = useMemo(() => filteredRows.reduce((acc, r) => acc + r.taxable, 0), [filteredRows]);
  const totalIgst = useMemo(() => filteredRows.reduce((acc, r) => acc + r.igst, 0), [filteredRows]);
  const totalCgst = useMemo(() => filteredRows.reduce((acc, r) => acc + r.cgst, 0), [filteredRows]);
  const totalSgst = useMemo(() => filteredRows.reduce((acc, r) => acc + r.sgst, 0), [filteredRows]);
  const totalAmount = useMemo(() => filteredRows.reduce((acc, r) => acc + r.total, 0), [filteredRows]);

  const handleExport = () => {
    try {
      const dataToExport = filteredRows.map((r, i) => ({
        'S.No': i + 1,
        'Book Month': workingMonth,
        'Date': r.date || '-',
        'Note / Invoice No': r.invNo,
        'Supplier GSTIN': r.gstin,
        'Supplier Name': r.supplierName,
        'Status': 'Debit Note',
        'Taxable (₹)': r.taxable,
        'IGST (₹)': r.igst,
        'CGST (₹)': r.cgst,
        'SGST (₹)': r.sgst,
        'Total (₹)': r.total
      }));
      exportToExcel(dataToExport, `Debit_Credit_Notes_${workingMonth}`);
      if (showToast) showToast('Excel downloaded successfully');
    } catch {
      if (showToast) showToast('Failed to export Excel.');
    }
  };

  return (
    <section className="detail-sheet-page" style={{ padding: '4px 0 24px 0' }}>
      {/* 5 Summary Metric Boxes */}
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
            ₹{formatInr(totalTaxable)}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>IGST</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#241a3d', marginTop: '4px' }}>
            ₹{formatInr(totalIgst)}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>CGST</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#241a3d', marginTop: '4px' }}>
            ₹{formatInr(totalCgst)}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>SGST</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#241a3d', marginTop: '4px' }}>
            ₹{formatInr(totalSgst)}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', padding: '10px 14px', borderRadius: 0 }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>Total Tax Amount</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#350b5e', marginTop: '4px' }}>
            ₹{formatInr(totalIgst + totalCgst + totalSgst)}
          </div>
        </div>
      </div>

      {/* 3. Main Category Table Card Container with Controls & Table */}
      <div className="card gstr1-card" style={{ width: '100%', background: '#ffffff', border: '1px solid var(--line)', padding: '20px', borderRadius: 0, boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)', boxSizing: 'border-box' }}>
        {/* Controls: Search Input & Excel Export */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '240px' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Note No, GSTIN, Supplier Name..."
              style={{
                width: '100%',
                maxWidth: '380px',
                border: '1px solid #cbd5e1',
                padding: '6px 12px',
                fontSize: '12.5px',
                outline: 'none',
                borderRadius: 0
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                style={{
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: '#64748b',
                  fontSize: '13px'
                }}
              >
                ✕ Clear
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>
              Showing {filteredRows.length} of {debitNotes.length} records
            </span>
            <button
              type="button"
              onClick={handleExport}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#15803d',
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

        {/* 4. Standard Clean Table matching Reco / Matched Sheet Theme */}
        <div className="detail-sheet-table-wrapper" style={{ overflowX: 'auto', border: '1px solid #e2e8f0', background: '#ffffff', width: '100%' }}>
          <table className="detail-sheet-table">
            <thead>
              <tr>
                <th style={{ width: '45px', minWidth: '45px', textAlign: 'center' }}>#</th>
                <th style={{ width: '120px', minWidth: '120px', textAlign: 'center' }}>STATUS</th>
                <th style={{ width: '100px', minWidth: '100px', textAlign: 'center' }}>MONTH</th>
                <th style={{ width: '110px', minWidth: '110px', textAlign: 'left' }}>DATE</th>
                <th style={{ width: '165px', minWidth: '165px', textAlign: 'left' }}>NOTE / INV NO.</th>
                <th style={{ width: '160px', minWidth: '160px', textAlign: 'left' }}>SUPPLIER GSTIN</th>
                <th style={{ width: '250px', minWidth: '250px', textAlign: 'left' }}>SUPPLIER NAME</th>
                <th style={{ width: '135px', minWidth: '135px', textAlign: 'right' }}>TAXABLE (₹)</th>
                <th style={{ width: '115px', minWidth: '115px', textAlign: 'right' }}>IGST (₹)</th>
                <th style={{ width: '115px', minWidth: '115px', textAlign: 'right' }}>CGST (₹)</th>
                <th style={{ width: '115px', minWidth: '115px', textAlign: 'right' }}>SGST (₹)</th>
                <th style={{ width: '135px', minWidth: '135px', textAlign: 'right' }}>TOTAL (₹)</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={12} style={{ padding: '42px 16px', textAlign: 'center', color: '#6B6690', fontSize: '14px', fontWeight: 600 }}>
                    No Debit / Credit Notes found for {workingMonth}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => (
                  <tr key={row.id || idx}>
                    <td style={{ width: '45px', minWidth: '45px', textAlign: 'center', fontWeight: 700, color: '#1E1747' }}>
                      {idx + 1}
                    </td>
                    <td style={{ width: '120px', minWidth: '120px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '4px 9px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          background: '#fef3c7',
                          color: '#b45309',
                          border: '1.5px solid #fcd34d',
                          borderRadius: 0,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        Debit Note
                      </span>
                    </td>
                    <td style={{ width: '100px', minWidth: '100px', textAlign: 'center', color: '#1E1747', fontWeight: 600 }}>
                      {workingMonth}
                    </td>
                    <td style={{ width: '110px', minWidth: '110px', color: '#1E1747', whiteSpace: 'nowrap', fontWeight: 500 }}>
                      {row.date || '-'}
                    </td>
                    <td style={{ width: '165px', minWidth: '165px', textAlign: 'left', fontWeight: 700, color: '#b45309', fontSize: '14px' }}>
                      {row.invNo}
                    </td>
                    <td style={{ width: '160px', minWidth: '160px', fontFamily: 'monospace, monospace', fontSize: '12.5px', color: '#1E1747', fontWeight: 600 }}>
                      {row.gstin}
                    </td>
                    <td style={{ width: '250px', minWidth: '250px', textAlign: 'left', fontWeight: 600, color: '#1E1747', wordBreak: 'break-word', whiteSpace: 'normal' }}>
                      {row.supplierName}
                    </td>
                    <td className="amt-cell" style={{ width: '135px', minWidth: '135px' }}>
                      {renderAmountCell(row.taxable)}
                    </td>
                    <td className="amt-cell" style={{ width: '115px', minWidth: '115px' }}>
                      {renderAmountCell(row.igst)}
                    </td>
                    <td className="amt-cell" style={{ width: '115px', minWidth: '115px' }}>
                      {renderAmountCell(row.cgst)}
                    </td>
                    <td className="amt-cell" style={{ width: '115px', minWidth: '115px' }}>
                      {renderAmountCell(row.sgst)}
                    </td>
                    <td className="amt-cell" style={{ width: '135px', minWidth: '135px', fontWeight: 700 }}>
                      {renderAmountCell(row.total, true)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
