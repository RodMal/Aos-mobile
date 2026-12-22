/** "Don't ask again this phase", for a reaction that would come back at the next attack or spell. */
import type { Decision } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { useGameState } from '../game/hooks.js';
import { mayRepeat, mute } from '../game/reactionSkip.js';
import { useUi } from '../game/uiStore.js';

export function MuteButton({ d }: { d: Extract<Decision, { kind: 'reaction' }> }) {
  const state = useGameState();
  if (!mayRepeat(d.trigger)) return null;
  return (
    <button
      className="btn ghost-btn mute-btn"
      data-testid="reaction-mute"
      onClick={() => {
        const ui = useUi.getState();
        ui.setMuted(mute(ui.muted, state, d));
        dispatch({ t: 'pass' });
      }}
    >
      Don&apos;t ask again this phase
    </button>
  );
}
