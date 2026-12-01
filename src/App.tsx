import React, { useState, useEffect, useMemo, Component, ErrorInfo, ReactNode } from 'react';
import { useGstStore } from './hooks/useGstStore';
import { initAutoSyncRetryListener } from './services/registerService';
import { parseWorkingMonth } from './services/lockService';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import RegisterPeriodBar from './components/RegisterPeriodBar';
import ItcDashboardView from './components/ItcDashboardView';
import LiabilityDashboardView from './components/LiabilityDashboardView';
import WorkingStepsView from './components/WorkingStepsView';
import TaxRegisterView from './components/TaxRegisterView';
import SettingsView from './components/SettingsView';
import RcmRegisterView from './components/RcmRegisterView';
import ReconciliationView from './components/ReconciliationView';
import ItcRegisterView from './components/ItcRegisterView';
import Gstr2bRegisterView from './components/Gstr2bRegisterView';
import WorkingStepsDetailSheet from './components/WorkingStepsDetailSheet';
import OldItcDetailSheet from './components/OldItcDetailSheet';
import NotClaimItcDetailSheet from './components/NotClaimItcDetailSheet';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('App ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '40px 20px', textAlign: 'center', background: '#ffffff', border: '1.5px solid #e2e8f0', margin: '20px' }}>
          <h3 style={{ color: '#dc2626', fontSize: '18px', fontWeight: 800 }}>⚠️ Data Load me dikkat aayi</h3>
          <p style={{ color: '#64748b', fontSize: '14px', marginTop: '8px' }}>
            Kripya page ko refresh karein ya doosra section chunein.
          </p>
          <button
            onClick={() => {
              this.setState({ hasError: false });
              window.location.reload();
            }}
            style={{
              marginTop: '16px',
              padding: '8px 20px',
              background: '#2B0A4F',
              color: '#ffffff',
              border: 'none',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Page Refresh Karein
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const {
    view,
    setView,
    fy,
    setFy,
    month,
    setMonth,
    monthlyData,
    invoices,
    isLocked,
    selectedInvoiceId,
    setSelectedInvoiceId,
    steps,
    settings,
    toastMessage,
    showToast,
    isLoggedOut,
    setIsLoggedOut,
    addInvoice,
    updateInvoice,
    deleteInvoice,
    clearInvoices,
    toggleLock,
    toggleStepDone,
    saveSettings,
    refreshInvoices,
    undoInvoices,
    redoInvoices,
    batchImportInvoices
  } = useGstStore();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const toggleSidebarCollapse = () => setIsSidebarCollapsed((prev) => !prev);

  const workingMonth = useMemo(() => {
    return parseWorkingMonth(month, fy);
  }, [fy, month]);

  useEffect(() => {
    initAutoSyncRetryListener();
  }, []);

  return (
    <div className={`app ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar
        view={view}
        setView={setView}
        isCollapsed={isSidebarCollapsed}
      />

      <main className="main">
        <TopBar
          view={view}
          setView={setView}
          fy={fy}
          setFy={setFy}
          month={month}
          setMonth={setMonth}
          onLogout={() => setIsLoggedOut(true)}
          onToggleSidebar={toggleSidebarCollapse}
          isSidebarCollapsed={isSidebarCollapsed}
          showToast={showToast}
        />

        <div className={`scroll ${view === 'rec' ? 'scroll-rec' : ''} ${view === 'steps' ? 'scroll-steps' : ''}`}>
          <ErrorBoundary>
            {view !== 'steps' && <RegisterPeriodBar view={view} />}

          {view === 'itc' && (
            <ItcDashboardView
              month={month}
              setMonth={setMonth}
              monthlyData={monthlyData}
            />
          )}

          {view === 'liab' && (
            <LiabilityDashboardView
              month={month}
              monthlyData={monthlyData}
            />
          )}

          {view === 'steps' && (
            <WorkingStepsView
              steps={steps}
              toggleStepDone={toggleStepDone}
              setView={setView}
              showToast={showToast}
              fy={fy}
              month={month}
              settings={settings}
            />
          )}

          {view === 'g1' && (
            <TaxRegisterView
              invoices={invoices}
              isLocked={isLocked}
              onAddInvoice={addInvoice}
              onUpdateInvoice={updateInvoice}
              onDeleteInvoice={deleteInvoice}
              onClearInvoices={clearInvoices}
              onToggleLock={toggleLock}
              onRefresh={refreshInvoices}
              onUndo={undoInvoices}
              onRedo={redoInvoices}
              onBatchImport={batchImportInvoices}
              showToast={showToast}
              selectedInvoiceId={selectedInvoiceId}
              setSelectedInvoiceId={setSelectedInvoiceId}
              fy={fy}
              setFy={setFy}
              month={month}
              setMonth={setMonth}
            />
          )}

          {view === 'set' && (
            <SettingsView
              settings={settings}
              onSave={saveSettings}
            />
          )}

          {view === 'itc-reg' && <ItcRegisterView showToast={showToast} fy={fy} setFy={setFy} month={month} setMonth={setMonth} />}
          {view === 'rcm' && <RcmRegisterView showToast={showToast} fy={fy} setFy={setFy} month={month} setMonth={setMonth} />}
          {view === 'g2b' && <Gstr2bRegisterView showToast={showToast} fy={fy} setFy={setFy} month={month} setMonth={setMonth} />}
          {view === 'rec' && <ReconciliationView showToast={showToast} fy={fy} month={month} monthlyData={monthlyData} />}

          {view === 'reco-matched' && (
            <WorkingStepsDetailSheet
              category="matched"
              onBack={() => {
                try {
                  localStorage.setItem('gst_active_group', 'B');
                  window.location.hash = '#group-b';
                } catch {}
                setView('steps');
              }}
              showToast={showToast}
              workingMonth={workingMonth}
            />
          )}
          {view === 'reco-missing-books' && (
            <WorkingStepsDetailSheet
              category="not-in-book"
              onBack={() => {
                try {
                  localStorage.setItem('gst_active_group', 'C');
                  window.location.hash = '#group-c';
                } catch {}
                setView('steps');
              }}
              showToast={showToast}
              workingMonth={workingMonth}
            />
          )}
          {view === 'reco-missing-2b' && (
            <WorkingStepsDetailSheet
              category="not-in-2b"
              onBack={() => {
                try {
                  localStorage.setItem('gst_active_group', 'C');
                  window.location.hash = '#group-c';
                } catch {}
                setView('steps');
              }}
              showToast={showToast}
              workingMonth={workingMonth}
            />
          )}
          {view === 'reco-not-match' && (
            <WorkingStepsDetailSheet
              category="not-match"
              onBack={() => {
                try {
                  localStorage.setItem('gst_active_group', 'C');
                  window.location.hash = '#group-c';
                } catch {}
                setView('steps');
              }}
              showToast={showToast}
              workingMonth={workingMonth}
            />
          )}

          {view === 'old-itc' && (
            <OldItcDetailSheet
              onBack={() => {
                try {
                  localStorage.setItem('gst_active_group', 'B');
                  window.location.hash = '#group-b';
                } catch {}
                setView('steps');
              }}
              showToast={showToast}
              workingMonth={workingMonth}
            />
          )}

          {view === 'not-claim-itc' && (
            <NotClaimItcDetailSheet
              onBack={() => {
                try {
                  localStorage.setItem('gst_active_group', 'C');
                  window.location.hash = '#group-c';
                } catch {}
                setView('steps');
              }}
              showToast={showToast}
              workingMonth={workingMonth}
            />
          )}

          {!['g1', 'itc-reg', 'rcm', 'g2b', 'rec'].includes(view) && (
            <footer
              className="note app-footer"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px 20px',
                marginTop: 'auto',
                flexShrink: 0,
                width: '100%',
                background: 'transparent'
              }}
            >
              <span style={{ fontSize: '13px', color: '#4A0E4E', fontWeight: 600, letterSpacing: '0.015em' }}>
                GST Intelligence Suite&trade; | Designed &amp; Developed by <strong style={{ color: '#3B0764', fontWeight: 800 }}>Lokesh Rajak, Accountant</strong>
              </span>
            </footer>
          )}
          </ErrorBoundary>
        </div>
      </main>

      {/* Global Toast Alert */}
      {toastMessage && <div className="gt">{toastMessage}</div>}

      {/* Logout Dialog */}
      {isLoggedOut && (
        <div className="login">
          <div className="card">
            <h3>Aap logout ho gaye</h3>
            <p style={{ color: 'var(--mute)', margin: '10px 0 16px' }}>
              Dobara dashboard dekhne ke liye login karein.
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => setIsLoggedOut(false)}
            >
              Login again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
