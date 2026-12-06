import { Coins, Flame, Shield, Sparkles, Zap } from 'lucide-react';

export function HeroProfile({ profile }) {
  const xpPct = Math.min(100, Math.round((profile.xp / profile.xp_needed) * 100));
  const energyPct = Math.min(100, Math.round((profile.energy / profile.max_energy) * 100));

  return (
    <section className="hero-card" aria-label="Character Profile">
      <div className="avatar-crest">
        <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <circle cx="24" cy="24" r="18" fill="rgba(221, 214, 254, 0.14)" stroke="#C4B5FD" strokeWidth="2" />
          <path d="M24 10L31 24L24 38L17 24L24 10Z" fill="#E9D5FF" />
          <circle cx="24" cy="24" r="4" fill="#7C3AED" />
        </svg>
        <span className="level-pill font-mono">LVL {profile.level}</span>
      </div>

      <div className="hero-bars">
        <div className="hero-identity">
          <h1 className="hero-name">{profile.name}</h1>
          <span className="hero-title">{profile.title}</span>
          {profile.paused && (
            <span className="pill due" style={{ fontWeight: 600 }}>
              Resting Mode Active
            </span>
          )}
        </div>

        <div className="bar-block">
          <div className="bar-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Sparkles size={14} color="#c084fc" /> Experience
            </span>
            <span className="font-mono">
              {profile.xp} / {profile.xp_needed} XP
            </span>
          </div>
          <div className="bar-track" role="progressbar" aria-valuenow={xpPct} aria-valuemin={0} aria-valuemax={100}>
            <div className="bar-fill xp" style={{ width: `${xpPct}%` }} />
          </div>
        </div>

        <div className="bar-block">
          <div className="bar-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Zap size={14} color="#38bdf8" /> Energy
            </span>
            <span className="font-mono">
              {profile.energy} / {profile.max_energy}
            </span>
          </div>
          <div className="bar-track" role="progressbar" aria-valuenow={energyPct} aria-valuemin={0} aria-valuemax={100}>
            <div className="bar-fill energy" style={{ width: `${energyPct}%` }} />
          </div>
        </div>
      </div>

      <div className="hero-stats">
        <div className="stat-chip">
          <div className="stat-chip-value font-mono" style={{ color: 'var(--accent-gold)' }}>
            <Coins size={18} />
            <span>{profile.gold}</span>
          </div>
          <span className="stat-chip-label">Gold</span>
        </div>

        <div className="stat-chip">
          <div className="stat-chip-value font-mono" style={{ color: '#7dd3fc' }}>
            <Flame size={18} />
            <span>{profile.best_streak}</span>
          </div>
          <span className="stat-chip-label">Best Streak</span>
        </div>

        <div className="stat-chip">
          <div className="stat-chip-value font-mono" style={{ color: '#c4b5fd' }}>
            <Shield size={18} />
            <span>{profile.tasks_completed}</span>
          </div>
          <span className="stat-chip-label">Quests Done</span>
        </div>
      </div>
    </section>
  );
}
