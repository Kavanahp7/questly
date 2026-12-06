import { LogOut, X } from 'lucide-react';

export function LogoutConfirmModal({ onConfirm, onCancel }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm Logout">
      <div className="modal-panel" style={{ maxWidth: 400 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <LogOut size={18} color="#fda4af" />
            <span>Log Out of Questly?</span>
          </h3>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Cancel logout">
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: '0 0 20px', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Your quests, XP, Gold, and achievements are safely saved to your account. You can sign back in anytime.
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Stay Logged In
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{ background: 'linear-gradient(90deg, #e11d48, #fb7185)' }}
            onClick={onConfirm}
          >
            Log Out
          </button>
        </div>
      </div>
    </div>
  );
}
