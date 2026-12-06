import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, 'questly.db');

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS questbot_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

function tableExists(name) {
  return Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)
  );
}

function columnExists(table, column) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  return cols.some((c) => c.name === column);
}

export function seedUserWorkspace(userId, name, initialXp = 0) {
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO profile (user_id, name, title, level, xp, energy, max_energy, gold, tasks_completed, best_streak, paused, updated_at)
    VALUES (?, ?, 'Starlight Seeker', 1, ?, 100, 100, 50, 0, 0, 0, ?)
  `).run(userId, name, initialXp, now);

  const insertTask = db.prepare(`
    INSERT INTO tasks (user_id, type, title, notes, difficulty, direction, value, streak, completed, due_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTask.run(userId, 'habit', 'Deep Focus Sprint (25m)', 'Single-task without checking feeds', 'medium', 'up', 2, 0, 0, null, now);
  insertTask.run(userId, 'habit', 'Hydrate vs. Sugary Drink', 'Keep energy steady throughout the day', 'easy', 'both', 0, 0, 0, null, now);
  insertTask.run(userId, 'habit', 'Late-Night Doomscrolling', 'Avoid screens 30 mins before sleep', 'easy', 'down', -1, 0, 0, null, now);

  insertTask.run(userId, 'daily', 'Morning Plan & Top 3 Priorities', 'Pick your 3 most impactful quests', 'easy', 'up', 3, 2, 0, null, now);
  insertTask.run(userId, 'daily', '20-Minute Movement', 'Walk, stretch, or workout', 'medium', 'up', 1, 1, 0, null, now);
  insertTask.run(userId, 'daily', 'Inbox & Workspace Reset', 'Clear desk and close stray tabs', 'trivial', 'up', -2, 0, 0, null, now);

  insertTask.run(userId, 'todo', 'Plan This Week’s Top Quest', 'Break down one big goal into clear steps', 'hard', 'up', -2, 0, 0, null, now);
  insertTask.run(userId, 'todo', 'Organize Workspace Notes', 'Archive completed sprint docs', 'easy', 'up', 0, 0, 0, null, now);
  insertTask.run(userId, 'todo', 'Read 1 Chapter of a Book', 'Take 3 actionable takeaways', 'medium', 'up', 1, 0, 0, null, now);

  const insertReward = db.prepare(`
    INSERT INTO rewards (user_id, title, notes, cost, kind, effect, times_redeemed, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `);

  insertReward.run(userId, 'Starlight Elixir', 'Restore +25 Energy immediately', 25, 'system', 'heal_energy_25', now);
  insertReward.run(userId, 'Arcane Tome', 'Gain +40 Bonus XP toward next level', 45, 'system', 'xp_boost_40', now);
  insertReward.run(userId, 'Aether Phoenix Feather', 'Full Energy recovery (100%)', 80, 'system', 'full_restore', now);
  insertReward.run(userId, 'Watch 1 Episode of Favorite Show', 'Guilt-free break after finishing quests', 35, 'custom', null, now);
  insertReward.run(userId, 'Specialty Coffee or Tea', 'Treat yourself to a favorite drink', 50, 'custom', null, now);

  const insertAch = db.prepare(`
    INSERT INTO achievements (user_id, key, title, description, icon, target, progress, unlocked, unlocked_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL)
  `);

  insertAch.run(userId, 'first_quest', 'First Spark', 'Complete your very first task or habit', 'sparkles', 1);
  insertAch.run(userId, 'quest_adept', 'Quest Adept', 'Complete 10 tasks across any category', 'flame', 10);
  insertAch.run(userId, 'streak_keeper', 'Streak Keeper', 'Reach a 5-day streak on any Daily', 'zap', 5);
  insertAch.run(userId, 'level_3', 'Rising Voyager', 'Reach Character Level 3', 'crown', 3);
  insertAch.run(userId, 'gold_hoarder', 'Treasure Seeker', 'Hold at least 150 Gold at once', 'coins', 150);
  insertAch.run(userId, 'reward_patron', 'Self-Care Patron', 'Redeem 3 rewards from the Rewards vault', 'gift', 3);
}

function initializeAndMigrate() {
  const hasLegacyProfile = tableExists('profile') && !columnExists('profile', 'user_id');

  if (hasLegacyProfile) {
    // Safely migrate existing Aether profile and all existing data into multi-user schema
    db.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;');
    try {
      const now = new Date().toISOString();
      const legacyProfile = db.prepare('SELECT * FROM profile WHERE id = 1').get();
      const aetherName = legacyProfile?.name || 'Aether';

      let aetherUser = db.prepare('SELECT id FROM users WHERE email = ?').get('aether@questly.app');
      if (!aetherUser) {
        const hash = bcrypt.hashSync('questly123', 10);
        const info = db
          .prepare('INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
          .run(aetherName, 'aether@questly.app', hash, now);
        aetherUser = { id: Number(info.lastInsertRowid) };
      }
      const uid = aetherUser.id;

      db.exec(`
        CREATE TABLE profile_new (
          user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          title TEXT NOT NULL,
          level INTEGER NOT NULL DEFAULT 1,
          xp INTEGER NOT NULL DEFAULT 0,
          energy INTEGER NOT NULL DEFAULT 100,
          max_energy INTEGER NOT NULL DEFAULT 100,
          gold INTEGER NOT NULL DEFAULT 50,
          tasks_completed INTEGER NOT NULL DEFAULT 0,
          best_streak INTEGER NOT NULL DEFAULT 0,
          paused INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        );
      `);

      if (legacyProfile) {
        db.prepare(`
          INSERT INTO profile_new (user_id, name, title, level, xp, energy, max_energy, gold, tasks_completed, best_streak, paused, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          uid,
          legacyProfile.name,
          legacyProfile.title,
          legacyProfile.level,
          legacyProfile.xp,
          legacyProfile.energy,
          legacyProfile.max_energy,
          legacyProfile.gold,
          legacyProfile.tasks_completed,
          legacyProfile.best_streak,
          legacyProfile.paused,
          legacyProfile.updated_at || now
        );
      }
      db.exec('DROP TABLE profile; ALTER TABLE profile_new RENAME TO profile;');

      if (tableExists('tasks') && !columnExists('tasks', 'user_id')) {
        db.exec(`ALTER TABLE tasks ADD COLUMN user_id INTEGER NOT NULL DEFAULT ${uid};`);
      }
      if (tableExists('rewards') && !columnExists('rewards', 'user_id')) {
        db.exec(`ALTER TABLE rewards ADD COLUMN user_id INTEGER NOT NULL DEFAULT ${uid};`);
      }

      if (tableExists('achievements') && !columnExists('achievements', 'user_id')) {
        db.exec(`
          CREATE TABLE achievements_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            key TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            icon TEXT NOT NULL,
            target INTEGER NOT NULL,
            progress INTEGER NOT NULL DEFAULT 0,
            unlocked INTEGER NOT NULL DEFAULT 0,
            unlocked_at TEXT,
            UNIQUE(user_id, key)
          );
        `);
        db.prepare(`
          INSERT INTO achievements_new (user_id, key, title, description, icon, target, progress, unlocked, unlocked_at)
          SELECT ?, id, title, description, icon, target, progress, unlocked, unlocked_at FROM achievements
        `).run(uid);
        db.exec('DROP TABLE achievements; ALTER TABLE achievements_new RENAME TO achievements;');
      }

      db.exec('COMMIT; PRAGMA foreign_keys = ON;');
    } catch (err) {
      db.exec('ROLLBACK; PRAGMA foreign_keys = ON;');
      throw err;
    }
    return;
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS profile (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      title TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      xp INTEGER NOT NULL DEFAULT 0,
      energy INTEGER NOT NULL DEFAULT 100,
      max_energy INTEGER NOT NULL DEFAULT 100,
      gold INTEGER NOT NULL DEFAULT 50,
      tasks_completed INTEGER NOT NULL DEFAULT 0,
      best_streak INTEGER NOT NULL DEFAULT 0,
      paused INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('habit', 'daily', 'todo')),
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT 'easy' CHECK (difficulty IN ('trivial', 'easy', 'medium', 'hard')),
      direction TEXT NOT NULL DEFAULT 'both' CHECK (direction IN ('up', 'down', 'both')),
      value REAL NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      due_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      cost INTEGER NOT NULL DEFAULT 25,
      kind TEXT NOT NULL DEFAULT 'custom' CHECK (kind IN ('system', 'custom')),
      effect TEXT,
      times_redeemed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL,
      target INTEGER NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      unlocked INTEGER NOT NULL DEFAULT 0,
      unlocked_at TEXT,
      UNIQUE(user_id, key)
    );
  `);

  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    const now = new Date().toISOString();
    const hash = bcrypt.hashSync('questly123', 10);
    const info = db
      .prepare('INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
      .run('Aether', 'aether@questly.app', hash, now);
    seedUserWorkspace(Number(info.lastInsertRowid), 'Aether', 35);
  }
}

initializeAndMigrate();
