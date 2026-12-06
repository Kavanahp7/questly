import { useEffect, useState } from 'react';
import { CalendarCheck, CheckSquare, Gift, Plus, Repeat } from 'lucide-react';
import { api } from './api.js';
import { Sidebar } from './components/Sidebar.jsx';
import { HeroProfile } from './components/HeroProfile.jsx';
import { TaskCard } from './components/TaskCard.jsx';
import { RewardCard } from './components/RewardCard.jsx';
import { AchievementsPanel } from './components/AchievementsPanel.jsx';
import { TaskModal } from './components/TaskModal.jsx';
import { AuthPage } from './components/AuthPage.jsx';
import { ProfileMenu } from './components/ProfileMenu.jsx';
import { AccountModal } from './components/AccountModal.jsx';
import { LogoutConfirmModal } from './components/LogoutConfirmModal.jsx';
import { QuestBotPanel } from './components/QuestBotPanel.jsx';

export default function App() {
  const [state, setState] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeSection, setActiveSection] = useState('dashboard');
  const [modalState, setModalState] = useState(null);
  const [accountModalTab, setAccountModalTab] = useState(null); // null | 'account' | 'settings'
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [error, setError] = useState(null);

  const pushToast = (text) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  const loadState = async () => {
    try {
      const data = await api.getState();
      setState(data);
      setError(null);
    } catch (err) {
      if (err.status === 401) {
        setState(null);
        setError(null);
      } else {
        setError(err.message);
      }
    } finally {
      setAuthChecked(true);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  const handleFeedback = (fb) => {
    if (!fb) return;
    const parts = [];
    if (fb.xpDelta > 0) parts.push(`+${fb.xpDelta} XP`);
    if (fb.goldDelta > 0) parts.push(`+${fb.goldDelta} Gold`);
    if (fb.goldDelta < 0) parts.push(`${fb.goldDelta} Gold`);
    if (fb.energyDelta > 0) parts.push(`+${fb.energyDelta} Energy`);
    if (fb.energyDelta < 0) parts.push(`${fb.energyDelta} Energy`);
    if (parts.length > 0) pushToast(parts.join('  •  '));
    if (fb.leveledUp) pushToast('Level Up! Full Energy restored!');
    if (fb.exhausted) pushToast('Energy depleted! Recovered at a small cost.');
    if (fb.dayReset) pushToast('New Day started — Dailies refreshed!');
    if (Array.isArray(fb.newlyUnlocked)) {
      fb.newlyUnlocked.forEach((ach) => pushToast(`Achievement Unlocked: ${ach.title}!`));
    }
  };

  const handleScore = async (taskId, direction) => {
    try {
      const res = await api.scoreTask(taskId, direction);
      setState({
        user: res.user,
        profile: res.profile,
        tasks: res.tasks,
        rewards: res.rewards,
        achievements: res.achievements
      });
      handleFeedback(res.feedback);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleDeleteTask = async (taskId) => {
    try {
      await api.deleteTask(taskId);
      await loadState();
      pushToast('Task removed');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleSaveModal = async (payload) => {
    try {
      if (modalState.mode === 'reward') {
        await api.createReward(payload);
        pushToast('Custom reward added');
      } else if (modalState.item) {
        await api.updateTask(modalState.item.id, payload);
        pushToast('Quest updated');
      } else {
        await api.createTask(payload);
        pushToast('New quest added');
      }
      setModalState(null);
      await loadState();
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleRedeemReward = async (rewardId) => {
    try {
      const res = await api.redeemReward(rewardId);
      setState({
        user: res.user,
        profile: res.profile,
        tasks: res.tasks,
        rewards: res.rewards,
        achievements: res.achievements
      });
      handleFeedback(res.feedback);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleDeleteReward = async (rewardId) => {
    try {
      await api.deleteReward(rewardId);
      await loadState();
      pushToast('Reward removed');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleTogglePause = async () => {
    if (!state) return;
    try {
      const res = await api.updateProfile({ paused: !state.profile.paused });
      setState((prev) => ({ ...prev, profile: res.profile }));
      pushToast(res.profile.paused ? 'Dailies paused — no damage on reset' : 'Dailies resumed');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleResetDay = async () => {
    try {
      const res = await api.resetDay();
      setState({
        user: res.user,
        profile: res.profile,
        tasks: res.tasks,
        rewards: res.rewards,
        achievements: res.achievements
      });
      handleFeedback(res.feedback);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleSaveAccount = async (payload) => {
    const res = await api.updateAccount(payload);
    setState((prev) => ({
      ...prev,
      user: res.user,
      profile: res.profile
    }));
    pushToast('Account details updated');
  };

  const handleConfirmLogout = async () => {
    try {
      await api.logout();
    } finally {
      setShowLogoutConfirm(false);
      setAccountModalTab(null);
      setActiveSection('dashboard');
      setState(null);
    }
  };

  const handleApproveQuestBotTasks = async (tasksToCreate) => {
    for (const t of tasksToCreate) {
      await api.createTask(t);
    }
    await loadState();
    pushToast(`Added ${tasksToCreate.length} quest${tasksToCreate.length === 1 ? '' : 's'} to your board!`);
  };

  if (error) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <h2>Unable to connect to Questly API</h2>
        <p style={{ color: 'var(--text-muted)' }}>{error}</p>
        <button type="button" className="btn-primary" onClick={loadState}>
          Retry Connection
        </button>
      </div>
    );
  }

  if (!authChecked) {
    return (
      <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)' }}>
        Summoning Questly Realm...
      </div>
    );
  }

  if (!state) {
    return (
      <>
        <AuthPage
          onAuthenticated={(data) => {
            setState(data);
            setActiveSection('dashboard');
          }}
        />
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="toast-item">
              {t.text}
            </div>
          ))}
        </div>
      </>
    );
  }

  const habits = state.tasks.filter((t) => t.type === 'habit');
  const dailies = state.tasks.filter((t) => t.type === 'daily');
  const todos = state.tasks.filter((t) => t.type === 'todo');

  const counts = {
    habit: habits.length,
    daily: dailies.filter((d) => !d.completed).length,
    todo: todos.filter((t) => !t.completed).length,
    rewards: state.rewards.length,
    achievements: `${state.achievements.filter((a) => a.unlocked).length}/${state.achievements.length}`
  };

  const showSection = (id) => activeSection === 'dashboard' || activeSection === id;
  const isQuestBotSection = activeSection.startsWith('questbot-');

  return (
    <div className="app-shell">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        counts={counts}
        paused={state.profile.paused}
        onTogglePause={handleTogglePause}
        onResetDay={handleResetDay}
      />

      <main className="main-content">
        <ProfileMenu
          user={state.user}
          onOpenAccount={() => setAccountModalTab('account')}
          onOpenSettings={() => setAccountModalTab('settings')}
          onRequestLogout={() => setShowLogoutConfirm(true)}
        />

        <HeroProfile profile={state.profile} />

        {isQuestBotSection && (
          <QuestBotPanel
            section={activeSection}
            onSelectSection={setActiveSection}
            profile={state.profile}
            onApproveTasks={handleApproveQuestBotTasks}
            pushToast={pushToast}
          />
        )}

        {!isQuestBotSection && activeSection !== 'achievements' && (
          <section className={`board-grid ${activeSection !== 'dashboard' ? 'single-view' : ''}`}>
            {showSection('habit') && (
              <div className="column-card">
                <div className="column-header">
                  <div className="column-title-wrap">
                    <Repeat size={18} color="#c084fc" />
                    <h2 className="column-title">Habits</h2>
                  </div>
                  <button
                    type="button"
                    className="btn-add"
                    onClick={() => setModalState({ mode: 'task', taskType: 'habit' })}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
                <div className="task-list">
                  {habits.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onScore={handleScore}
                      onEdit={(item) => setModalState({ mode: 'task', taskType: 'habit', item })}
                      onDelete={handleDeleteTask}
                    />
                  ))}
                  {habits.length === 0 && (
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No habits yet. Add one!</p>
                  )}
                </div>
              </div>
            )}

            {showSection('daily') && (
              <div className="column-card">
                <div className="column-header">
                  <div className="column-title-wrap">
                    <CalendarCheck size={18} color="#38bdf8" />
                    <h2 className="column-title">Dailies</h2>
                  </div>
                  <button
                    type="button"
                    className="btn-add"
                    onClick={() => setModalState({ mode: 'task', taskType: 'daily' })}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
                <div className="task-list">
                  {dailies.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onScore={handleScore}
                      onEdit={(item) => setModalState({ mode: 'task', taskType: 'daily', item })}
                      onDelete={handleDeleteTask}
                    />
                  ))}
                  {dailies.length === 0 && (
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No dailies yet. Add one!</p>
                  )}
                </div>
              </div>
            )}

            {showSection('todo') && (
              <div className="column-card">
                <div className="column-header">
                  <div className="column-title-wrap">
                    <CheckSquare size={18} color="#34d399" />
                    <h2 className="column-title">To-Dos</h2>
                  </div>
                  <button
                    type="button"
                    className="btn-add"
                    onClick={() => setModalState({ mode: 'task', taskType: 'todo' })}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
                <div className="task-list">
                  {todos.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onScore={handleScore}
                      onEdit={(item) => setModalState({ mode: 'task', taskType: 'todo', item })}
                      onDelete={handleDeleteTask}
                    />
                  ))}
                  {todos.length === 0 && (
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>All To-Dos cleared!</p>
                  )}
                </div>
              </div>
            )}

            {showSection('rewards') && (
              <div className="column-card">
                <div className="column-header">
                  <div className="column-title-wrap">
                    <Gift size={18} color="#fbbf24" />
                    <h2 className="column-title">Rewards</h2>
                  </div>
                  <button
                    type="button"
                    className="btn-add"
                    onClick={() => setModalState({ mode: 'reward' })}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
                <div className="task-list">
                  {state.rewards.map((reward) => (
                    <RewardCard
                      key={reward.id}
                      reward={reward}
                      gold={state.profile.gold}
                      onRedeem={handleRedeemReward}
                      onDelete={handleDeleteReward}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {(activeSection === 'dashboard' || activeSection === 'achievements') && (
          <AchievementsPanel achievements={state.achievements} />
        )}
      </main>

      {modalState && (
        <TaskModal
          modalState={modalState}
          onClose={() => setModalState(null)}
          onSave={handleSaveModal}
        />
      )}

      {accountModalTab && (
        <AccountModal
          initialTab={accountModalTab}
          user={state.user}
          paused={state.profile.paused}
          onTogglePause={handleTogglePause}
          onSaveAccount={handleSaveAccount}
          onClose={() => setAccountModalTab(null)}
        />
      )}

      {showLogoutConfirm && (
        <LogoutConfirmModal
          onConfirm={handleConfirmLogout}
          onCancel={() => setShowLogoutConfirm(false)}
        />
      )}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast-item">
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
