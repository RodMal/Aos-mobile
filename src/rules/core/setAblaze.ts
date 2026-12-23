/**
 * Set Ablaze, the ability of the Scorched Earth battle tactic card: asked at the end of the
 * player's turn, after their other end-of-turn abilities and before tactics are scored.
 */
import type { Ctx } from '../../engine/ctx.js';
import { illegal } from '../../engine/ctx.js';
import { pushPackChoice, registerExtension } from '../../engine/extensions.js';
import type { PlayerId, Scenario } from '../../engine/types.js';
import {
  ABLAZE_UNITS,
  ablazeOf,
  ablazeOptions,
  ablazeUnits,
  bestAblaze,
  hasScorchedEarth,
} from './tactics/scorchedEarth.js';

export const TACTICS_PACK_ID = 'battle-tactics';
export const SET_ABLAZE_KEY = 'setAblaze';

const words = (id: string): string =>
  id
    .split('-')
    .map((w) => (w === 'of' || w === 'the' ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');

/** What a terrain feature or an objective is called in the question and the log. */
export function burnableName(scenario: Scenario, id: string): string {
  const feature = scenario.battlefield.terrain.find((t) => t.id === id);
  if (feature) return feature.name;
  const kind = scenario.battlefield.objectives.find((o) => o.id === id)?.kind;
  return `${words(kind ?? id)} (objective)`;
}

export function askSetAblaze(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!hasScorchedEarth(scenario, player)) return;
  const options = ablazeOptions(scenario, s, player);
  if (options.length === 0) return;
  const best = bestAblaze(options);
  pushPackChoice(ctx, {
    packId: TACTICS_PACK_ID,
    player,
    key: SET_ABLAZE_KEY,
    title: 'Set Ablaze',
    prompt: `Pick up to ${best.length} to set ablaze for the rest of the battle, each by a different unit that has not attacked this turn.`,
    options: options.map((o) => ({
      id: o.id,
      label: burnableName(scenario, o.id),
      detail: `${o.outside ? 'Outside' : 'In'} your territory, by ${o.units.map((u) => u.name).join(' or ')}`,
    })),
    min: 0,
    max: Math.min(ABLAZE_UNITS, best.length),
    defaults: best.map((o) => o.id),
  });
}

registerExtension({
  packId: TACTICS_PACK_ID,
  factions: [],
  onChoice(ctx, frame, ids) {
    if (frame.key !== SET_ABLAZE_KEY || ids.length === 0) return;
    const { scenario, s } = ctx;
    const { player } = frame;
    const options = ablazeOptions(scenario, s, player);
    const units = ablazeUnits(options.filter((o) => ids.includes(o.id)));
    if (!units) {
      illegal('Set Ablaze: each needs a unit of its own, and only 1 of them set up this turn.');
    }
    s.players[player].ablaze = [...ablazeOf(s, player), ...ids];
    for (const id of ids) {
      const by = s.units[units[id]!]!.name;
      ctx.events.push({
        t: 'note',
        text: `Scorched Earth: ${by} set ${burnableName(scenario, id)} ablaze.`,
      });
    }
  },
});
