import { Coins, Sparkles, Trash2 } from 'lucide-react';

export function RewardCard({ reward, gold, onRedeem, onDelete }) {
  const canAfford = gold >= reward.cost;

  return (
    <article className="reward-card">
      <div style={{ minWidth: 0 }}>
        <div className="task-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {reward.kind === 'system' && <Sparkles size={14} color="#c084fc" />}
          <span>{reward.title}</span>
        </div>
        {reward.notes && <div className="task-notes">{reward.notes}</div>}
        {reward.times_redeemed > 0 && (
          <div className="task-meta">
            <span className="pill font-mono">Claimed {reward.times_redeemed}x</span>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          className="reward-redeem font-mono"
          disabled={!canAfford}
          onClick={() => onRedeem(reward.id)}
          title={canAfford ? 'Redeem reward' : `Need ${reward.cost} Gold`}
        >
          <Coins size={14} />
          <span>{reward.cost}</span>
        </button>
        {reward.kind === 'custom' && (
          <button
            type="button"
            className="icon-btn danger"
            aria-label={`Delete ${reward.title}`}
            onClick={() => onDelete(reward.id)}
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </article>
  );
}
