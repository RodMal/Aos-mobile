/** A battleplan's scoring and twist, on the battleplan drawer and in the new-game form. */
import type { BattleplanId } from '../../data/battlefield.js';
import { BATTLEPLAN_TEXT } from './battleplanText.js';

export function BattleplanRules({ id }: { id: BattleplanId }) {
  const { scoring, twists } = BATTLEPLAN_TEXT[id];
  return (
    <div className="battleplan-rules" data-testid="battleplan-rules">
      <h3>Scoring, at the end of each of your turns</h3>
      <ul>
        {scoring.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <h3>Twist</h3>
      {twists.map((t) => (
        <p key={t.name}>
          <strong>{t.name}</strong> <span className="muted">({t.when})</span>
          <br />
          {t.text}
        </p>
      ))}
      <p className="muted small">Battle tactics score on top of this.</p>
    </div>
  );
}
