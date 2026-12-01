import { useState, useEffect } from 'react';
import { BusinessSettings } from '../types/gst';

interface SettingsViewProps {
  settings: BusinessSettings;
  onSave: (newSettings: BusinessSettings) => void;
}

export default function SettingsView({ settings, onSave }: SettingsViewProps) {
  const [formData, setFormData] = useState<BusinessSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [toastText, setToastText] = useState('');

  useEffect(() => {
    setFormData(settings);
  }, [settings]);

  const handleChange = <K extends keyof BusinessSettings>(field: K, value: BusinessSettings[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    setSaving(true);
    onSave(formData);
    setToastText('Saved');
    setTimeout(() => {
      setToastText('');
      setSaving(false);
    }, 2000);
  };

  return (
    <section id="v-set">
      <div className="card" style={{ marginBottom: '14px' }}>
        <h3 style={{ marginBottom: '14px' }}>Business profile</h3>
        <div className="form">
          <div className="f">
            <label htmlFor="s1">Business name</label>
            <input
              id="s1"
              value={formData.businessName}
              onChange={(e) => handleChange('businessName', e.target.value)}
            />
          </div>
          <div className="f">
            <label htmlFor="s2">GSTIN</label>
            <input
              id="s2"
              value={formData.gstin}
              onChange={(e) => handleChange('gstin', e.target.value.toUpperCase())}
            />
          </div>
          <div className="f">
            <label htmlFor="s3">Filing frequency</label>
            <select
              id="s3"
              value={formData.filingFrequency}
              onChange={(e) => handleChange('filingFrequency', e.target.value)}
            >
              <option value="Monthly">Monthly</option>
              <option value="Quarterly (QRMP)">Quarterly (QRMP)</option>
            </select>
          </div>
          <div className="f">
            <label htmlFor="s4">State</label>
            <input
              id="s4"
              value={formData.state}
              onChange={(e) => handleChange('state', e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="card">
        <h3>Preferences</h3>
        <div className="tog">
          <span>Due date reminder (3 din pehle)</span>
          <input
            type="checkbox"
            checked={formData.dueDateReminder}
            onChange={(e) => handleChange('dueDateReminder', e.target.checked)}
            aria-label="Due date reminder"
          />
        </div>
        <div className="tog">
          <span>2B mismatch alert</span>
          <input
            type="checkbox"
            checked={formData.mismatchAlert}
            onChange={(e) => handleChange('mismatchAlert', e.target.checked)}
            aria-label="Mismatch alert"
          />
        </div>
        <div className="tog">
          <span>Monthly summary email</span>
          <input
            type="checkbox"
            checked={formData.monthlySummaryEmail}
            onChange={(e) => handleChange('monthlySummaryEmail', e.target.checked)}
            aria-label="Summary email"
          />
        </div>

        <h3 style={{ marginTop: '24px', marginBottom: '14px', color: '#4A1A7A' }}>
          Statutory Compliance & Legal Rates (कानूनी दरें एवं सीमाएं)
        </h3>
        <p style={{ fontSize: '13px', color: '#64748b', marginBottom: '14px' }}>
          कानून में बदलने वाली ब्याज दरें और लेट फीस यहां भरें। कोई भी दर कोड में फिक्स नहीं है।
        </p>
        <div className="form">
          <div className="f">
            <label htmlFor="s-rate-late">Interest rate on late tax payment (% p.a.)</label>
            <input
              id="s-rate-late"
              type="number"
              step="0.01"
              placeholder="e.g. 18"
              value={formData.interestRateLatePayment ?? ''}
              onChange={(e) => handleChange('interestRateLatePayment', e.target.value)}
            />
          </div>
          <div className="f">
            <label htmlFor="s-rate-itc">Interest rate on excess/wrongly availed ITC (% p.a.)</label>
            <input
              id="s-rate-itc"
              type="number"
              step="0.01"
              placeholder="e.g. 18 or 24"
              value={formData.interestRateExcessItc ?? ''}
              onChange={(e) => handleChange('interestRateExcessItc', e.target.value)}
            />
          </div>
          <div className="f">
            <label htmlFor="s-fee-g1">Late fee per day (GSTR-1) [₹]</label>
            <input
              id="s-fee-g1"
              type="number"
              step="1"
              placeholder="e.g. 50"
              value={formData.lateFeePerDayGstr1 ?? ''}
              onChange={(e) => handleChange('lateFeePerDayGstr1', e.target.value)}
            />
          </div>
          <div className="f">
            <label htmlFor="s-fee-g3b">Late fee per day (GSTR-3B) [₹]</label>
            <input
              id="s-fee-g3b"
              type="number"
              step="1"
              placeholder="e.g. 50"
              value={formData.lateFeePerDayGstr3b ?? ''}
              onChange={(e) => handleChange('lateFeePerDayGstr3b', e.target.value)}
            />
          </div>
          <div className="f">
            <label htmlFor="s-fee-cap-g1">Late fee maximum cap (GSTR-1) [₹]</label>
            <input
              id="s-fee-cap-g1"
              type="number"
              step="100"
              placeholder="e.g. 10000"
              value={formData.lateFeeCapGstr1 ?? ''}
              onChange={(e) => handleChange('lateFeeCapGstr1', e.target.value)}
            />
          </div>
          <div className="f">
            <label htmlFor="s-fee-cap-g3b">Late fee maximum cap (GSTR-3B) [₹]</label>
            <input
              id="s-fee-cap-g3b"
              type="number"
              step="100"
              placeholder="e.g. 10000"
              value={formData.lateFeeCapGstr3b ?? ''}
              onChange={(e) => handleChange('lateFeeCapGstr3b', e.target.value)}
            />
          </div>
        </div>

        <h3 style={{ marginTop: '24px', marginBottom: '14px', color: '#0F766E' }}>
          Rule 86B Settings (नियम 86B प्रतिबंध)
        </h3>
        <div className="tog">
          <span>Rule 86B applicable (CA से पूछकर ऑन करें)</span>
          <input
            type="checkbox"
            checked={Boolean(formData.rule86bApplicable)}
            onChange={(e) => handleChange('rule86bApplicable', e.target.checked)}
            aria-label="Rule 86B applicable"
          />
        </div>
        {formData.rule86bApplicable && (
          <div className="form" style={{ marginTop: '12px' }}>
            <div className="f">
              <label htmlFor="s-86b-limit">Rule 86B Turnover / Taxable Limit (₹)</label>
              <input
                id="s-86b-limit"
                type="number"
                placeholder="e.g. 5000000"
                value={formData.rule86bThreshold ?? ''}
                onChange={(e) => handleChange('rule86bThreshold', e.target.value)}
              />
            </div>
            <div className="f">
              <label htmlFor="s-86b-cash">Rule 86B Minimum Cash Payment (%)</label>
              <input
                id="s-86b-cash"
                type="number"
                step="0.1"
                placeholder="e.g. 1"
                value={formData.rule86bCashMinPct ?? ''}
                onChange={(e) => handleChange('rule86bCashMinPct', e.target.value)}
              />
            </div>
          </div>
        )}

        <div style={{ marginTop: '20px', display: 'flex', alignItems: 'center' }}>
          <button type="button" className="btn" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save changes'}
          </button>
          {toastText && <span className="toast">{toastText}</span>}
        </div>
      </div>
    </section>
  );
}
