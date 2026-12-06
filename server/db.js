
import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing from server/.env');
}

export const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

db.on('error', (err) => {
  console.error('Unexpected PostgreSQL error:', err);
});

export async function initializeDatabase() {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS questbot_messages (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS profile (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT 'Starlight Seeker',
        level INTEGER NOT NULL DEFAULT 1,
        xp INTEGER NOT NULL DEFAULT 0,
        energy INTEGER NOT NULL DEFAULT 100,
        max_energy INTEGER NOT NULL DEFAULT 100,
        gold INTEGER NOT NULL DEFAULT 50,
        tasks_completed INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        paused BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('habit', 'daily', 'todo')),
        title TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        difficulty TEXT NOT NULL DEFAULT 'easy'
          CHECK (difficulty IN ('trivial', 'easy', 'medium', 'hard')),
        direction TEXT NOT NULL DEFAULT 'both'
          CHECK (direction IN ('up', 'down', 'both')),
        value DOUBLE PRECISION NOT NULL DEFAULT 0,
        streak INTEGER NOT NULL DEFAULT 0,
        completed BOOLEAN NOT NULL DEFAULT FALSE,
        due_date TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS rewards (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        cost INTEGER NOT NULL DEFAULT 25,
        kind TEXT NOT NULL DEFAULT 'custom'
          CHECK (kind IN ('system', 'custom')),
        effect TEXT,
        times_redeemed INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS achievements (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        icon TEXT NOT NULL,
        target INTEGER NOT NULL,
        progress INTEGER NOT NULL DEFAULT 0,
        unlocked BOOLEAN NOT NULL DEFAULT FALSE,
        unlocked_at TIMESTAMPTZ,
        UNIQUE(user_id, key)
      );
    `);

    // Safely migrate old INTEGER boolean columns or retain BOOLEAN columns.
    await client.query(`
      ALTER TABLE profile
      ALTER COLUMN paused TYPE BOOLEAN
      USING (paused::text IN ('1', 'true', 't'));

      ALTER TABLE tasks
      ALTER COLUMN completed TYPE BOOLEAN
      USING (completed::text IN ('1', 'true', 't'));

      ALTER TABLE achievements
      ALTER COLUMN unlocked TYPE BOOLEAN
      USING (unlocked::text IN ('1', 'true', 't'));
    `);

    await client.query(`
      ALTER TABLE profile
      ALTER COLUMN paused SET DEFAULT FALSE;

      ALTER TABLE tasks
      ALTER COLUMN completed SET DEFAULT FALSE;

      ALTER TABLE achievements
      ALTER COLUMN unlocked SET DEFAULT FALSE;
    `);

    await client.query('COMMIT');

    console.log('Questly PostgreSQL database initialized.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function seedUserWorkspace(userId, name, initialXp = 0) {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    await client.query(`
      INSERT INTO profile (
        user_id, name, title, level, xp, energy, max_energy,
        gold, tasks_completed, best_streak, paused, updated_at
      )
      VALUES (
        $1, $2, 'Starlight Seeker', 1, $3, 100, 100,
        50, 0, 0, FALSE, NOW()
      )
    `, [userId, name, initialXp]);

    const tasks = [
      ['habit', 'Deep Focus Sprint (25m)', 'Single-task without checking feeds', 'medium', 'up', 2, 0],
      ['habit', 'Hydrate vs. Sugary Drink', 'Keep energy steady throughout the day', 'easy', 'both', 0, 0],
      ['habit', 'Late-Night Doomscrolling', 'Avoid screens 30 mins before sleep', 'easy', 'down', -1, 0],
      ['daily', 'Morning Plan & Top 3 Priorities', 'Pick your 3 most impactful quests', 'easy', 'up', 3, 2],
      ['daily', '20-Minute Movement', 'Walk, stretch, or workout', 'medium', 'up', 1, 1],
      ['daily', 'Inbox & Workspace Reset', 'Clear desk and close stray tabs', 'trivial', 'up', -2, 0],
      ['todo', 'Plan This Week’s Top Quest', 'Break down one big goal into clear steps', 'hard', 'up', -2, 0],
      ['todo', 'Organize Workspace Notes', 'Archive completed sprint docs', 'easy', 'up', 0, 0],
      ['todo', 'Read 1 Chapter of a Book', 'Take 3 actionable takeaways', 'medium', 'up', 1, 0]
    ];

    for (const task of tasks) {
      await client.query(`
        INSERT INTO tasks (
          user_id, type, title, notes, difficulty,
          direction, value, streak, completed, due_date, created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, NULL, NOW())
      `, [userId, ...task]);
    }

    const rewards = [
      ['Starlight Elixir', 'Restore +25 Energy immediately', 25, 'system', 'heal_energy_25'],
      ['Arcane Tome', 'Gain +40 Bonus XP toward next level', 45, 'system', 'xp_boost_40'],
      ['Aether Phoenix Feather', 'Full Energy recovery (100%)', 80, 'system', 'full_restore'],
      ['Watch 1 Episode of Favorite Show', 'Guilt-free break after finishing quests', 35, 'custom', null],
      ['Specialty Coffee or Tea', 'Treat yourself to a favorite drink', 50, 'custom', null]
    ];

    for (const reward of rewards) {
      await client.query(`
        INSERT INTO rewards (
          user_id, title, notes, cost, kind, effect, times_redeemed, created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, 0, NOW())
      `, [userId, ...reward]);
    }

    const achievements = [
      ['first_quest', 'First Spark', 'Complete your very first task or habit', 'sparkles', 1],
      ['quest_adept', 'Quest Adept', 'Complete 10 tasks across any category', 'flame', 10],
      ['streak_keeper', 'Streak Keeper', 'Reach a 5-day streak on any Daily', 'zap', 5],
      ['level_3', 'Rising Voyager', 'Reach Character Level 3', 'crown', 3],
      ['gold_hoarder', 'Treasure Seeker', 'Hold at least 150 Gold at once', 'coins', 150],
      ['reward_patron', 'Self-Care Patron', 'Redeem 3 rewards from the Rewards vault', 'gift', 3]
    ];

    for (const achievement of achievements) {
      await client.query(`
        INSERT INTO achievements (
          user_id, key, title, description, icon,
          target, progress, unlocked, unlocked_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, 0, FALSE, NULL)
      `, [userId, ...achievement]);
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
