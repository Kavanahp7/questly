import { Check, Minus, Pencil, Plus, Trash2 } from 'lucide-react';

function toneColor(value) {
  if (value <= -3) return '#fb7185'; // Overdue / neglected crimson
  if (value < 0) return '#f59e0b';   // Warning amber
  if (value >= 3) return '#38bdf8';  // Strong streak cyan
  return '#a855f7';                  // Default neon violet
}

export function TaskCard({ task, onScore, onEdit, onDelete }) {
  const tone = toneColor(task.value);

  return (
    <article
      className={`task-card ${task.completed ? 'completed' : ''}`}
      style={{ '--task-tone': tone }}
    >
      {task.type === 'habit' ? (
        <div className="habit-controls">
          {(task.direction === 'up' || task.direction === 'both') && (
            <button
              type="button"
              className="score-btn up"
              aria-label={`Positive habit ${task.title}`}
              onClick={() => onScore(task.id, 'up')}
            >
              <Plus size={15} />
            </button>
          )}
          {(task.direction === 'down' || task.direction === 'both') && (
            <button
              type="button"
              className="score-btn down"
              aria-label={`Negative habit ${task.title}`}
              onClick={() => onScore(task.id, 'down')}
            >
              <Minus size={15} />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          className={`check-btn ${task.completed ? 'checked' : ''}`}
          aria-label={`Toggle ${task.title}`}
          onClick={() => onScore(task.id, 'up')}
        >
          {task.completed && <Check size={15} strokeWidth={3} />}
        </button>
      )}

      <div className="task-body">
        <div className="task-title">{task.title}</div>
        {task.notes && <div className="task-notes">{task.notes}</div>}
        <div className="task-meta">
          <span className="pill">{task.difficulty}</span>
          {task.type === 'daily' && task.streak > 0 && (
            <span className="pill streak font-mono">{task.streak}d streak</span>
          )}
          {task.due_date && <span className="pill due font-mono">Due {task.due_date}</span>}
        </div>
      </div>

      <div className="task-actions">
        <button
          type="button"
          className="icon-btn"
          aria-label={`Edit ${task.title}`}
          onClick={() => onEdit(task)}
        >
          <Pencil size={14} />
        </button>
        <button
          type="button"
          className="icon-btn danger"
          aria-label={`Delete ${task.title}`}
          onClick={() => onDelete(task.id)}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </article>
  );
}
