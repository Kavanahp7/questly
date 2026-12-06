import { Coins, Crown, Flame, Gift, Sparkles, Trophy, Zap } from 'lucide-react';

const ICON_MAP = {
  sparkles: Sparkles,
  flame: Flame,
  zap: Zap,
  crown: Crown,
  coins: Coins,
  gift: Gift
};

export function AchievementsPanel({ achievements }) {
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <section className="achievements-section" aria-label="Progress and Achievements">
      <div className="section-heading">
        <div>
          <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Trophy size={20} color="#c084fc" />
            <span>Progress & Achievements</span>
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Unlock milestones by completing quests, building streaks, and claiming rewards.
          </p>
        </div>
        <span className="pill font-mono" style={{ padding: '5px 12px', fontSize: '0.8rem' }}>
          {unlockedCount} / {achievements.length} Unlocked
        </span>
      </div>

      <div className="achievements-grid">
        {achievements.map((ach) => {
          const Icon = ICON_MAP[ach.icon] || Trophy;
          const pct = Math.min(100, Math.round((ach.progress / ach.target) * 100));

          return (
            <article key={ach.id} className={`ach-card ${ach.unlocked ? 'unlocked' : ''}`}>
              <div className="ach-top">
                <div className="ach-icon">
                  <Icon size={20} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="task-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>{ach.title}</span>
                    {ach.unlocked && (
                      <span className="pill" style={{ background: 'rgba(52, 211, 153, 0.2)', color: '#6ee7b7' }}>
                        Unlocked
                      </span>
                    )}
                  </div>
                  <div className="task-notes">{ach.description}</div>
                </div>
              </div>

              <div className="bar-block">
                <div className="bar-label">
                  <span>Progress</span>
                  <span className="font-mono">
                    {ach.progress} / {ach.target}
                  </span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill xp"
                    style={{
                      width: `${pct}%`,
                      background: ach.unlocked
                        ? 'linear-gradient(90deg, #8b5cf6, #34d399)'
                        : undefined
                    }}
                  />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
