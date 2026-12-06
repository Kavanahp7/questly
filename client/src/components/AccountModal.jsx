import { useState } from 'react';
import { X } from 'lucide-react';

export function AccountModal({ initialTab = 'account', user, paused, onTogglePause, onSaveAccount, onClose }) {
  const [tab, setTab] = useState(initialTab); // 'account' | 'settings'
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSaveAccount({ name: name.trim(), email: email.trim() });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Account and Settings">
      <div className="modal-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ fontSize: '1.15rem' }}>{tab === 'account' ? 'Manage Account' : 'Questly Settings'}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="auth-tabs" style={{ marginBottom: 18 }}>
          <button
            type="button"
            className={`auth-tab ${tab === 'account' ? 'active' : ''}`}
            onClick={() => setTab('account')}
          >
            Manage Account
          </button>
          <button
            type="button"
            className={`auth-tab ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => setTab('settings')}
          >
            Settings
          </button>
        </div>

        {tab === 'account' ? (
          <form onSubmit={handleSubmit}>
            {error && <div className="auth-error">{error}</div>}
            <div className="form-group">
              <label htmlFor="acc-name">Display Name</label>
              <input
                id="acc-name"
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="acc-email">Email Address</label>
              <input
                id="acc-email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Account'}
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="reward-card">
              <div>
                <div className="task-title">Pause Daily Damage (Resting Mode)</div>
                <div className="task-notes">
                  Prevent Energy loss from missed Dailies during breaks or vacations.
                </div>
              </div>
              <button
                type="button"
                className={`btn-ghost ${paused ? 'paused' : ''}`}
                onClick={onTogglePause}
              >
                {paused ? 'Paused' : 'Active'}
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
