/** What a question in the sheet points out on the board: its units, outlined, framed and tappable. */
import { useEffect, useRef } from 'react';
import type { UnitId } from '../../engine/index.js';
import { useUi } from '../game/uiStore.js';

/** The panel takes its height first: the board keeps clear of it. */
const SETTLE_MS = 60;

/**
 * Outlines `units` and brings them into view when they are not. With `onPick` a tap on one of them
 * on the board answers as its button does; a tap on any other unit shows that unit.
 */
export function useBoardPrompt(units: readonly UnitId[], onPick?: (id: UnitId) => void): void {
  const key = units.join(' ');
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  });
  const picks = !!onPick;
  useEffect(() => {
    const ids = key ? key.split(' ') : [];
    const ui = useUi.getState();
    ui.setFlagged(ids);
    ui.setPromptPick({ candidates: picks ? ids : [], onPick: (id) => pick.current?.(id) });
    const timer = setTimeout(
      () => ui.moveCamera({ kind: 'frame', units: ids, onlyIfHidden: true }),
      SETTLE_MS,
    );
    return () => {
      clearTimeout(timer);
      ui.setFlagged([]);
      ui.setPromptPick(null);
    };
  }, [key, picks]);
}
