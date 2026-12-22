/**
 * The latest rolls and actions, in a strip of their own that never moves or disappears; tapping
 * it opens the full battle log. The newest line comes first.
 */
import { useMemo } from 'react';
import { useGame } from '../game/instance.js';
import { latestLines } from '../game/store.js';
import { useUi } from '../game/uiStore.js';

const LINES = 3;

export function LatestActions() {
  const session = useGame((s) => s.session);
  const lines = useMemo(() => latestLines(session, LINES), [session]);
  return (
    <button
      className="latest"
      data-testid="latest-actions"
      aria-label="Latest actions"
      onClick={() => useUi.getState().openDrawer('log')}
    >
      <span className="latest-lines" role="status">
        {lines.length === 0 && (
          <span className="latest-line muted">Rolls and actions show here.</span>
        )}
        {lines.map((l, i) => (
          <span key={`${session.history.length}:${i}`} className={`latest-line ${l.kind}`}>
            {l.short ?? l.text}
          </span>
        ))}
      </span>
    </button>
  );
}
