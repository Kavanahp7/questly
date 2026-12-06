import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  CalendarClock,
  Check,
  HeartHandshake,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-react';
import { api } from '../api.js';

const STARTER_QUESTIONS = [
  'Help me plan my day.',
  'What tasks should I complete first?',
  'Break my biggest goal into smaller quests.',
  'How am I progressing this week?',
  'Give me a productivity tip.'
];

const QUESTBOT_TABS = [
  { id: 'questbot-chat', label: 'QuestBot Chat', icon: Bot },
  { id: 'questbot-planner', label: 'AI Daily Planner', icon: CalendarClock },
  { id: 'questbot-generator', label: 'Smart Quest Gen', icon: Wand2 },
  { id: 'questbot-analyzer', label: 'Progress Analyzer', icon: BarChart3 },
  { id: 'questbot-coach', label: 'Motivation Coach', icon: HeartHandshake }
];

export function QuestBotPanel({ section, onSelectSection, profile, onApproveTasks, pushToast }) {
  const [status, setStatus] = useState({ configured: true, model: 'gemini-2.5-flash' });

  // Chat state
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const chatEndRef = useRef(null);

  // Daily Planner state
  const [plan, setPlan] = useState(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');
  const [approvedSlots, setApprovedSlots] = useState({});

  // Smart Quest Generator state
  const [goalInput, setGoalInput] = useState('');
  const [generatedQuest, setGeneratedQuest] = useState(null);
  const [questLoading, setQuestLoading] = useState(false);
  const [questError, setQuestError] = useState('');
  const [savingQuest, setSavingQuest] = useState(false);

  // Progress Analyzer state
  const [analysisData, setAnalysisData] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState('');

  // Motivation Coach state
  const [coaching, setCoaching] = useState(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState('');

  useEffect(() => {
    api.questbotStatus().then(setStatus).catch(() => {});
    api.questbotHistory().then((res) => setMessages(res.messages || [])).catch(() => {});
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatLoading]);

  const sendChat = async (textOverride) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text || chatLoading) return;
    setChatError('');
    if (!textOverride) setChatInput('');

    const optimisticUser = { id: `tmp-${Date.now()}`, role: 'user', content: text };
    setMessages((prev) => [...prev, optimisticUser]);
    setChatLoading(true);
    try {
      const res = await api.questbotChat(text);
      setMessages(res.messages || []);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setChatError(err.message);
    } finally {
      setChatLoading(false);
    }
  };

  const handleClearChat = async () => {
    try {
      await api.clearQuestbotHistory();
      setMessages([]);
      pushToast('QuestBot conversation cleared');
    } catch (err) {
      setChatError(err.message);
    }
  };

  const handleGeneratePlan = async () => {
    setPlanError('');
    setPlanLoading(true);
    setApprovedSlots({});
    try {
      const res = await api.questbotDailyPlan();
      setPlan(res.plan);
    } catch (err) {
      setPlanError(err.message);
    } finally {
      setPlanLoading(false);
    }
  };

  const handleApproveScheduleItem = async (item, idx) => {
    try {
      await onApproveTasks([
        {
          type: item.taskType === 'daily' ? 'daily' : 'todo',
          title: item.taskTitle,
          notes: item.reason || `Scheduled: ${item.timeBlock}`,
          difficulty: item.difficulty || 'easy'
        }
      ]);
      setApprovedSlots((prev) => ({ ...prev, [idx]: true }));
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleGenerateQuest = async (e) => {
    e.preventDefault();
    if (!goalInput.trim() || questLoading) return;
    setQuestError('');
    setQuestLoading(true);
    try {
      const res = await api.generateSmartQuest ? null : await api.questbotSmartQuest(goalInput.trim());
      setGeneratedQuest(res.quest);
    } catch (err) {
      setQuestError(err.message);
    } finally {
      setQuestLoading(false);
    }
  };

  const updateGeneratedTask = (idx, patch) => {
    setGeneratedQuest((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t, i) => (i === idx ? { ...t, ...patch } : t))
    }));
  };

  const removeGeneratedTask = (idx) => {
    setGeneratedQuest((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((_, i) => i !== idx)
    }));
  };

  const handleApproveGeneratedQuest = async () => {
    if (!generatedQuest?.tasks?.length) return;
    setSavingQuest(true);
    try {
      await onApproveTasks(
        generatedQuest.tasks.map((t) => ({
          type: ['habit', 'daily', 'todo'].includes(t.type) ? t.type : 'todo',
          title: t.title,
          notes: `${generatedQuest.questTitle}: ${t.notes || ''} (~${t.estimatedMinutes || 20}m)`.trim(),
          difficulty: ['trivial', 'easy', 'medium', 'hard'].includes(t.difficulty) ? t.difficulty : 'easy',
          due_date: t.due_date || null
        }))
      );
      setGeneratedQuest(null);
      setGoalInput('');
    } catch (err) {
      setQuestError(err.message);
    } finally {
      setSavingQuest(false);
    }
  };

  const handleAnalyzeProgress = async () => {
    setAnalysisError('');
    setAnalysisLoading(true);
    try {
      const res = await api.questbotProgressAnalysis();
      setAnalysisData(res);
    } catch (err) {
      setAnalysisError(err.message);
    } finally {
      setAnalysisLoading(false);
    }
  };

  const handleLoadCoaching = async () => {
    setCoachError('');
    setCoachLoading(true);
    try {
      const res = await api.questbotMotivation();
      setCoaching(res.coaching);
    } catch (err) {
      setCoachError(err.message);
    } finally {
      setCoachLoading(false);
    }
  };

  return (
    <section aria-label="QuestBot AI Companion">
      <div className="questbot-subnav" role="tablist" aria-label="QuestBot Tools">
        {QUESTBOT_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={section === id}
            className={`questbot-pill-tab ${section === id ? 'active' : ''}`}
            onClick={() => onSelectSection(id)}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {!status.configured && (
        <div className="qb-config-banner" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 4 }}>
            <AlertTriangle size={17} />
            <span>Gemini API Key Required for QuestBot</span>
          </div>
          QuestBot is ready in your backend, but <code>GEMINI_API_KEY</code> is not configured in{' '}
          <code>server/.env</code>. Add your key and restart the backend server to activate AI responses.
        </div>
      )}

      {/* 1. QuestBot Chat */}
      {section === 'questbot-chat' && (
        <div className="qb-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Bot size={22} color="#c084fc" />
              <div>
                <h2 style={{ fontSize: '1.15rem' }}>QuestBot Companion</h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Friendly productivity guidance tailored to {profile.name}
                </div>
              </div>
            </div>
            {messages.length > 0 && (
              <button type="button" className="btn-ghost" onClick={handleClearChat}>
                <Trash2 size={15} />
                <span>Clear Conversation</span>
              </button>
            )}
          </div>

          <div className="qb-chat-window">
            {messages.length === 0 && (
              <div className="qb-bubble assistant">
                Hey {profile.name}! I&apos;m <strong>QuestBot</strong>, your productivity companion. Tell me what
                you&apos;re working on today, or pick a starter prompt below—we&apos;ll take it one realistic step at a time.
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`qb-bubble ${m.role}`}>
                {m.content}
              </div>
            ))}

            {chatLoading && (
              <div className="qb-bubble assistant">
                <span className="qb-typing">
                  <Loader2 size={15} className="spin" /> QuestBot is thinking...
                </span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {chatError && <div className="auth-error">{chatError}</div>}

          <div className="qb-starters">
            {STARTER_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                className="qb-starter-chip"
                onClick={() => sendChat(q)}
                disabled={chatLoading}
              >
                {q}
              </button>
            ))}
          </div>

          <form
            className="qb-chat-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              sendChat();
            }}
          >
            <input
              className="form-input"
              placeholder={`Ask QuestBot anything, ${profile.name}...`}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={chatLoading}
            />
            <button type="submit" className="btn-primary" disabled={chatLoading || !chatInput.trim()}>
              <Send size={16} />
            </button>
          </form>
        </div>
      )}

      {/* 2. AI Daily Planner */}
      {section === 'questbot-planner' && (
        <div className="qb-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <CalendarClock size={20} color="#38bdf8" />
                <span>AI Daily Planner</span>
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Builds a realistic schedule with breaks from your current tasks. Nothing is added until you approve.
              </p>
            </div>
            <button type="button" className="btn-primary" onClick={handleGeneratePlan} disabled={planLoading}>
              {planLoading ? 'Planning...' : plan ? 'Regenerate Plan' : 'Generate Daily Plan'}
            </button>
          </div>

          {planError && <div className="auth-error">{planError}</div>}

          {plan && (
            <>
              <div className="qb-info-card">
                <div className="task-title">{plan.summary}</div>
                {plan.priorityNotes && <div className="task-notes" style={{ marginTop: 6 }}>{plan.priorityNotes}</div>}
              </div>

              <div className="task-list">
                {(plan.schedule || []).map((item, idx) => (
                  <div key={idx} className={`qb-schedule-item ${item.taskType === 'break' ? 'is-break' : ''}`}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="pill due font-mono">{item.timeBlock}</span>
                        <span className="pill">{item.taskType}</span>
                        {item.taskType !== 'break' && <span className="pill">{item.difficulty}</span>}
                      </div>
                      <div className="task-title" style={{ marginTop: 6 }}>{item.taskTitle}</div>
                      <div className="task-notes">{item.reason}</div>
                    </div>

                    {item.taskType !== 'break' && !item.isExistingTask && (
                      <button
                        type="button"
                        className="btn-add"
                        disabled={Boolean(approvedSlots[idx])}
                        onClick={() => handleApproveScheduleItem(item, idx)}
                      >
                        {approvedSlots[idx] ? (
                          <>
                            <Check size={14} /> Added
                          </>
                        ) : (
                          <>
                            <Plus size={14} /> Approve & Add
                          </>
                        )}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. Smart Quest Generator */}
      {section === 'questbot-generator' && (
        <div className="qb-panel">
          <div>
            <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Wand2 size={20} color="#c084fc" />
              <span>Smart Quest Generator</span>
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Enter a goal in plain language. Review and edit every generated task before saving it to Questly.
            </p>
          </div>

          <form onSubmit={handleGenerateQuest} className="qb-chat-input-row">
            <input
              className="form-input"
              placeholder='e.g., "I want to learn React in 30 days"'
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              disabled={questLoading}
            />
            <button type="submit" className="btn-primary" disabled={questLoading || !goalInput.trim()}>
              {questLoading ? 'Forging...' : 'Generate Quest'}
            </button>
          </form>

          {questError && <div className="auth-error">{questError}</div>}

          {generatedQuest && (
            <div className="qb-info-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: '1.05rem', color: 'var(--accent-lavender)' }}>{generatedQuest.questTitle}</h3>
                  <div className="task-notes">{generatedQuest.overview}</div>
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={savingQuest || !generatedQuest.tasks?.length}
                  onClick={handleApproveGeneratedQuest}
                >
                  {savingQuest ? 'Saving...' : `Approve & Save ${generatedQuest.tasks?.length || 0} Tasks`}
                </button>
              </div>

              <div className="task-list">
                {(generatedQuest.tasks || []).map((t, idx) => (
                  <div key={idx} className="qb-schedule-item" style={{ flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <span className="pill font-mono">Step {t.order || idx + 1} • ~{t.estimatedMinutes || 20}m</span>
                      <button type="button" className="icon-btn danger" onClick={() => removeGeneratedTask(idx)} title="Remove task">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <input
                      className="form-input"
                      value={t.title}
                      onChange={(e) => updateGeneratedTask(idx, { title: e.target.value })}
                    />
                    <div style={{ display: 'flex', gap: 8, width: '100%', flexWrap: 'wrap' }}>
                      <select
                        className="form-input"
                        style={{ width: 'auto' }}
                        value={t.type || 'todo'}
                        onChange={(e) => updateGeneratedTask(idx, { type: e.target.value })}
                      >
                        <option value="todo">To-Do</option>
                        <option value="daily">Daily</option>
                        <option value="habit">Habit</option>
                      </select>
                      <select
                        className="form-input"
                        style={{ width: 'auto' }}
                        value={t.difficulty || 'easy'}
                        onChange={(e) => updateGeneratedTask(idx, { difficulty: e.target.value })}
                      >
                        <option value="trivial">Trivial</option>
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                      </select>
                      <input
                        type="date"
                        className="form-input"
                        style={{ width: 'auto' }}
                        value={t.due_date || ''}
                        onChange={(e) => updateGeneratedTask(idx, { due_date: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Progress Analyzer */}
      {section === 'questbot-analyzer' && (
        <div className="qb-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <BarChart3 size={20} color="#34d399" />
                <span>AI Progress Analyzer</span>
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Grounded strictly in your live Questly database stats—never invented numbers.
              </p>
            </div>
            <button type="button" className="btn-primary" onClick={handleAnalyzeProgress} disabled={analysisLoading}>
              {analysisLoading ? 'Analyzing...' : analysisData ? 'Refresh Analysis' : 'Analyze My Progress'}
            </button>
          </div>

          {analysisError && <div className="auth-error">{analysisError}</div>}

          {analysisData && (
            <>
              <div className="qb-info-card">
                <div className="task-title">Weekly Summary</div>
                <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {analysisData.analysis.weeklySummary}
                </p>
              </div>

              <div className="qb-grid-2">
                <div className="qb-info-card">
                  <div className="task-title">Accomplishments</div>
                  <ul>
                    {(analysisData.analysis.accomplishments || []).map((item, i) => <li key={i}>{item}</li>)}
                  </ul>
                </div>
                <div className="qb-info-card">
                  <div className="task-title">Incomplete Goals</div>
                  <ul>
                    {(analysisData.analysis.incompleteGoals || []).map((item, i) => <li key={i}>{item}</li>)}
                  </ul>
                </div>
                <div className="qb-info-card">
                  <div className="task-title">Positive Patterns</div>
                  <ul>
                    {(analysisData.analysis.positivePatterns || []).map((item, i) => <li key={i}>{item}</li>)}
                  </ul>
                </div>
                <div className="qb-info-card">
                  <div className="task-title">Practical Suggestions</div>
                  <ul>
                    {(analysisData.analysis.suggestions || []).map((item, i) => <li key={i}>{item}</li>)}
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 5. Motivation Coach */}
      {section === 'questbot-coach' && (
        <div className="qb-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <HeartHandshake size={20} color="#ec4899" />
                <span>AI Motivation Coach</span>
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Supportive, non-judgmental encouragement and one small achievable next step.
              </p>
            </div>
            <button type="button" className="btn-primary" onClick={handleLoadCoaching} disabled={coachLoading}>
              {coachLoading ? 'Writing...' : coaching ? 'New Encouragement' : 'Get Today’s Boost'}
            </button>
          </div>

          {coachError && <div className="auth-error">{coachError}</div>}

          {coaching && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="qb-info-card" style={{ borderColor: 'var(--border-glow)' }}>
                <div className="task-title" style={{ fontSize: '1.05rem', color: 'var(--accent-lavender)' }}>
                  {coaching.greeting}
                </div>
                <p style={{ margin: '8px 0 0', lineHeight: 1.55, color: 'var(--text-primary)' }}>
                  {coaching.dailyMessage}
                </p>
              </div>

              <div className="qb-grid-2">
                <div className="qb-info-card">
                  <div className="task-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Sparkles size={15} color="#c084fc" /> Milestone Celebration
                  </div>
                  <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {coaching.milestoneHighlight}
                  </p>
                </div>

                <div className="qb-info-card">
                  <div className="task-title">Gentle Perspective</div>
                  <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {coaching.unfinishedEncouragement}
                  </p>
                </div>
              </div>

              {coaching.nextStep && (
                <div className="qb-schedule-item">
                  <div>
                    <span className="pill streak">Tiny Achievable Next Step</span>
                    <div className="task-title" style={{ marginTop: 6 }}>{coaching.nextStep.title}</div>
                    <div className="task-notes">{coaching.nextStep.reason}</div>
                  </div>
                  <button
                    type="button"
                    className="btn-add"
                    onClick={() =>
                      onApproveTasks([
                        {
                          type: 'todo',
                          title: coaching.nextStep.title,
                          notes: coaching.nextStep.reason,
                          difficulty: 'trivial'
                        }
                      ])
                    }
                  >
                    <Plus size={14} /> Add to To-Dos
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
