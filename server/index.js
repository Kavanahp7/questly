
import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';

import {
  db,
  initializeDatabase,
  seedUserWorkspace
} from './db.js';

import {
  xpToNextLevel,
  calculateScoreDeltas,
  applyProfileProgression
} from './progression.js';

import {
  QuestBotError,
  getQuestBotConfig,
  chatWithQuestBot,
  generateDailyPlan,
  generateSmartQuest,
  analyzeProgress,
  getMotivationCoach
} from './questbot.js';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

const SESSION_COOKIE = 'questly_sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const isProduction = process.env.NODE_ENV === 'production';

const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  process.env.FRONTEND_URL
]
  .filter(Boolean)
  .map((origin) => origin.replace(/\/$/, ''));

app.disable('x-powered-by');

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ''))) {
      return callback(null, true);
    }

    return callback(new Error('Origin not allowed by CORS.'));
  },
  credentials: true
}));

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

function isValidEmail(email) {
  return typeof email === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function cookieOptions(expires) {
  return {
    httpOnly: true,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
    expires,
    path: '/'
  };
}

async function createSession(res, userId) {
  const sid = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.query(
    `INSERT INTO sessions (id, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [sid, userId, expiresAt]
  );

  res.cookie(SESSION_COOKIE, sid, cookieOptions(expiresAt));
}

async function getAuthenticatedUser(req) {
  const sid = req.cookies?.[SESSION_COOKIE];

  if (!sid) return null;

  const result = await db.query(
    `SELECT
       s.id AS sid,
       s.expires_at,
       u.id,
       u.name,
       u.email,
       u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = $1`,
    [sid]
  );

  const session = result.rows[0];

  if (!session) return null;

  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await db.query(
      'DELETE FROM sessions WHERE id = $1',
      [sid]
    );
    return null;
  }

  return {
    id: session.id,
    name: session.name,
    email: session.email,
    created_at: session.created_at
  };
}

async function requireAuth(req, res, next) {
  try {
    const user = await getAuthenticatedUser(req);

    if (!user) {
      return res.status(401).json({
        error: 'Authentication required.'
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

async function getProfile(userId) {
  const result = await db.query(
    'SELECT * FROM profile WHERE user_id = $1',
    [userId]
  );

  const row = result.rows[0];

  if (!row) return null;

  return {
    ...row,
    paused: Boolean(row.paused),
    xp_needed: xpToNextLevel(row.level)
  };
}

async function getAllState(userId) {
  const [
    userResult,
    profile,
    taskResult,
    rewardResult,
    achievementResult
  ] = await Promise.all([
    db.query(
      'SELECT id, name, email, created_at FROM users WHERE id = $1',
      [userId]
    ),
    getProfile(userId),
    db.query(
      `SELECT * FROM tasks
       WHERE user_id = $1
       ORDER BY completed ASC, id DESC`,
      [userId]
    ),
    db.query(
      `SELECT * FROM rewards
       WHERE user_id = $1
       ORDER BY kind DESC, cost ASC, id DESC`,
      [userId]
    ),
    db.query(
      `SELECT * FROM achievements
       WHERE user_id = $1
       ORDER BY unlocked DESC, id ASC`,
      [userId]
    )
  ]);

  return {
    user: userResult.rows[0],
    profile,
    tasks: taskResult.rows.map((task) => ({
      ...task,
      completed: Boolean(task.completed)
    })),
    rewards: rewardResult.rows,
    achievements: achievementResult.rows.map((achievement) => ({
      ...achievement,
      id: achievement.key,
      unlocked: Boolean(achievement.unlocked)
    }))
  };
}

async function syncAchievements(userId) {
  const [
    profileResult,
    streakResult,
    redeemedResult,
    achievementResult
  ] = await Promise.all([
    db.query(
      'SELECT * FROM profile WHERE user_id = $1',
      [userId]
    ),
    db.query(
      `SELECT COALESCE(MAX(streak), 0) AS s
       FROM tasks
       WHERE user_id = $1 AND type = 'daily'`,
      [userId]
    ),
    db.query(
      `SELECT COALESCE(SUM(times_redeemed), 0) AS r
       FROM rewards WHERE user_id = $1`,
      [userId]
    ),
    db.query(
      'SELECT * FROM achievements WHERE user_id = $1',
      [userId]
    )
  ]);

  const profile = profileResult.rows[0];

  if (!profile) return [];

  const maxDailyStreak = Number(streakResult.rows[0].s);
  const totalRedeemed = Number(redeemedResult.rows[0].r);

  const progressMap = {
    first_quest: profile.tasks_completed,
    quest_adept: profile.tasks_completed,
    streak_keeper: Math.max(profile.best_streak, maxDailyStreak),
    level_3: profile.level,
    gold_hoarder: profile.gold,
    reward_patron: totalRedeemed
  };

  const newlyUnlocked = [];
  const now = new Date();

  for (const achievement of achievementResult.rows) {
    const progress = Math.min(
      achievement.target,
      progressMap[achievement.key] ?? achievement.progress
    );

    const wasUnlocked = Boolean(achievement.unlocked);
    const shouldUnlock = wasUnlocked || progress >= achievement.target;

    const unlockedAt = wasUnlocked
      ? achievement.unlocked_at
      : shouldUnlock
        ? now
        : null;

    if (!wasUnlocked && shouldUnlock) {
      newlyUnlocked.push({
        ...achievement,
        id: achievement.key,
        progress,
        unlocked: true,
        unlocked_at: unlockedAt
      });
    }

    await db.query(
      `UPDATE achievements
       SET progress = $1, unlocked = $2, unlocked_at = $3
       WHERE user_id = $4 AND key = $5`,
      [progress, shouldUnlock, unlockedAt, userId, achievement.key]
    );
  }

  return newlyUnlocked;
}

async function saveProfile(userId, updated) {
  await db.query(
    `UPDATE profile
     SET level = $1,
         xp = $2,
         energy = $3,
         gold = $4,
         title = $5,
         tasks_completed = $6,
         best_streak = $7,
         updated_at = NOW()
     WHERE user_id = $8`,
    [
      updated.level,
      updated.xp,
      updated.energy,
      updated.gold,
      updated.title,
      updated.tasks_completed,
      updated.best_streak,
      userId
    ]
  );
}

async function withTransaction(callback) {
  const client = await db.connect();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const result = await callback(client);

    await client.query('COMMIT');
    transactionStarted = false;

    return result;
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => {});
    }

    throw error;
  } finally {
    client.release();
  }
}

/* ---------------- Health ---------------- */

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'questly-api',
    timestamp: new Date().toISOString()
  });
});

/* ---------------- Auth & Account ---------------- */

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const {
      name,
      email,
      password,
      confirmPassword
    } = req.body ?? {};

    const cleanName = typeof name === 'string'
      ? name.trim()
      : '';

    const cleanEmail = typeof email === 'string'
      ? email.trim().toLowerCase()
      : '';

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({
        error: 'Name must be at least 2 characters.'
      });
    }

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({
        error: 'Please enter a valid email address.'
      });
    }

    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        error: 'Password must be at least 6 characters.'
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        error: 'Passwords do not match.'
      });
    }

    const existing = await db.query(
      'SELECT id FROM users WHERE email = $1',
      [cleanEmail]
    );

    if (existing.rows.length) {
      return res.status(409).json({
        error: 'An account with this email already exists.'
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const safeName = cleanName.slice(0, 32);

    const result = await db.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [safeName, cleanEmail, passwordHash]
    );

    const userId = result.rows[0].id;

    try {
      await seedUserWorkspace(userId, safeName, 0);
      await createSession(res, userId);
    } catch (error) {
      await db.query(
        'DELETE FROM users WHERE id = $1',
        [userId]
      );
      throw error;
    }

    return res.status(201).json(await getAllState(userId));
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({
        error: 'An account with this email already exists.'
      });
    }

    return next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};

    const cleanEmail = typeof email === 'string'
      ? email.trim().toLowerCase()
      : '';

    if (
      !isValidEmail(cleanEmail) ||
      typeof password !== 'string' ||
      !password
    ) {
      return res.status(400).json({
        error: 'Email and password are required.'
      });
    }

    const result = await db.query(
      'SELECT * FROM users WHERE email = $1',
      [cleanEmail]
    );

    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({
        error: 'Invalid email or password.'
      });
    }

    const matches = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!matches) {
      return res.status(401).json({
        error: 'Invalid email or password.'
      });
    }

    await createSession(res, user.id);

    return res.json(await getAllState(user.id));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/auth/logout', async (req, res, next) => {
  try {
    const sid = req.cookies?.[SESSION_COOKIE];

    if (sid) {
      await db.query(
        'DELETE FROM sessions WHERE id = $1',
        [sid]
      );
    }

    res.clearCookie(
      SESSION_COOKIE,
      cookieOptions(new Date(0))
    );

    return res.json({ ok: true });
  } catch (error) {
    return next(error);
  }
});

app.get('/api/auth/me', async (req, res, next) => {
  try {
    const user = await getAuthenticatedUser(req);

    if (!user) {
      return res.status(401).json({
        error: 'Not authenticated.'
      });
    }

    return res.json({ user });
  } catch (error) {
    return next(error);
  }
});

app.patch('/api/account', requireAuth, async (req, res, next) => {
  try {
    const { name, email } = req.body ?? {};

    const cleanName = typeof name === 'string'
      ? name.trim()
      : '';

    const cleanEmail = typeof email === 'string'
      ? email.trim().toLowerCase()
      : '';

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({
        error: 'Display name must be at least 2 characters.'
      });
    }

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({
        error: 'Please enter a valid email address.'
      });
    }

    const conflict = await db.query(
      'SELECT id FROM users WHERE email = $1 AND id != $2',
      [cleanEmail, req.user.id]
    );

    if (conflict.rows.length) {
      return res.status(409).json({
        error: 'That email is already in use by another account.'
      });
    }

    const safeName = cleanName.slice(0, 32);

    await db.query(
      'UPDATE users SET name = $1, email = $2 WHERE id = $3',
      [safeName, cleanEmail, req.user.id]
    );

    await db.query(
      `UPDATE profile
       SET name = $1, updated_at = NOW()
       WHERE user_id = $2`,
      [safeName, req.user.id]
    );

    const updatedUser = await db.query(
      `SELECT id, name, email, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );

    return res.json({
      user: updatedUser.rows[0],
      profile: await getProfile(req.user.id)
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({
        error: 'That email is already in use by another account.'
      });
    }

    return next(error);
  }
});

/* ---------------- Workspace ---------------- */

app.get('/api/state', requireAuth, async (req, res, next) => {
  try {
    return res.json(await getAllState(req.user.id));
  } catch (error) {
    return next(error);
  }
});

app.patch('/api/profile', requireAuth, async (req, res, next) => {
  try {
    const { name, paused } = req.body ?? {};

    const result = await db.query(
      'SELECT * FROM profile WHERE user_id = $1',
      [req.user.id]
    );

    const current = result.rows[0];

    if (!current) {
      return res.status(404).json({
        error: 'Profile not found.'
      });
    }

    const nextName = typeof name === 'string' && name.trim()
      ? name.trim().slice(0, 32)
      : current.name;

    const nextPaused = typeof paused === 'boolean'
      ? paused
      : current.paused;

    await db.query(
      `UPDATE profile
       SET name = $1, paused = $2, updated_at = NOW()
       WHERE user_id = $3`,
      [nextName, nextPaused, req.user.id]
    );

    return res.json({
      profile: await getProfile(req.user.id)
    });
  } catch (error) {
    return next(error);
  }
});

/* ---------------- Tasks ---------------- */

app.post('/api/tasks', requireAuth, async (req, res, next) => {
  try {
    const {
      type,
      title,
      notes = '',
      difficulty = 'easy',
      direction = 'both',
      due_date = null
    } = req.body ?? {};

    if (!['habit', 'daily', 'todo'].includes(type)) {
      return res.status(400).json({
        error: 'Invalid task type. Must be habit, daily, or todo.'
      });
    }

    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        error: 'Task title is required.'
      });
    }

    const safeDifficulty = [
      'trivial', 'easy', 'medium', 'hard'
    ].includes(difficulty) ? difficulty : 'easy';

    const safeDirection = [
      'up', 'down', 'both'
    ].includes(direction) ? direction : 'both';

    const result = await db.query(
      `INSERT INTO tasks (
        user_id, type, title, notes, difficulty,
        direction, value, streak, completed, due_date
      )
      VALUES ($1, $2, $3, $4, $5, $6, 0, 0, FALSE, $7)
      RETURNING *`,
      [
        req.user.id,
        type,
        title.trim(),
        String(notes).trim(),
        safeDifficulty,
        safeDirection,
        due_date || null
      ]
    );

    const task = result.rows[0];

    return res.status(201).json({
      task: {
        ...task,
        completed: Boolean(task.completed)
      }
    });
  } catch (error) {
    return next(error);
  }
});

app.patch('/api/tasks/:id', requireAuth, async (req, res, next) => {
  try {
    const id = validId(req.params.id);

    if (!id) {
      return res.status(400).json({
        error: 'Invalid task ID.'
      });
    }

    const result = await db.query(
      'SELECT * FROM tasks WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );

    const existing = result.rows[0];

    if (!existing) {
      return res.status(404).json({
        error: 'Task not found.'
      });
    }

    const {
      title,
      notes,
      difficulty,
      direction,
      due_date
    } = req.body ?? {};

    const nextTitle = typeof title === 'string' && title.trim()
      ? title.trim()
      : existing.title;

    const nextNotes = notes !== undefined
      ? String(notes).trim()
      : existing.notes;

    const nextDifficulty = [
      'trivial', 'easy', 'medium', 'hard'
    ].includes(difficulty) ? difficulty : existing.difficulty;

    const nextDirection = [
      'up', 'down', 'both'
    ].includes(direction) ? direction : existing.direction;

    const nextDue = due_date !== undefined
      ? due_date || null
      : existing.due_date;

    const updated = await db.query(
      `UPDATE tasks
       SET title = $1, notes = $2, difficulty = $3,
           direction = $4, due_date = $5
       WHERE id = $6 AND user_id = $7
       RETURNING *`,
      [
        nextTitle,
        nextNotes,
        nextDifficulty,
        nextDirection,
        nextDue,
        id,
        req.user.id
      ]
    );

    return res.json({
      task: {
        ...updated.rows[0],
        completed: Boolean(updated.rows[0].completed)
      }
    });
  } catch (error) {
    return next(error);
  }
});

app.delete('/api/tasks/:id', requireAuth, async (req, res, next) => {
  try {
    const id = validId(req.params.id);

    if (!id) {
      return res.status(400).json({
        error: 'Invalid task ID.'
      });
    }

    const result = await db.query(
      'DELETE FROM tasks WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );

    if (!result.rowCount) {
      return res.status(404).json({
        error: 'Task not found.'
      });
    }

    return res.json({ deleted: id });
  } catch (error) {
    return next(error);
  }
});

app.post('/api/tasks/:id/score', requireAuth, async (req, res, next) => {
  try {
    const id = validId(req.params.id);

    if (!id) {
      return res.status(400).json({
        error: 'Invalid task ID.'
      });
    }

    const result = await withTransaction(async (client) => {
      const taskResult = await client.query(
        `SELECT * FROM tasks
         WHERE id = $1 AND user_id = $2
         FOR UPDATE`,
        [id, req.user.id]
      );

      const task = taskResult.rows[0];

      if (!task) {
        const error = new Error('Task not found.');
        error.status = 404;
        throw error;
      }

      const profileResult = await client.query(
        'SELECT * FROM profile WHERE user_id = $1 FOR UPDATE',
        [req.user.id]
      );

      const profile = profileResult.rows[0];

      if (!profile) {
        const error = new Error('Profile not found.');
        error.status = 404;
        throw error;
      }

      const { direction = 'up' } = req.body ?? {};

      if (task.type === 'habit') {
        const dir = direction === 'down' ? 'down' : 'up';

        const deltas = calculateScoreDeltas({
          task,
          direction: dir,
          level: profile.level
        });

        await client.query(
          'UPDATE tasks SET value = $1 WHERE id = $2 AND user_id = $3',
          [deltas.nextValue, id, req.user.id]
        );

        const nextProfile = applyProfileProgression(profile, {
          xpDelta: deltas.xpDelta,
          goldDelta: deltas.goldDelta,
          energyDelta: deltas.energyDelta,
          completedDelta: dir === 'up' ? 1 : 0
        });

        await updateProfileWithClient(
          client,
          req.user.id,
          nextProfile
        );

        return {
          feedback: {
            xpDelta: deltas.xpDelta,
            goldDelta: deltas.goldDelta,
            energyDelta: deltas.energyDelta,
            leveledUp: nextProfile.leveledUp,
            exhausted: nextProfile.exhausted
          }
        };
      }

      const nextCompleted = !Boolean(task.completed);

      if (nextCompleted) {
        const deltas = calculateScoreDeltas({
          task,
          direction: 'up',
          level: profile.level
        });

        const nextStreak = task.type === 'daily'
          ? task.streak + 1
          : task.streak;

        await client.query(
          `UPDATE tasks
           SET completed = TRUE, value = $1, streak = $2
           WHERE id = $3 AND user_id = $4`,
          [deltas.nextValue, nextStreak, id, req.user.id]
        );

        const nextProfile = applyProfileProgression(profile, {
          xpDelta: deltas.xpDelta,
          goldDelta: deltas.goldDelta,
          energyDelta: 0,
          completedDelta: 1,
          bestStreak: nextStreak
        });

        await updateProfileWithClient(
          client,
          req.user.id,
          nextProfile
        );

        return {
          feedback: {
            xpDelta: deltas.xpDelta,
            goldDelta: deltas.goldDelta,
            energyDelta: 0,
            leveledUp: nextProfile.leveledUp,
            exhausted: false
          }
        };
      }

      const revertedStreak = task.type === 'daily'
        ? Math.max(0, task.streak - 1)
        : task.streak;

      await client.query(
        `UPDATE tasks
         SET completed = FALSE, streak = $1
         WHERE id = $2 AND user_id = $3`,
        [revertedStreak, id, req.user.id]
      );

      return {
        feedback: {
          xpDelta: 0,
          goldDelta: 0,
          energyDelta: 0,
          leveledUp: false,
          exhausted: false
        }
      };
    });

    const newlyUnlocked = await syncAchievements(req.user.id);

    return res.json({
      feedback: {
        ...result.feedback,
        newlyUnlocked
      },
      ...await getAllState(req.user.id)
    });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ error: error.message });
    }

    return next(error);
  }
});

async function updateProfileWithClient(client, userId, updated) {
  await client.query(
    `UPDATE profile
     SET level = $1,
         xp = $2,
         energy = $3,
         gold = $4,
         title = $5,
         tasks_completed = $6,
         best_streak = $7,
         updated_at = NOW()
     WHERE user_id = $8`,
    [
      updated.level,
      updated.xp,
      updated.energy,
      updated.gold,
      updated.title,
      updated.tasks_completed,
      updated.best_streak,
      userId
    ]
  );
}

/* ---------------- Rewards ---------------- */

app.post('/api/rewards', requireAuth, async (req, res, next) => {
  try {
    const {
      title,
      notes = '',
      cost = 25
    } = req.body ?? {};

    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        error: 'Reward title is required.'
      });
    }

    const safeCost = Math.max(
      1,
      Math.min(10000, Math.round(Number(cost) || 25))
    );

    const result = await db.query(
      `INSERT INTO rewards (
        user_id, title, notes, cost, kind, effect, times_redeemed
      )
      VALUES ($1, $2, $3, $4, 'custom', NULL, 0)
      RETURNING *`,
      [
        req.user.id,
        title.trim(),
        String(notes).trim(),
        safeCost
      ]
    );

    return res.status(201).json({
      reward: result.rows[0]
    });
  } catch (error) {
    return next(error);
  }
});

app.delete('/api/rewards/:id', requireAuth, async (req, res, next) => {
  try {
    const id = validId(req.params.id);

    if (!id) {
      return res.status(400).json({
        error: 'Invalid reward ID.'
      });
    }

    const result = await db.query(
      'SELECT * FROM rewards WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );

    const existing = result.rows[0];

    if (!existing) {
      return res.status(404).json({
        error: 'Reward not found.'
      });
    }

    if (existing.kind === 'system') {
      return res.status(400).json({
        error: 'System rewards cannot be deleted.'
      });
    }

    await db.query(
      'DELETE FROM rewards WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );

    return res.json({ deleted: id });
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rewards/:id/redeem', requireAuth, async (req, res, next) => {
  try {
    const id = validId(req.params.id);

    if (!id) {
      return res.status(400).json({
        error: 'Invalid reward ID.'
      });
    }

    const result = await withTransaction(async (client) => {
      const rewardResult = await client.query(
        `SELECT * FROM rewards
         WHERE id = $1 AND user_id = $2
         FOR UPDATE`,
        [id, req.user.id]
      );

      const reward = rewardResult.rows[0];

      if (!reward) {
        const error = new Error('Reward not found.');
        error.status = 404;
        throw error;
      }

      const profileResult = await client.query(
        'SELECT * FROM profile WHERE user_id = $1 FOR UPDATE',
        [req.user.id]
      );

      const profile = profileResult.rows[0];

      if (!profile) {
        const error = new Error('Profile not found.');
        error.status = 404;
        throw error;
      }

      if (profile.gold < reward.cost) {
        const error = new Error(
          `Not enough Gold! Need ${reward.cost} Gold.`
        );
        error.status = 400;
        throw error;
      }

      let xpDelta = 0;
      let energyDelta = 0;

      if (reward.effect === 'heal_energy_25') {
        energyDelta = 25;
      }

      if (reward.effect === 'full_restore') {
        energyDelta = profile.max_energy;
      }

      if (reward.effect === 'xp_boost_40') {
        xpDelta = 40;
      }

      await client.query(
        `UPDATE rewards
         SET times_redeemed = times_redeemed + 1
         WHERE id = $1 AND user_id = $2`,
        [id, req.user.id]
      );

      const nextProfile = applyProfileProgression(profile, {
        xpDelta,
        goldDelta: -reward.cost,
        energyDelta
      });

      await updateProfileWithClient(
        client,
        req.user.id,
        nextProfile
      );

      return {
        feedback: {
          xpDelta,
          goldDelta: -reward.cost,
          energyDelta,
          leveledUp: nextProfile.leveledUp,
          exhausted: false,
          redeemedTitle: reward.title
        }
      };
    });

    const newlyUnlocked = await syncAchievements(req.user.id);

    return res.json({
      feedback: {
        ...result.feedback,
        newlyUnlocked
      },
      ...await getAllState(req.user.id)
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({
        error: error.message
      });
    }

    return next(error);
  }
});

/* ---------------- Daily Reset ---------------- */

app.post('/api/reset-day', requireAuth, async (req, res, next) => {
  try {
    const feedback = await withTransaction(async (client) => {
      const profileResult = await client.query(
        'SELECT * FROM profile WHERE user_id = $1 FOR UPDATE',
        [req.user.id]
      );

      const profile = profileResult.rows[0];

      if (!profile) {
        const error = new Error('Profile not found.');
        error.status = 404;
        throw error;
      }

      const dailyResult = await client.query(
        `SELECT * FROM tasks
         WHERE user_id = $1 AND type = 'daily'
         FOR UPDATE`,
        [req.user.id]
      );

      let totalEnergyLoss = 0;

      for (const daily of dailyResult.rows) {
        if (!daily.completed && !profile.paused) {
          const multiplier = daily.difficulty === 'hard'
            ? 14
            : daily.difficulty === 'medium'
              ? 10
              : daily.difficulty === 'trivial'
                ? 4
                : 7;

          totalEnergyLoss += multiplier;

          const nextValue = Math.max(
            -12,
            Number((daily.value - 1).toFixed(2))
          );

          await client.query(
            `UPDATE tasks
             SET streak = 0, value = $1
             WHERE id = $2 AND user_id = $3`,
            [nextValue, daily.id, req.user.id]
          );
        } else if (daily.completed) {
          await client.query(
            `UPDATE tasks
             SET completed = FALSE
             WHERE id = $1 AND user_id = $2`,
            [daily.id, req.user.id]
          );
        }
      }

      await client.query(
        `UPDATE tasks
         SET value = GREATEST(-12, value - 0.5)
         WHERE user_id = $1
           AND type = 'todo'
           AND completed = FALSE`,
        [req.user.id]
      );

      const nextProfile = applyProfileProgression(profile, {
        energyDelta: -totalEnergyLoss
      });

      await updateProfileWithClient(
        client,
        req.user.id,
        nextProfile
      );

      return {
        energyDelta: -totalEnergyLoss,
        exhausted: nextProfile.exhausted,
        dayReset: true
      };
    });

    return res.json({
      feedback,
      ...await getAllState(req.user.id)
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({
        error: error.message
      });
    }

    return next(error);
  }
});

/* ---------------- QuestBot AI ---------------- */

const aiRateBuckets = new Map();

function rateLimitAI(req, res, next) {
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 20;

  const timestamps = (aiRateBuckets.get(req.user.id) || [])
    .filter((timestamp) => now - timestamp < windowMs);

  if (timestamps.length >= maxRequests) {
    return res.status(429).json({
      error: 'QuestBot request limit reached (20 requests/minute). Please wait a moment.'
    });
  }

  timestamps.push(now);
  aiRateBuckets.set(req.user.id, timestamps);

  return next();
}

function handleQuestBotError(res, error) {
  if (error instanceof QuestBotError) {
    return res.status(error.status).json({
      error: error.message,
      code: error.code
    });
  }

  console.error('QuestBot unexpected error:', error);

  return res.status(500).json({
    error: 'QuestBot encountered an unexpected error.'
  });
}

app.get('/api/questbot/status', requireAuth, (_req, res) => {
  const { configured, model } = getQuestBotConfig();
  return res.json({ configured, model });
});

app.get('/api/questbot/history', requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT id, role, content, created_at
       FROM questbot_messages
       WHERE user_id = $1
       ORDER BY id ASC`,
      [req.user.id]
    );

    return res.json({
      messages: result.rows
    });
  } catch (error) {
    return next(error);
  }
});

app.delete('/api/questbot/history', requireAuth, async (req, res, next) => {
  try {
    await db.query(
      'DELETE FROM questbot_messages WHERE user_id = $1',
      [req.user.id]
    );

    return res.json({ cleared: true });
  } catch (error) {
    return next(error);
  }
});

app.post('/api/questbot/chat', requireAuth, rateLimitAI, async (req, res) => {
  const { message } = req.body ?? {};
  const cleanMessage = typeof message === 'string'
    ? message.trim()
    : '';

  if (!cleanMessage) {
    return res.status(400).json({
      error: 'Please enter a message for QuestBot.'
    });
  }

  if (cleanMessage.length > 2000) {
    return res.status(400).json({
      error: 'Message is too long (max 2000 characters).'
    });
  }

  try {
    const result = await chatWithQuestBot(
      req.user.id,
      cleanMessage
    );

    return res.json(result);
  } catch (error) {
    return handleQuestBotError(res, error);
  }
});

app.post('/api/questbot/daily-planner', requireAuth, rateLimitAI, async (req, res) => {
  try {
    const plan = await generateDailyPlan(req.user.id);
    return res.json({ plan });
  } catch (error) {
    return handleQuestBotError(res, error);
  }
});

app.post('/api/questbot/smart-quest', requireAuth, rateLimitAI, async (req, res) => {
  const { goal } = req.body ?? {};
  const cleanGoal = typeof goal === 'string'
    ? goal.trim()
    : '';

  if (!cleanGoal || cleanGoal.length < 3) {
    return res.status(400).json({
      error: 'Please enter a goal (at least 3 characters).'
    });
  }

  if (cleanGoal.length > 500) {
    return res.status(400).json({
      error: 'Goal is too long (max 500 characters).'
    });
  }

  try {
    const quest = await generateSmartQuest(
      req.user.id,
      cleanGoal
    );

    return res.json({ quest });
  } catch (error) {
    return handleQuestBotError(res, error);
  }
});

app.post('/api/questbot/progress-analysis', requireAuth, rateLimitAI, async (req, res) => {
  try {
    const report = await analyzeProgress(req.user.id);
    return res.json(report);
  } catch (error) {
    return handleQuestBotError(res, error);
  }
});

app.post('/api/questbot/motivation', requireAuth, rateLimitAI, async (req, res) => {
  try {
    const coaching = await getMotivationCoach(req.user.id);
    return res.json({ coaching });
  } catch (error) {
    return handleQuestBotError(res, error);
  }
});

/* ---------------- Error Handling ---------------- */

app.use((error, _req, res, _next) => {
  console.error('API error:', error);

  if (res.headersSent) return;

  if (error.message === 'Origin not allowed by CORS.') {
    return res.status(403).json({
      error: 'This origin is not allowed to access Questly.'
    });
  }

  return res.status(500).json({
    error: 'An unexpected server error occurred.'
  });
});

/* ---------------- Start Server ---------------- */

async function startServer() {
  try {
    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(`Questly API listening on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start Questly API:', error);
    process.exit(1);
  }
}

startServer();
