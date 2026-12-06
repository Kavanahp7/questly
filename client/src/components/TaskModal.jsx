import { useState } from 'react';
import { X } from 'lucide-react';

export function TaskModal({ modalState, onClose, onSave }) {
  const isReward = modalState.mode === 'reward';
  const existing = modalState.item || null;

  const [title, setTitle] = useState(existing?.title || '');
  const [notes, setNotes] = useState(existing?.notes || '');
  const [difficulty, setDifficulty] = useState(existing?.difficulty || 'easy');
  const [direction, setDirection] = useState(existing?.direction || 'both');
  const [dueDate, setDueDate] = useState(existing?.due_date || '');
  const [cost, setCost] = useState(existing?.cost || 25);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (isReward) {
      onSave({ title, notes, cost: Number(cost) || 25 });
    } else {
      onSave({
        type: modalState.taskType,
        title,
        notes,
        difficulty,
        direction,
        due_date: dueDate || null
      });
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: '1.15rem' }}>
            {existing ? 'Edit' : 'New'}{' '}
            {isReward
              ? 'Custom Reward'
              : modalState.taskType === 'habit'
                ? 'Habit'
                : modalState.taskType === 'daily'
                  ? 'Daily'
                  : 'To-Do'}
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="q-title">Title</label>
            <input
              id="q-title"
              className="form-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isReward ? 'e.g., 30 mins gaming break' : 'e.g., 20-minute focus sprint'}
              autoFocus
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="q-notes">Notes (optional)</label>
            <textarea
              id="q-notes"
              className="form-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add helpful context or details..."
            />
          </div>

          {isReward ? (
            <div className="form-group">
              <label htmlFor="q-cost">Gold Cost</label>
              <input
                id="q-cost"
                type="number"
                min={1}
                max={10000}
                className="form-input"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="form-group">
                <label htmlFor="q-diff">Difficulty (XP & Gold Multiplier)</label>
                <select
                  id="q-diff"
                  className="form-input"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                >
                  <option value="trivial">Trivial (0.6x)</option>
                  <option value="easy">Easy (1.0x)</option>
                  <option value="medium">Medium (1.5x)</option>
                  <option value="hard">Hard (2.2x)</option>
                </select>
              </div>

              {modalState.taskType === 'habit' && (
                <div className="form-group">
                  <label htmlFor="q-dir">Habit Polarity</label>
                  <select
                    id="q-dir"
                    className="form-input"
                    value={direction}
                    onChange={(e) => setDirection(e.target.value)}
                  >
                    <option value="both">Positive & Negative (+ / -)</option>
                    <option value="up">Positive Only (+)</option>
                    <option value="down">Negative Only (-)</option>
                  </select>
                </div>
              )}

              {modalState.taskType === 'todo' && (
                <div className="form-group">
                  <label htmlFor="q-due">Due Date (optional)</label>
                  <input
                    id="q-due"
                    type="date"
                    className="form-input"
                    value={dueDate || ''}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
              )}
            </>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {existing ? 'Save Changes' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
