/** The battle log as a text file: to keep, to share, or to attach to a bug report. */
import { battlefieldFor } from '../../data/battlefield.js';
import { factionLabel } from '../../data/catalog.js';
import type { Session } from './session.js';
import { buildLog } from './store.js';

/** The whole log in plain text, oldest first, with the armies and the score at the top. Pure. */
export function logText(session: Session): string {
  const { lists, state, humanPlayer: human } = session;
  const enemy = human === 0 ? 1 : 0;
  const side = (p: 0 | 1) =>
    `${p === human ? 'You' : 'Computer'}: ${lists[p].title} (${factionLabel(lists[p].faction)}), ${state.players[p].vp} VP`;
  const result =
    state.status !== 'ended'
      ? `Battle round ${state.round}, not finished`
      : state.winner === 'draw'
        ? 'A draw'
        : state.winner === human
          ? 'Victory'
          : 'Defeat';
  const lines = [
    `Battleplan: ${battlefieldFor(session.battleplan).name}`,
    side(human),
    side(enemy),
    `Result: ${result}`,
    `Seed: ${session.seed}`,
  ];
  for (const e of buildLog(session)) {
    if (e.kind === 'heading') lines.push('', `== ${e.text} ==`);
    else {
      lines.push(e.text);
      for (const d of e.detail ?? []) lines.push(`    ${d}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/** Hands the log over: the share sheet on a phone that can share files, else a download. */
export async function exportLog(session: Session): Promise<'shared' | 'saved' | 'cancelled'> {
  const name = `battle-log-${session.battleplan}-${session.seed}.txt`;
  const file = new File([logText(session)], name, { type: 'text/plain' });
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (coarse && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Battle log' });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      // Sharing was refused: save the file instead.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
