import { db } from './db.js';
import { xpToNextLevel } from './progression.js';

const GEMINI_TIMEOUT_MS = 25000;

export class QuestBotError extends Error {
  constructor(message, status = 500, code = 'QUESTBOT_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getQuestBotConfig() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim() || 'gemini-2.5-flash';
  return {
    configured: Boolean(apiKey),
    apiKey,
    model
  };
}

/**
 * Builds minimal, sanitized Questly context for the authenticated user.
 * Never includes emails, passwords, session IDs, or secrets.
 */
export function buildUserContext(userId) {
  const profile = db.prepare(`
    SELECT name, title, level, xp, energy, max_energy, gold, tasks_completed, best_streak, paused
    FROM profile WHERE user_id = ?
  `).get(userId);

  if (!profile) {
    throw new QuestBotError('User profile not found.', 404, 'PROFILE_NOT_FOUND');
  }

  const tasks = db.prepare(`
    SELECT id, type, title, notes, difficulty, direction, streak, completed, due_date
    FROM tasks WHERE user_id = ?
    ORDER BY completed ASC, id DESC
    LIMIT 40
  `).all(userId);

  const rewards = db.prepare(`
    SELECT title, cost, kind, times_redeemed
    FROM rewards WHERE user_id = ?
    ORDER BY times_redeemed DESC, cost ASC
    LIMIT 20
  `).all(userId);

  const achievements = db.prepare(`
    SELECT title, progress, target, unlocked
    FROM achievements WHERE user_id = ?
    ORDER BY unlocked DESC, id ASC
  `).all(userId);

  const pendingTasks = tasks.filter((t) => !t.completed);
  const completedTasks = tasks.filter((t) => t.completed);
  const totalRewardsRedeemed = rewards.reduce((sum, r) => sum + (r.times_redeemed || 0), 0);
  const goldSpentEstimate = rewards.reduce((sum, r) => sum + (r.cost * (r.times_redeemed || 0)), 0);

  return {
    adventurer: {
      name: profile.name,
      title: profile.title,
      level: profile.level,
      xp: profile.xp,
      xp_needed: xpToNextLevel(profile.level),
      energy: profile.energy,
      max_energy: profile.max_energy,
      gold: profile.gold,
      tasks_completed: profile.tasks_completed,
      best_streak: profile.best_streak,
      resting_mode: Boolean(profile.paused)
    },
    counts: {
      total_tasks: tasks.length,
      pending_tasks: pendingTasks.length,
      completed_tasks: completedTasks.length,
      habits: tasks.filter((t) => t.type === 'habit').length,
      dailies_pending: pendingTasks.filter((t) => t.type === 'daily').length,
      dailies_completed: completedTasks.filter((t) => t.type === 'daily').length,
      todos_pending: pendingTasks.filter((t) => t.type === 'todo').length,
      todos_completed: completedTasks.filter((t) => t.type === 'todo').length,
      rewards_redeemed: totalRewardsRedeemed,
      gold_spent_on_rewards: goldSpentEstimate,
      achievements_unlocked: achievements.filter((a) => a.unlocked).length,
      achievements_total: achievements.length
    },
    pending_tasks: pendingTasks.map((t) => ({
      type: t.type,
      title: t.title,
      difficulty: t.difficulty,
      streak: t.streak,
      due_date: t.due_date
    })),
    completed_tasks: completedTasks.map((t) => ({
      type: t.type,
      title: t.title,
      difficulty: t.difficulty,
      streak: t.streak
    })),
    achievements: achievements.map((a) => ({
      title: a.title,
      progress: a.progress,
      target: a.target,
      unlocked: Boolean(a.unlocked)
    }))
  };
}

async function callGemini({ systemInstruction, contents, jsonMode = false }) {
  const { configured, apiKey, model } = getQuestBotConfig();
  if (!configured) {
    throw new QuestBotError(
      'QuestBot is not configured yet. Set GEMINI_API_KEY in server/.env to enable AI features.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const body = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: {
        temperature: jsonMode ? 0.5 : 0.7,
        maxOutputTokens: 1400,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {})
      }
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const apiMsg = data?.error?.message || `Gemini API returned status ${res.status}`;
      throw new QuestBotError(`QuestBot AI error: ${apiMsg}`, 502, 'GEMINI_API_ERROR');
    }

    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new QuestBotError('QuestBot received an empty response from Gemini.', 502, 'GEMINI_EMPTY_RESPONSE');
    }

    if (jsonMode) {
      try {
        return JSON.parse(text);
      } catch {
        const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        return JSON.parse(cleaned);
      }
    }

    return text;
  } catch (err) {
    if (err instanceof QuestBotError) throw err;
    if (err.name === 'AbortError') {
      throw new QuestBotError('QuestBot timed out waiting for Gemini. Please try again.', 504, 'GEMINI_TIMEOUT');
    }
    throw new QuestBotError('Unable to reach Gemini API. Please check your connection and try again.', 502, 'GEMINI_NETWORK_ERROR');
  } finally {
    clearTimeout(timeout);
  }
}

export async function chatWithQuestBot(userId, message) {
  const ctx = buildUserContext(userId);
  const history = db.prepare(`
    SELECT role, content FROM questbot_messages
    WHERE user_id = ?
    ORDER BY id DESC
    LIMIT 12
  `).all(userId).reverse();

  const systemInstruction = `You are QuestBot, a friendly, encouraging productivity companion inside Questly (a gamified task and habit app).
Address the user by their name (${ctx.adventurer.name}).
Be practical, natural, supportive, and realistic—never pushy or judgmental.
Only reference tasks, XP, Gold, streaks, and achievements that actually appear in the provided user context. Never invent stats.
Keep responses concise and well-structured.

Current Questly Context (JSON):
${JSON.stringify(ctx)}`;

  const contents = [
    ...history.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    })),
    { role: 'user', parts: [{ text: message }] }
  ];

  const reply = await callGemini({ systemInstruction, contents, jsonMode: false });

  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT INTO questbot_messages (user_id, role, content, created_at) VALUES (?, ?, ?, ?)'
  );
  insert.run(userId, 'user', message, now);
  insert.run(userId, 'assistant', reply, now);

  const messages = db.prepare(`
    SELECT id, role, content, created_at
    FROM questbot_messages
    WHERE user_id = ?
    ORDER BY id ASC
  `).all(userId);

  return { reply, messages };
}

export async function generateDailyPlan(userId) {
  const ctx = buildUserContext(userId);

  const systemInstruction = `You are QuestBot, a friendly productivity planner for ${ctx.adventurer.name}.
Read the user's actual pending and completed tasks, difficulty, and due dates.
Create a realistic daily schedule with breaks, reasonable workload, and clear priority explanations.
Return ONLY valid JSON matching this schema:
{
  "summary": "2-3 sentence friendly overview for ${ctx.adventurer.name}",
  "priorityNotes": "Brief explanation of why top tasks were prioritized",
  "schedule": [
    {
      "timeBlock": "e.g. 09:00 - 09:30",
      "taskTitle": "string",
      "taskType": "habit" | "daily" | "todo" | "break",
      "difficulty": "trivial" | "easy" | "medium" | "hard",
      "reason": "Why this slot & priority",
      "isExistingTask": true | false
    }
  ]
}`;

  const contents = [
    {
      role: 'user',
      parts: [{ text: `Build a realistic daily plan for ${ctx.adventurer.name} from this Questly state:\n${JSON.stringify(ctx)}` }]
    }
  ];

  return callGemini({ systemInstruction, contents, jsonMode: true });
}

export async function generateSmartQuest(userId, goal) {
  const ctx = buildUserContext(userId);
  const today = new Date().toISOString().slice(0, 10);

  const systemInstruction = `You are QuestBot, a smart quest designer helping ${ctx.adventurer.name} break a natural-language goal into actionable Questly tasks.
Today's date is ${today}.
Return ONLY valid JSON matching this schema:
{
  "questTitle": "Inspiring quest title",
  "overview": "1-2 sentence encouraging summary",
  "tasks": [
    {
      "order": 1,
      "title": "Actionable task title",
      "notes": "Short practical guidance",
      "type": "todo" | "daily" | "habit",
      "difficulty": "trivial" | "easy" | "medium" | "hard",
      "estimatedMinutes": 25,
      "due_date": "YYYY-MM-DD"
    }
  ]
}
Generate 4 to 7 realistic, logically sequenced tasks.`;

  const contents = [
    {
      role: 'user',
      parts: [{ text: `Goal from ${ctx.adventurer.name}: "${goal}"` }]
    }
  ];

  return callGemini({ systemInstruction, contents, jsonMode: true });
}

export async function analyzeProgress(userId) {
  const ctx = buildUserContext(userId);

  const systemInstruction = `You are QuestBot, an encouraging progress analyst for ${ctx.adventurer.name}.
CRITICAL: Use ONLY the actual numbers and tasks in the provided Questly JSON. Never invent statistics or claim progress not supported by the data.
Return ONLY valid JSON matching this schema:
{
  "weeklySummary": "2-3 sentence grounded summary",
  "accomplishments": ["string"],
  "incompleteGoals": ["string"],
  "positivePatterns": ["string"],
  "suggestions": ["string"]
}`;

  const contents = [
    {
      role: 'user',
      parts: [{ text: `Analyze ${ctx.adventurer.name}'s actual Questly progress:\n${JSON.stringify(ctx)}` }]
    }
  ];

  const analysis = await callGemini({ systemInstruction, contents, jsonMode: true });
  return {
    metrics: ctx.counts,
    adventurer: ctx.adventurer,
    analysis
  };
}

export async function getMotivationCoach(userId) {
  const ctx = buildUserContext(userId);

  const systemInstruction = `You are QuestBot, a warm, supportive, non-judgmental Motivation Coach for ${ctx.adventurer.name}.
Reference their actual completed quests, pending tasks, streaks, or achievements without inventing anything.
Return ONLY valid JSON matching this schema:
{
  "greeting": "Friendly personal greeting",
  "dailyMessage": "Supportive message celebrating effort and realistic pacing",
  "unfinishedEncouragement": "Gentle, pressure-free perspective on remaining tasks",
  "nextStep": {
    "title": "One small, achievable 5-15 minute next step",
    "reason": "Why this tiny step helps right now"
  },
  "milestoneHighlight": "Celebration of current level, streak, or achievement progress"
}`;

  const contents = [
    {
      role: 'user',
      parts: [{ text: `Create a personalized motivation coaching note for ${ctx.adventurer.name}:\n${JSON.stringify(ctx)}` }]
    }
  ];

  return callGemini({ systemInstruction, contents, jsonMode: true });
}
