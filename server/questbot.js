
import 'dotenv/config';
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
  const model = (
    process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
  ).trim() || 'gemini-3.5-flash-lite';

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
export async function buildUserContext(userId) {
  const [profileResult, taskResult, rewardResult, achievementResult] =
    await Promise.all([
      db.query(
        `SELECT name, title, level, xp, energy, max_energy, gold,
                tasks_completed, best_streak, paused
         FROM profile
         WHERE user_id = $1`,
        [userId]
      ),

      db.query(
        `SELECT id, type, title, notes, difficulty, direction,
                streak, completed, due_date
         FROM tasks
         WHERE user_id = $1
         ORDER BY completed ASC, id DESC
         LIMIT 40`,
        [userId]
      ),

      db.query(
        `SELECT title, cost, kind, times_redeemed
         FROM rewards
         WHERE user_id = $1
         ORDER BY times_redeemed DESC, cost ASC
         LIMIT 20`,
        [userId]
      ),

      db.query(
        `SELECT title, progress, target, unlocked
         FROM achievements
         WHERE user_id = $1
         ORDER BY unlocked DESC, id ASC`,
        [userId]
      )
    ]);

  const profile = profileResult.rows[0];

  if (!profile) {
    throw new QuestBotError(
      'User profile not found.',
      404,
      'PROFILE_NOT_FOUND'
    );
  }

  const tasks = taskResult.rows;
  const rewards = rewardResult.rows;
  const achievements = achievementResult.rows;

  const pendingTasks = tasks.filter((task) => !task.completed);
  const completedTasks = tasks.filter((task) => task.completed);

  const totalRewardsRedeemed = rewards.reduce(
    (sum, reward) => sum + Number(reward.times_redeemed || 0),
    0
  );

  const goldSpentEstimate = rewards.reduce(
    (sum, reward) =>
      sum + Number(reward.cost) * Number(reward.times_redeemed || 0),
    0
  );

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
      habits: tasks.filter((task) => task.type === 'habit').length,
      dailies_pending: pendingTasks.filter(
        (task) => task.type === 'daily'
      ).length,
      dailies_completed: completedTasks.filter(
        (task) => task.type === 'daily'
      ).length,
      todos_pending: pendingTasks.filter(
        (task) => task.type === 'todo'
      ).length,
      todos_completed: completedTasks.filter(
        (task) => task.type === 'todo'
      ).length,
      rewards_redeemed: totalRewardsRedeemed,
      gold_spent_on_rewards: goldSpentEstimate,
      achievements_unlocked: achievements.filter(
        (achievement) => achievement.unlocked
      ).length,
      achievements_total: achievements.length
    },

    pending_tasks: pendingTasks.map((task) => ({
      type: task.type,
      title: task.title,
      difficulty: task.difficulty,
      streak: task.streak,
      due_date: task.due_date
    })),

    completed_tasks: completedTasks.map((task) => ({
      type: task.type,
      title: task.title,
      difficulty: task.difficulty,
      streak: task.streak
    })),

    achievements: achievements.map((achievement) => ({
      title: achievement.title,
      progress: achievement.progress,
      target: achievement.target,
      unlocked: Boolean(achievement.unlocked)
    }))
  };
}

async function callGemini({
  systemInstruction,
  contents,
  jsonMode = false
}) {
  const { configured, apiKey, model } = getQuestBotConfig();

  if (!configured) {
    throw new QuestBotError(
      'QuestBot is not configured yet. Set GEMINI_API_KEY in server/.env to enable AI features.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const endpoint =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    GEMINI_TIMEOUT_MS
  );

  try {
    const body = {
      systemInstruction: {
        parts: [{ text: systemInstruction }]
      },
      contents,
      generationConfig: {
        temperature: jsonMode ? 0.5 : 0.7,
        maxOutputTokens: 1400,
        ...(jsonMode
          ? { responseMimeType: 'application/json' }
          : {})
      }
    };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const apiMessage =
        data?.error?.message ||
        `Gemini API returned status ${response.status}`;

      throw new QuestBotError(
        `QuestBot AI error: ${apiMessage}`,
        502,
        'GEMINI_API_ERROR'
      );
    }

    const responseText = data?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('')
      .trim();

    if (!responseText) {
      throw new QuestBotError(
        'QuestBot received an empty response from Gemini.',
        502,
        'GEMINI_EMPTY_RESPONSE'
      );
    }

    if (jsonMode) {
      try {
        return JSON.parse(responseText);
      } catch {
        const cleaned = responseText
          .replace(/^```json\s*/i, '')
          .replace(/```$/i, '')
          .trim();

        try {
          return JSON.parse(cleaned);
        } catch {
          throw new QuestBotError(
            'QuestBot returned an invalid JSON response. Please try again.',
            502,
            'GEMINI_INVALID_JSON'
          );
        }
      }
    }

    return responseText;
  } catch (error) {
    if (error instanceof QuestBotError) {
      throw error;
    }

    if (error.name === 'AbortError') {
      throw new QuestBotError(
        'QuestBot timed out waiting for Gemini. Please try again.',
        504,
        'GEMINI_TIMEOUT'
      );
    }

    throw new QuestBotError(
      'Unable to reach Gemini API. Please check your connection and try again.',
      502,
      'GEMINI_NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timeout);
  }
}

/* ---------------- Chat ---------------- */

export async function chatWithQuestBot(userId, message) {
  const ctx = await buildUserContext(userId);

  const historyResult = await db.query(
    `SELECT role, content
     FROM questbot_messages
     WHERE user_id = $1
     ORDER BY id DESC
     LIMIT 12`,
    [userId]
  );

  const history = historyResult.rows.reverse();

  const systemInstruction = `You are QuestBot, a friendly, encouraging productivity companion inside Questly (a gamified task and habit app).
Address the user by their name (${ctx.adventurer.name}).
Be practical, natural, supportive, and realistic—never pushy or judgmental.
Only reference tasks, XP, Gold, streaks, and achievements that actually appear in the provided user context. Never invent stats.
Keep responses concise and well-structured.

Current Questly Context (JSON):
${JSON.stringify(ctx)}`;

  const contents = [
    ...history.map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }]
    })),
    {
      role: 'user',
      parts: [{ text: message }]
    }
  ];

  const reply = await callGemini({
    systemInstruction,
    contents,
    jsonMode: false
  });

  const client = await db.connect();

  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO questbot_messages (user_id, role, content)
       VALUES ($1, $2, $3), ($1, $4, $5)`,
      [userId, 'user', message, 'assistant', reply]
    );

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  const messagesResult = await db.query(
    `SELECT id, role, content, created_at
     FROM questbot_messages
     WHERE user_id = $1
     ORDER BY id ASC`,
    [userId]
  );

  return {
    reply,
    messages: messagesResult.rows
  };
}

/* ---------------- Daily Planner ---------------- */

export async function generateDailyPlan(userId) {
  const ctx = await buildUserContext(userId);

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
      parts: [{
        text: `Build a realistic daily plan for ${ctx.adventurer.name} from this Questly state:\n${JSON.stringify(ctx)}`
      }]
    }
  ];

  return callGemini({
    systemInstruction,
    contents,
    jsonMode: true
  });
}

/* ---------------- Smart Quest Generator ---------------- */

export async function generateSmartQuest(userId, goal) {
  const ctx = await buildUserContext(userId);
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
      parts: [{
        text: `Goal from ${ctx.adventurer.name}: "${goal}"`
      }]
    }
  ];

  return callGemini({
    systemInstruction,
    contents,
    jsonMode: true
  });
}

/* ---------------- Progress Analysis ---------------- */

export async function analyzeProgress(userId) {
  const ctx = await buildUserContext(userId);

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
      parts: [{
        text: `Analyze ${ctx.adventurer.name}'s actual Questly progress:\n${JSON.stringify(ctx)}`
      }]
    }
  ];

  const analysis = await callGemini({
    systemInstruction,
    contents,
    jsonMode: true
  });

  return {
    metrics: ctx.counts,
    adventurer: ctx.adventurer,
    analysis
  };
}

/* ---------------- Motivation Coach ---------------- */

export async function getMotivationCoach(userId) {
  const ctx = await buildUserContext(userId);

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
      parts: [{
        text: `Create a personalized motivation coaching note for ${ctx.adventurer.name}:\n${JSON.stringify(ctx)}`
      }]
    }
  ];

  return callGemini({
    systemInstruction,
    contents,
    jsonMode: true
  });
}
