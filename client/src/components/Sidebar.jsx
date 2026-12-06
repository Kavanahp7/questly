import {
  LayoutDashboard,
  Repeat,
  CalendarCheck,
  CheckSquare,
  Gift,
  Trophy,
  PauseCircle,
  PlayCircle,
  Sunrise,
  Bot,
  CalendarClock,
  Wand2,
  BarChart3,
  HeartHandshake
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'habit', label: 'Habits', icon: Repeat },
  { id: 'daily', label: 'Dailies', icon: CalendarCheck },
  { id: 'todo', label: 'To-Dos', icon: CheckSquare },
  { id: 'rewards', label: 'Rewards', icon: Gift },
  { id: 'achievements', label: 'Achievements', icon: Trophy }
];

const QUESTBOT_ITEMS = [
  { id: 'questbot-chat', label: 'QuestBot Chat', icon: Bot },
  { id: 'questbot-planner', label: 'AI Daily Planner', icon: CalendarClock },
  { id: 'questbot-generator', label: 'Smart Quest Gen', icon: Wand2 },
  { id: 'questbot-analyzer', label: 'Progress Analyzer', icon: BarChart3 },
  { id: 'questbot-coach', label: 'Motivation Coach', icon: HeartHandshake }
];

export function Sidebar({ activeSection, onSelectSection, counts, paused, onTogglePause, onResetDay }) {
  return (
    <>
      <aside className="sidebar">
        <div style={{ overflowY: 'auto', paddingRight: 2 }}>
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2L14.8 8.5L22 9.3L16.5 14L18.2 21L12 17.3L5.8 21L7.5 14L2 9.3L9.2 8.5L12 2Z"
                  fill="#F5F3FF"
                />
              </svg>
            </div>
            <div>
              <div className="brand-name font-display">QUESTLY</div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Real-Life Quest Engine</div>
            </div>
          </div>

          <nav className="nav-list" aria-label="Primary">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const badge = counts[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={`nav-item ${activeSection === id ? 'active' : ''}`}
                  onClick={() => onSelectSection(id)}
                >
                  <span className="nav-item-left">
                    <Icon size={18} />
                    <span>{label}</span>
                  </span>
                  {badge !== undefined && <span className="nav-badge font-mono">{badge}</span>}
                </button>
              );
            })}
          </nav>

          <div className="sidebar-section-label">QuestBot AI</div>
          <nav className="nav-list" aria-label="QuestBot AI">
            {QUESTBOT_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`nav-item ${activeSection === id ? 'active' : ''}`}
                onClick={() => onSelectSection(id)}
              >
                <span className="nav-item-left">
                  <Icon size={18} color="#c084fc" />
                  <span>{label}</span>
                </span>
              </button>
            ))}
          </nav>
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className={`btn-ghost ${paused ? 'paused' : ''}`}
            onClick={onTogglePause}
            title="Pause daily energy penalties while taking a break"
          >
            {paused ? <PlayCircle size={16} /> : <PauseCircle size={16} />}
            <span>{paused ? 'Resume Dailies' : 'Pause Damage'}</span>
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={onResetDay}
            title="Simulate end-of-day reset for Dailies"
          >
            <Sunrise size={16} />
            <span>New Day Reset</span>
          </button>
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {[
          { id: 'dashboard', label: 'Board', icon: LayoutDashboard },
          { id: 'habit', label: 'Habits', icon: Repeat },
          { id: 'daily', label: 'Dailies', icon: CalendarCheck },
          { id: 'todo', label: 'To-Dos', icon: CheckSquare },
          { id: 'questbot-chat', label: 'QuestBot', icon: Bot }
        ].map(({ id, label, icon: Icon }) => {
          const isActive =
            id === 'questbot-chat' ? activeSection.startsWith('questbot-') : activeSection === id;
          return (
            <button
              key={id}
              type="button"
              className={`mobile-nav-btn ${isActive ? 'active' : ''}`}
              onClick={() => onSelectSection(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
