import React, { useState, useMemo } from 'react';
import { useLiveReconciliation } from '../../services/recoSyncService';
import { exportToExcel } from '../../utils/sheetExport';

interface AuditTrailSheetProps {
  workingMonth: string;
  onBack: () => void;
  showToast?: (msg: string) => void;
}

export default function AuditTrailSheet({
  workingMonth,
  onBack,
  showToast
}: AuditTrailSheetProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Verified' | 'Query' | 'Pending'>('ALL');
  const recoData = useLiveReconciliation(workingMonth);

  // Read stored audit notes from localStorage
  const auditEntries = useMemo(() => {
    let notesMap: Record<string, any> = {};
    try {
      const raw = localStorage.getItem('gst_reco_audit_v1');
      if (raw) notesMap = JSON.parse(raw);
    } catch {}

    const entries: Array<{
      id: string;
      date: string;
      month: string;
      invNo: string;
      supplier: string;
      status: string;
      note: string;
      by: string;
    }> = [];

    // Combine audit entries from recoData and stored map
    const seenKeys = new Set<string>();

    (recoData.allInvoices || []).forEach((inv) => {
      const cleanG = (inv.gstin || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanI = (inv.invNo || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const audit = notesMap[inv.id] || notesMap[`${cleanG}_${cleanI}`] || (inv.auditStatus ? { status: inv.auditStatus, note: inv.auditNote } : null);

      if (audit && (audit.status === 'Verified' || audit.status === 'Query' || audit.note)) {
        seenKeys.add(inv.id);
        entries.push({
          id: inv.id,
          date: inv.date || '-',
          month: workingMonth,
          invNo: inv.invNo,
          supplier: inv.supplierName || inv.gstin,
          status: audit.status || 'Verified',
          note: audit.note || '-',
          by: audit.author || 'Auditor'
        });
      }
    });

    // Check any leftover entries in notesMap not tied to active invoices
    Object.entries(notesMap).forEach(([k, v]: [string, any]) => {
      if (!seenKeys.has(k) && (v.status || v.note)) {
        entries.push({
          id: k,
          date: v.updatedAt ? v.updatedAt.split('T')[0] : '-',
          month: v.month || workingMonth,
          invNo: v.invNo || k,
          supplier: v.supplierName || v.gstin || '-',
          status: v.status || 'Verified',
          note: v.note || '-',
          by: v.author || 'Auditor'
        });
      }
    });

    return entries;
  }, [recoData, workingMonth]);

  const filteredEntries = useMemo(() => {
    return auditEntries.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        return (
          e.invNo.toLowerCase().includes(q) ||
          e.supplier.toLowerCase().includes(q) ||
          e.note.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [auditEntries, statusFilter, search]);

  const handleExport = () => {
    const dataToExport = filteredEntries.map((r, i) => ({
      '#': i + 1,
      'Date': r.date,
      'Month': r.month,
      'Invoice No': r.invNo,
      'Supplier': r.supplier,
      'Status': r.status,
      'Audit Note': r.note,
      'Auditor / By': r.by
    }));
    exportToExcel(dataToExport, `Audit_Trail_Working_Papers_${workingMonth}`);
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
              Audit Trail & Working Papers (ऑडिट नोट एवं रिकॉर्ड)
            </h2>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '12.5px', opacity: 0.9 }}>
            All audit notes, Verified and Query status in one place. Audit Notes: {auditEntries.length}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <input
            type="text"
            placeholder="Search invoice, note, supplier..."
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
          {(['ALL', 'Verified', 'Query'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              style={{
                background: statusFilter === tab ? '#ffffff' : 'rgba(255, 255, 255, 0.15)',
                color: statusFilter === tab ? '#2B0A4F' : '#ffffff',
                border: 'none',
                padding: '4px 14px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              {tab}
            </button>
          ))}
        </div>
        <span style={{ color: '#e9d5ff', fontSize: '12.5px' }}>
          Showing {filteredEntries.length} of {auditEntries.length} records
        </span>
      </div>

      {/* Table */}
      <div style={{ padding: '16px 20px', overflowX: 'auto', maxHeight: '550px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', color: '#334155', borderBottom: '1.5px solid #cbd5e1' }}>
              <th style={{ padding: '10px 12px' }}>#</th>
              <th style={{ padding: '10px 12px' }}>Date</th>
              <th style={{ padding: '10px 12px' }}>Month</th>
              <th style={{ padding: '10px 12px' }}>Invoice No.</th>
              <th style={{ padding: '10px 12px' }}>Supplier</th>
              <th style={{ padding: '10px 12px' }}>Status</th>
              <th style={{ padding: '10px 12px' }}>Audit Note / Remark</th>
              <th style={{ padding: '10px 12px' }}>By</th>
            </tr>
          </thead>
          <tbody>
            {filteredEntries.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: '#64748b', fontSize: '14px' }}>
                  No audit notes or working papers recorded yet. (Add audit notes from Reconciliation view or Detail sheets to see them here).
                </td>
              </tr>
            ) : (
              filteredEntries.map((r, idx) => (
                <tr
                  key={r.id || idx}
                  style={{
                    borderBottom: '1px solid #e2e8f0',
                    background: idx % 2 === 0 ? '#ffffff' : '#f8fafc'
                  }}
                >
                  <td style={{ padding: '10px 12px', color: '#64748b' }}>{idx + 1}</td>
                  <td style={{ padding: '10px 12px' }}>{r.date}</td>
                  <td style={{ padding: '10px 12px' }}>{r.month}</td>
                  <td style={{ padding: '10px 12px', fontWeight: 600 }}>{r.invNo}</td>
                  <td style={{ padding: '10px 12px' }}>{r.supplier}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <span
                      style={{
                        background: r.status === 'Verified' ? '#dcfce7' : '#fee2e2',
                        color: r.status === 'Verified' ? '#15803d' : '#b91c1c',
                        padding: '3px 8px',
                        fontSize: '11px',
                        fontWeight: 700
                      }}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td style={{ padding: '10px 12px', color: '#334155' }}>{r.note}</td>
                  <td style={{ padding: '10px 12px', color: '#64748b' }}>{r.by}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
