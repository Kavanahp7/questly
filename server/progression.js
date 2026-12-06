const DIFFICULTY_MULTIPLIER = {
  trivial: 0.6,
  easy: 1.0,
  medium: 1.5,
  hard: 2.2
};

export function xpToNextLevel(level) {
  return Math.round(100 * Math.pow(1.25, Math.max(0, level - 1)));
}

export function titleForLevel(level) {
  if (level >= 15) return 'Astral Sovereign';
  if (level >= 10) return 'Void Warden';
  if (level >= 6) return 'Nebula Tactician';
  if (level >= 3) return 'Twilight Vanguard';
  return 'Starlight Seeker';
}

/**
 * Computes XP, Gold, Energy, and task value changes when scoring a task.
 * Tasks with negative value (red/overdue) award slightly higher XP/Gold when completed,
 * matching the risk-reward loop while keeping numbers clean and readable.
 */
export function calculateScoreDeltas({ task, direction = 'up', level = 1 }) {
  const mult = DIFFICULTY_MULTIPLIER[task.difficulty] ?? 1.0;
  // Overdue/neglected tasks (negative value) give up to +50% bonus reward
  const comebackBonus = task.value < 0 ? Math.min(0.5, Math.abs(task.value) * 0.1) : 0;

  if (direction === 'down') {
    const energyLoss = Math.round(8 * mult);
    const nextValue = Math.max(-12, Number((task.value - 1).toFixed(2)));
    return {
      xpDelta: 0,
      goldDelta: 0,
      energyDelta: -energyLoss,
      nextValue,
      streakDelta: 0
    };
  }

  const baseXp = 18 * mult * (1 + comebackBonus);
  const baseGold = 10 * mult * (1 + comebackBonus * 0.8) + Math.min(6, Math.floor(level / 2));
  const nextValue = Math.min(12, Number((task.value + 1).toFixed(2)));

  return {
    xpDelta: Math.max(5, Math.round(baseXp)),
    goldDelta: Math.max(3, Math.round(baseGold)),
    energyDelta: 0,
    nextValue,
    streakDelta: task.type === 'daily' ? 1 : 0
  };
}

/**
 * Applies XP, Gold, Energy, and level-up / energy-depletion rules to a profile row.
 */
export function applyProfileProgression(profile, { xpDelta = 0, goldDelta = 0, energyDelta = 0, completedDelta = 0, bestStreak = profile.best_streak }) {
  let level = profile.level;
  let xp = Math.max(0, profile.xp + xpDelta);
  let energy = Math.min(profile.max_energy, Math.max(0, profile.energy + energyDelta));
  let gold = Math.max(0, profile.gold + goldDelta);
  let leveledUp = false;
  let exhausted = false;

  // Handle level ups (restores full energy on level up)
  while (xp >= xpToNextLevel(level)) {
    xp -= xpToNextLevel(level);
    level += 1;
    energy = profile.max_energy;
    leveledUp = true;
  }

  // Handle energy depletion (0 energy -> lose 1 level if > 1, reset energy to full, lose half gold)
  if (energy <= 0) {
    exhausted = true;
    if (level > 1) {
      level -= 1;
    }
    xp = 0;
    gold = Math.floor(gold * 0.5);
    energy = profile.max_energy;
  }

  return {
    level,
    xp,
    energy,
    gold,
    title: titleForLevel(level),
    tasks_completed: Math.max(0, profile.tasks_completed + completedDelta),
    best_streak: Math.max(profile.best_streak, bestStreak),
    leveledUp,
    exhausted
  };
}
