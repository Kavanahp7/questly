
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }

  return data;
}

export const api = {
  getMe: () => request('/auth/me'),

  register: (payload) => request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload)
  }),

  login: (payload) => request('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload)
  }),

  logout: () => request('/auth/logout', {
    method: 'POST'
  }),

  updateAccount: (payload) => request('/account', {
    method: 'PATCH',
    body: JSON.stringify(payload)
  }),

  getState: () => request('/state'),

  updateProfile: (payload) => request('/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload)
  }),

  createTask: (payload) => request('/tasks', {
    method: 'POST',
    body: JSON.stringify(payload)
  }),

  updateTask: (id, payload) => request(`/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  }),

  deleteTask: (id) => request(`/tasks/${id}`, {
    method: 'DELETE'
  }),

  scoreTask: (id, direction = 'up') => request(`/tasks/${id}/score`, {
    method: 'POST',
    body: JSON.stringify({ direction })
  }),

  createReward: (payload) => request('/rewards', {
    method: 'POST',
    body: JSON.stringify(payload)
  }),

  deleteReward: (id) => request(`/rewards/${id}`, {
    method: 'DELETE'
  }),

  redeemReward: (id) => request(`/rewards/${id}/redeem`, {
    method: 'POST'
  }),

  resetDay: () => request('/reset-day', {
    method: 'POST'
  }),

  questbotStatus: () => request('/questbot/status'),

  questbotHistory: () => request('/questbot/history'),

  clearQuestbotHistory: () => request('/questbot/history', {
    method: 'DELETE'
  }),

  questbotChat: (message) => request('/questbot/chat', {
    method: 'POST',
    body: JSON.stringify({ message })
  }),

  questbotDailyPlan: () => request('/questbot/daily-planner', {
    method: 'POST'
  }),

  questbotSmartQuest: (goal) => request('/questbot/smart-quest', {
    method: 'POST',
    body: JSON.stringify({ goal })
  }),

  questbotProgressAnalysis: () => request('/questbot/progress-analysis', {
    method: 'POST'
  }),

  questbotMotivation: () => request('/questbot/motivation', {
    method: 'POST'
  })
};
