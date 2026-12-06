import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { db, seedUserWorkspace } from './db.js';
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
const PORT = process.env.PORT || 4000;
const SESSION_COOKIE = 'questly_sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(cookieParser());

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function createSession(res, userId) {
  const sid = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  db.prepare('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(sid, userId, expiresAt.toISOString(), now.toISOString());

  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    expires: expiresAt,
    path: '/'
  });
}

function getAuthenticatedUser(req) {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (!sid) return null;

  const session = db.prepare(`
    SELECT s.id AS sid, s.expires_at, u.id, u.name, u.email, u.created_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.id = ?
  `).get(sid);

  if (!session) return null;

  if (new Date(session.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
    return null;
  }

  return {
    id: session.id,
    name: session.name,
    email: session.email,
    created_at: session.created_at
  };
}

function requireAuth(req, res, next) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  req.user = user;
  next();
}

function getProfile(userId) {
  const row = db.prepare('SELECT * FROM profile WHERE user_id = ?').get(userId);
  return {
    ...row,
    paused: Boolean(row.paused),
    xp_needed: xpToNextLevel(row.level)
  };
}

function getAllState(userId) {
  const user = db.prepare('SELECT id, name, email, created_at FROM users WHERE id = ?').get(userId);
  const profile = getProfile(userId);
  const tasks = db
    .prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY completed ASC, id DESC')
    .all(userId)
    .map((t) => ({
      ...t,
      completed: Boolean(t.completed)
    }));
  const rewards = db
    .prepare('SELECT * FROM rewards WHERE user_id = ? ORDER BY kind DESC, cost ASC, id DESC')
    .all(userId);
  const achievements = db
    .prepare('SELECT * FROM achievements WHERE user_id = ? ORDER BY unlocked DESC, id ASC')
    .all(userId)
    .map((a) => ({
      ...a,
      id: a.key,
      unlocked: Boolean(a.unlocked)
    }));

  return { user, profile, tasks, rewards, achievements };
}

function syncAchievements(userId) {
  const profile = db.prepare('SELECT * FROM profile WHERE user_id = ?').get(userId);
  const maxDailyStreak = db
    .prepare("SELECT COALESCE(MAX(streak), 0) AS s FROM tasks WHERE user_id = ? AND type = 'daily'")
    .get(userId).s;
  const totalRedeemed = db
    .prepare('SELECT COALESCE(SUM(times_redeemed), 0) AS r FROM rewards WHERE user_id = ?')
    .get(userId).r;

  const progressMap = {
    first_quest: profile.tasks_completed,
    quest_adept: profile.tasks_completed,
    streak_keeper: Math.max(profile.best_streak, maxDailyStreak),
    level_3: profile.level,
    gold_hoarder: profile.gold,
    reward_patron: totalRedeemed
  };

  const newlyUnlocked = [];
  const all = db.prepare('SELECT * FROM achievements WHERE user_id = ?').all(userId);
  const updateStmt = db.prepare(`
    UPDATE achievements
    SET progress = ?, unlocked = ?, unlocked_at = ?
    WHERE user_id = ? AND key = ?
  `);

  const now = new Date().toISOString();
  for (const ach of all) {
    const prog = Math.min(ach.target, progressMap[ach.key] ?? ach.progress);
    const shouldUnlock = ach.unlocked === 1 || prog >= ach.target;
    const unlockedAt = ach.unlocked === 1 ? ach.unlocked_at : (shouldUnlock ? now : null);

    if (ach.unlocked === 0 && shouldUnlock) {
      newlyUnlocked.push({ ...ach, id: ach.key, progress: prog, unlocked: true, unlocked_at: unlockedAt });
    }
    updateStmt.run(prog, shouldUnlock ? 1 : 0, unlockedAt, userId, ach.key);
  }

  return newlyUnlocked;
}

function saveProfile(userId, updated) {
  db.prepare(`
    UPDATE profile
    SET level = ?, xp = ?, energy = ?, gold = ?, title = ?, tasks_completed = ?, best_streak = ?, updated_at = ?
    WHERE user_id = ?
  `).run(
    updated.level,
    updated.xp,
    updated.energy,
    updated.gold,
    updated.title,
    updated.tasks_completed,
    updated.best_streak,
    new Date().toISOString(),
    userId
  );
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'questly-api', timestamp: new Date().toISOString() });
});

/* ---------------- Auth & Account Endpoints ---------------- */

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password, confirmPassword } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (!cleanName || cleanName.length < 2) {
    return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  }
  if (!isValidEmail(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const now = new Date().toISOString();

  const info = db
    .prepare('INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
    .run(cleanName.slice(0, 32), cleanEmail, passwordHash, now);

  const userId = Number(info.lastInsertRowid);
  seedUserWorkspace(userId, cleanName.slice(0, 32), 0);
  createSession(res, userId);

  res.status(201).json(getAllState(userId));
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (!isValidEmail(cleanEmail) || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const matches = await bcrypt.compare(password, user.password_hash);
  if (!matches) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  createSession(res, user.id);
  res.json(getAllState(user.id));
});

app.post('/api/auth/logout', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (sid) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not authenticated.' });
  }
  res.json({ user });
});

app.patch('/api/account', requireAuth, (req, res) => {
  const { name, email } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (!cleanName || cleanName.length < 2) {
    return res.status(400).json({ error: 'Display name must be at least 2 characters.' });
  }
  if (!isValidEmail(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const conflict = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(cleanEmail, req.user.id);
  if (conflict) {
    return res.status(409).json({ error: 'That email is already in use by another account.' });
  }

  const safeName = cleanName.slice(0, 32);
  db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(safeName, cleanEmail, req.user.id);
  db.prepare('UPDATE profile SET name = ?, updated_at = ? WHERE user_id = ?')
    .run(safeName, new Date().toISOString(), req.user.id);

  const updatedUser = db.prepare('SELECT id, name, email, created_at FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: updatedUser, profile: getProfile(req.user.id) });
});

/* ---------------- Protected Workspace Endpoints ---------------- */

app.get('/api/state', requireAuth, (req, res) => {
  res.json(getAllState(req.user.id));
});

app.patch('/api/profile', requireAuth, (req, res) => {
  const { name, paused } = req.body ?? {};
  const current = db.prepare('SELECT * FROM profile WHERE user_id = ?').get(req.user.id);
  const nextName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 32) : current.name;
  const nextPaused = typeof paused === 'boolean' ? (paused ? 1 : 0) : current.paused;

  db.prepare('UPDATE profile SET name = ?, paused = ?, updated_at = ? WHERE user_id = ?')
    .run(nextName, nextPaused, new Date().toISOString(), req.user.id);

  res.json({ profile: getProfile(req.user.id) });
});

app.post('/api/tasks', requireAuth, (req, res) => {
  const { type, title, notes = '', difficulty = 'easy', direction = 'both', due_date = null } = req.body ?? {};
  if (!['habit', 'daily', 'todo'].includes(type)) {
    return res.status(400).json({ error: 'Invalid task type. Must be habit, daily, or todo.' });
  }
  if (typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'Task title is required.' });
  }
  const safeDifficulty = ['trivial', 'easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'easy';
  const safeDirection = ['up', 'down', 'both'].includes(direction) ? direction : 'both';

  const info = db.prepare(`
    INSERT INTO tasks (user_id, type, title, notes, difficulty, direction, value, streak, completed, due_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
  `).run(req.user.id, type, title.trim(), String(notes).trim(), safeDifficulty, safeDirection, due_date || null, new Date().toISOString());

  const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(info.lastInsertRowid, req.user.id);
  res.status(201).json({ task: { ...task, completed: Boolean(task.completed) } });
});

app.patch('/api/tasks/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Task not found.' });
  }

  const { title, notes, difficulty, direction, due_date } = req.body ?? {};
  const nextTitle = typeof title === 'string' && title.trim() ? title.trim() : existing.title;
  const nextNotes = notes !== undefined ? String(notes).trim() : existing.notes;
  const nextDifficulty = ['trivial', 'easy', 'medium', 'hard'].includes(difficulty) ? difficulty : existing.difficulty;
  const nextDirection = ['up', 'down', 'both'].includes(direction) ? direction : existing.direction;
  const nextDue = due_date !== undefined ? (due_date || null) : existing.due_date;

  db.prepare(`
    UPDATE tasks SET title = ?, notes = ?, difficulty = ?, direction = ?, due_date = ? WHERE id = ? AND user_id = ?
  `).run(nextTitle, nextNotes, nextDifficulty, nextDirection, nextDue, id, req.user.id);

  const updated = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, req.user.id);
  res.json({ task: { ...updated, completed: Boolean(updated.completed) } });
});

app.delete('/api/tasks/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(id, req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Task not found.' });
  }
  res.json({ deleted: id });
});

app.post('/api/tasks/:id/score', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found.' });
  }

  const profile = db.prepare('SELECT * FROM profile WHERE user_id = ?').get(req.user.id);
  const { direction = 'up' } = req.body ?? {};

  if (task.type === 'habit') {
    const dir = direction === 'down' ? 'down' : 'up';
    const deltas = calculateScoreDeltas({ task, direction: dir, level: profile.level });
    db.prepare('UPDATE tasks SET value = ? WHERE id = ? AND user_id = ?').run(deltas.nextValue, id, req.user.id);

    const nextProfile = applyProfileProgression(profile, {
      xpDelta: deltas.xpDelta,
      goldDelta: deltas.goldDelta,
      energyDelta: deltas.energyDelta,
      completedDelta: dir === 'up' ? 1 : 0
    });
    saveProfile(req.user.id, nextProfile);
    const newlyUnlocked = syncAchievements(req.user.id);

    return res.json({
      feedback: {
        xpDelta: deltas.xpDelta,
        goldDelta: deltas.goldDelta,
        energyDelta: deltas.energyDelta,
        leveledUp: nextProfile.leveledUp,
        exhausted: nextProfile.exhausted,
        newlyUnlocked
      },
      ...getAllState(req.user.id)
    });
  }

  const nextCompleted = task.completed === 1 ? 0 : 1;
  if (nextCompleted === 1) {
    const deltas = calculateScoreDeltas({ task, direction: 'up', level: profile.level });
    const nextStreak = task.type === 'daily' ? task.streak + 1 : task.streak;
    db.prepare('UPDATE tasks SET completed = 1, value = ?, streak = ? WHERE id = ? AND user_id = ?')
      .run(deltas.nextValue, nextStreak, id, req.user.id);

    const nextProfile = applyProfileProgression(profile, {
      xpDelta: deltas.xpDelta,
      goldDelta: deltas.goldDelta,
      energyDelta: 0,
      completedDelta: 1,
      bestStreak: nextStreak
    });
    saveProfile(req.user.id, nextProfile);
    const newlyUnlocked = syncAchievements(req.user.id);

    return res.json({
      feedback: {
        xpDelta: deltas.xpDelta,
        goldDelta: deltas.goldDelta,
        energyDelta: 0,
        leveledUp: nextProfile.leveledUp,
        exhausted: false,
        newlyUnlocked
      },
      ...getAllState(req.user.id)
    });
  } else {
    const revertedStreak = task.type === 'daily' ? Math.max(0, task.streak - 1) : task.streak;
    db.prepare('UPDATE tasks SET completed = 0, streak = ? WHERE id = ? AND user_id = ?')
      .run(revertedStreak, id, req.user.id);
    return res.json({
      feedback: { xpDelta: 0, goldDelta: 0, energyDelta: 0, leveledUp: false, exhausted: false, newlyUnlocked: [] },
      ...getAllState(req.user.id)
    });
  }
});

app.post('/api/rewards', requireAuth, (req, res) => {
  const { title, notes = '', cost = 25 } = req.body ?? {};
  if (typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'Reward title is required.' });
  }
  const safeCost = Math.max(1, Math.min(10000, Math.round(Number(cost) || 25)));
  const info = db.prepare(`
    INSERT INTO rewards (user_id, title, notes, cost, kind, effect, times_redeemed, created_at)
    VALUES (?, ?, ?, ?, 'custom', NULL, 0, ?)
  `).run(req.user.id, title.trim(), String(notes).trim(), safeCost, new Date().toISOString());

  const reward = db.prepare('SELECT * FROM rewards WHERE id = ? AND user_id = ?').get(info.lastInsertRowid, req.user.id);
  res.status(201).json({ reward });
});

app.delete('/api/rewards/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM rewards WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Reward not found.' });
  }
  if (existing.kind === 'system') {
    return res.status(400).json({ error: 'System rewards cannot be deleted.' });
  }
  db.prepare('DELETE FROM rewards WHERE id = ? AND user_id = ?').run(id, req.user.id);
  res.json({ deleted: id });
});

app.post('/api/rewards/:id/redeem', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const reward = db.prepare('SELECT * FROM rewards WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!reward) {
    return res.status(404).json({ error: 'Reward not found.' });
  }

  const profile = db.prepare('SELECT * FROM profile WHERE user_id = ?').get(req.user.id);
  if (profile.gold < reward.cost) {
    return res.status(400).json({ error: `Not enough Gold! Need ${reward.cost} Gold.` });
  }

  let xpDelta = 0;
  let energyDelta = 0;
  if (reward.effect === 'heal_energy_25') energyDelta = 25;
  if (reward.effect === 'full_restore') energyDelta = profile.max_energy;
  if (reward.effect === 'xp_boost_40') xpDelta = 40;

  db.prepare('UPDATE rewards SET times_redeemed = times_redeemed + 1 WHERE id = ? AND user_id = ?').run(id, req.user.id);

  const nextProfile = applyProfileProgression(profile, {
    xpDelta,
    goldDelta: -reward.cost,
    energyDelta
  });
  saveProfile(req.user.id, nextProfile);
  const newlyUnlocked = syncAchievements(req.user.id);

  res.json({
    feedback: {
      xpDelta,
      goldDelta: -reward.cost,
      energyDelta,
      leveledUp: nextProfile.leveledUp,
      exhausted: false,
      newlyUnlocked,
      redeemedTitle: reward.title
    },
    ...getAllState(req.user.id)
  });
});

app.post('/api/reset-day', requireAuth, (req, res) => {
  const profile = db.prepare('SELECT * FROM profile WHERE user_id = ?').get(req.user.id);
  const dailies = db.prepare("SELECT * FROM tasks WHERE user_id = ? AND type = 'daily'").all(req.user.id);
  let totalEnergyLoss = 0;

  for (const daily of dailies) {
    if (daily.completed === 0 && profile.paused === 0) {
      const mult = daily.difficulty === 'hard' ? 14 : daily.difficulty === 'medium' ? 10 : daily.difficulty === 'trivial' ? 4 : 7;
      totalEnergyLoss += mult;
      const nextVal = Math.max(-12, Number((daily.value - 1).toFixed(2)));
      db.prepare('UPDATE tasks SET streak = 0, value = ? WHERE id = ? AND user_id = ?').run(nextVal, daily.id, req.user.id);
    } else if (daily.completed === 1) {
      db.prepare('UPDATE tasks SET completed = 0 WHERE id = ? AND user_id = ?').run(daily.id, req.user.id);
    }
  }

  db.prepare("UPDATE tasks SET value = MAX(-12, value - 0.5) WHERE user_id = ? AND type = 'todo' AND completed = 0")
    .run(req.user.id);

  const nextProfile = applyProfileProgression(profile, {
    energyDelta: -totalEnergyLoss
  });
  saveProfile(req.user.id, nextProfile);

  res.json({
    feedback: {
      energyDelta: -totalEnergyLoss,
      exhausted: nextProfile.exhausted,
      dayReset: true
    },
    ...getAllState(req.user.id)
  });
});

/* ---------------- QuestBot AI Endpoints ---------------- */

const aiRateBuckets = new Map();
function rateLimitAI(req, res, next) {
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 20;
  const timestamps = (aiRateBuckets.get(req.user.id) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    return res.status(429).json({
      error: 'QuestBot request limit reached (20 requests/minute). Please wait a moment.'
    });
  }
  timestamps.push(now);
  aiRateBuckets.set(req.user.id, timestamps);
  next();
}

function handleQuestBotError(res, err) {
  if (err instanceof QuestBotError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  console.error('QuestBot unexpected error:', err);
  return res.status(500).json({ error: 'QuestBot encountered an unexpected error.' });
}

app.get('/api/questbot/status', requireAuth, (_req, res) => {
  const { configured, model } = getQuestBotConfig();
  res.json({ configured, model });
});

app.get('/api/questbot/history', requireAuth, (req, res) => {
  const messages = db
    .prepare('SELECT id, role, content, created_at FROM questbot_messages WHERE user_id = ? ORDER BY id ASC')
    .all(req.user.id);
  res.json({ messages });
});

app.delete('/api/questbot/history', requireAuth, (req, res) => {
  db.prepare('DELETE FROM questbot_messages WHERE user_id = ?').run(req.user.id);
  res.json({ cleared: true });
});

app.post('/api/questbot/chat', requireAuth, rateLimitAI, async (req, res) => {
  const { message } = req.body ?? {};
  const cleanMsg = typeof message === 'string' ? message.trim() : '';
  if (!cleanMsg) {
    return res.status(400).json({ error: 'Please enter a message for QuestBot.' });
  }
  if (cleanMsg.length > 2000) {
    return res.status(400).json({ error: 'Message is too long (max 2000 characters).' });
  }
  try {
    const result = await chatWithQuestBot(req.user.id, cleanMsg);
    res.json(result);
  } catch (err) {
    handleQuestBotError(res, err);
  }
});

app.post('/api/questbot/daily-planner', requireAuth, rateLimitAI, async (req, res) => {
  try {
    const plan = await generateDailyPlan(req.user.id);
    res.json({ plan });
  } catch (err) {
    handleQuestBotError(res, err);
  }
});

app.post('/api/questbot/smart-quest', requireAuth, rateLimitAI, async (req, res) => {
  const { goal } = req.body ?? {};
  const cleanGoal = typeof goal === 'string' ? goal.trim() : '';
  if (!cleanGoal || cleanGoal.length < 3) {
    return res.status(400).json({ error: 'Please enter a goal (at least 3 characters).' });
  }
  if (cleanGoal.length > 500) {
    return res.status(400).json({ error: 'Goal is too long (max 500 characters).' });
  }
  try {
    const quest = await generateSmartQuest(req.user.id, cleanGoal);
    res.json({ quest });
  } catch (err) {
    handleQuestBotError(res, err);
  }
});

app.post('/api/questbot/progress-analysis', requireAuth, rateLimitAI, async (req, res) => {
  try {
    const report = await analyzeProgress(req.user.id);
    res.json(report);
  } catch (err) {
    handleQuestBotError(res, err);
  }
});

app.post('/api/questbot/motivation', requireAuth, rateLimitAI, async (req, res) => {
  try {
    const coaching = await getMotivationCoach(req.user.id);
    res.json({ coaching });
  } catch (err) {
    handleQuestBotError(res, err);
  }
});

app.listen(PORT, () => {
  console.log(`Questly API listening on http://localhost:${PORT}`);
});
