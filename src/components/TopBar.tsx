import React, { useState, useEffect } from 'react';
import { ViewType } from '../types/gst';
import HeadingTemplate from './HeadingTemplate';

interface TopBarProps {
  view: ViewType;
  setView: (view: ViewType) => void;
  fy?: string;
  setFy?: (fy: string) => void;
  month?: string;
  setMonth?: (month: string) => void;
  onLogout: () => void;
  onToggleSidebar?: () => void;
  isSidebarCollapsed?: boolean;
  showToast?: (msg: string) => void;
}

export default function TopBar({
  view,
  setView,
  fy,
  setFy,
  month,
  setMonth,
  onLogout,
  onToggleSidebar,
  isSidebarCollapsed
}: TopBarProps) {
  const [activeHash, setActiveHash] = useState(() => (typeof window !== 'undefined' ? window.location.hash.toLowerCase() : ''));
  const [activeGroupSaved, setActiveGroupSaved] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('gst_active_group') : null));

  useEffect(() => {
    const handleSync = () => {
      if (typeof window === 'undefined') return;
      setActiveHash(window.location.hash.toLowerCase());
      setActiveGroupSaved(localStorage.getItem('gst_active_group'));
    };
    window.addEventListener('hashchange', handleSync);
    window.addEventListener('popstate', handleSync);
    window.addEventListener('gst_active_group_changed', handleSync);
    return () => {
      window.removeEventListener('hashchange', handleSync);
      window.removeEventListener('popstate', handleSync);
      window.removeEventListener('gst_active_group_changed', handleSync);
    };
  }, []);

  const isRegisterSheet = [
    'g1',
    'itc-reg',
    'rcm',
    'g2b',
    'rec',
    'reco-matched',
    'reco-missing-books',
    'reco-missing-2b',
    'reco-not-match',
    'old-itc',
    'not-claim-itc'
  ].includes(view);

  const isStepsGroupOpen =
    view === 'steps' &&
    (activeHash.startsWith('#group-') ||
      activeHash.startsWith('#sheet-') ||
      Boolean(activeGroupSaved));

  const handleBackToGroupFromRegister = () => {
    let group = 'A';
    if (['g1', 'itc-reg', 'rcm', 'g2b'].includes(view)) {
      group = 'A';
    } else if (['rec', 'reco-matched', 'old-itc'].includes(view)) {
      group = 'B';
    } else if (['reco-missing-books', 'reco-missing-2b', 'reco-not-match', 'not-claim-itc'].includes(view)) {
      group = 'C';
    } else {
      group = localStorage.getItem('gst_active_group') || 'A';
    }
    try {
      localStorage.setItem('gst_active_group', group);
      window.location.hash = `#group-${group.toLowerCase()}`;
      setActiveHash(`#group-${group.toLowerCase()}`);
      setActiveGroupSaved(group);
      window.dispatchEvent(new CustomEvent('gst_active_group_changed', { detail: group }));
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } catch {}
    setView('steps');
  };

  const handleBackFromStepsGroup = () => {
    if (activeHash.startsWith('#sheet-')) {
      const sheet = activeHash.replace('#sheet-', '');
      let parentGroup = 'B';
      if (['time-limit', 'reversal', 'tie-out', 'exposure'].includes(sheet)) parentGroup = 'D';
      else if (['net-liability', 'utilisation'].includes(sheet)) parentGroup = 'E';
      else if (['filing-tracker', 'period-lock', 'audit-trail'].includes(sheet)) parentGroup = 'F';

      try {
        localStorage.setItem('gst_active_group', parentGroup);
        window.location.hash = `#group-${parentGroup.toLowerCase()}`;
        setActiveHash(`#group-${parentGroup.toLowerCase()}`);
        setActiveGroupSaved(parentGroup);
        window.dispatchEvent(new CustomEvent('gst_active_group_changed', { detail: parentGroup }));
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      } catch {}
    } else {
      try {
        localStorage.removeItem('gst_active_group');
        window.location.hash = '';
        setActiveHash('');
        setActiveGroupSaved(null);
        window.dispatchEvent(new CustomEvent('gst_active_group_changed', { detail: null }));
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      } catch {}
    }
  };
  return (
    <div className="top">
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {onToggleSidebar && (
          <button
            type="button"
            className="clean-hamburger-btn"
            onClick={onToggleSidebar}
            title={isSidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            aria-label="Toggle Sidebar"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
        )}
        <h2>GST ITC Liability Dashboard</h2>
      </div>
      <div className="right">
        {/* Back Button in Heading Template / TopBar */}
        {isRegisterSheet && (
          <button
            type="button"
            className="btn-back-steps"
            onClick={handleBackToGroupFromRegister}
            title="Back to Group Cards"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            <span>Back to Group</span>
          </button>
        )}

        {isStepsGroupOpen && (
          <button
            type="button"
            className="btn-back-steps"
            onClick={handleBackFromStepsGroup}
            title={activeHash.startsWith('#sheet-') ? 'Back to Group Cards' : 'Back to All Groups'}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            <span>{activeHash.startsWith('#sheet-') ? 'Back to Group' : 'Back to Groups'}</span>
          </button>
        )}

        {/* Common Heading Template: FY and Month dropdowns for the entire app */}
        <HeadingTemplate
          fy={fy}
          setFy={setFy}
          month={month}
          setMonth={setMonth}
        />

        <div className="topbar-divider" />

        <div className="topbar-user-profile">
          <div className="topbar-user-avatar">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </div>
          <span className="topbar-user-name">User</span>
        </div>

        <button
          type="button"
          className="topbar-logout-btn"
          onClick={onLogout}
          title="Logout"
          aria-label="Logout"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
