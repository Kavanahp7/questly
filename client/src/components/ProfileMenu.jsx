import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Settings, UserCog } from 'lucide-react';

export function ProfileMenu({ user, onOpenAccount, onOpenSettings, onRequestLogout }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const initial = (user?.name?.[0] || 'Q').toUpperCase();

  return (
    <div className="dashboard-topbar">
      <div className="profile-dropdown-wrap" ref={menuRef}>
        <button
          type="button"
          className="profile-trigger"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="profile-avatar-dot">{initial}</span>
          <span>{user?.name}</span>
          <ChevronDown size={15} color="#c4b5fd" />
        </button>

        {open && (
          <div className="profile-menu" role="menu">
            <div className="profile-menu-header">
              <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>{user?.name}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                {user?.email}
              </div>
            </div>

            <button
              type="button"
              role="menuitem"
              className="profile-menu-item"
              onClick={() => {
                setOpen(false);
                onOpenAccount();
              }}
            >
              <UserCog size={16} />
              <span>Manage Account</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="profile-menu-item"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
            >
              <Settings size={16} />
              <span>Settings</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="profile-menu-item danger"
              onClick={() => {
                setOpen(false);
                onRequestLogout();
              }}
            >
              <LogOut size={16} />
              <span>Logout</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
