import type { Ability, Faction } from './schema/index.js';

/**
 * The December 2026 battlescroll's new rule text (GW "Rules Updates, December 2026"), laid over
 * the BSData-derived faction files like the prices in `pointsUpdate.ts` (RULES-DECISIONS I1250), so
 * that the app shows the rule it plays. It is text only: behaviour is in `src/rules`. Each entry
 * holds the text it replaces: `rulesUpdate.test.ts` fails once a data refresh brings the new text,
 * and the entry can be dropped.
 */
export interface RulesChange {
  id: string;
  name: string;
  field: 'declare' | 'effect';
  was: string;
  text: string;
}

const SILVER_TOWERS = {
  name: 'Masters of the Silver Towers',
  field: 'effect' as const,
  was: 'Enemy units cannot end a charge move within 1/2" of a friendly **Argent Shard** that is wholly within 12" of this unit and was set up on the battlefield in the same turn.',
  text: "Any number of friendly **Argent Shards** can use the 'Sorcerous Duplication' ability in the same phase.",
};

export const RULES_UPDATE: readonly RulesChange[] = [
  {
    id: 'eb4f-7ba2-6a2d-988d',
    name: "Grub's Up, Mateys!",
    field: 'declare',
    was: "Pick each friendly **^^Ogor Mawtribes^^** unit that has used the 'Eat 'Em Alive' ability this battle to be the targets.",
    text: "Pick each friendly **^^Ogor Mawtribes^^** unit that has used the 'Eat 'Em Alive' ability this turn to be the targets.",
  },
  // The Gaunt Summoner on foot and on Disc.
  { id: '52ed-0540-9465-91c0', ...SILVER_TOWERS },
  { id: '65d7-7943-73eb-eff1', ...SILVER_TOWERS },
];

const BY_ID = new Map(RULES_UPDATE.map((c) => [c.id, c]));

function reworded(ability: Ability): Ability {
  const change = BY_ID.get(ability.id);
  if (!change) return ability;
  return {
    ...ability,
    [change.field]: change.text,
    ...(change.field === 'effect' ? { effectPlain: change.text.replace(/\*\*|\^\^/g, '') } : {}),
  };
}

/** The faction with this battlescroll's rule text; the input is not changed. */
export function withRulesUpdate(faction: Faction): Faction {
  return {
    ...faction,
    warscrolls: faction.warscrolls.map((w) =>
      w.abilities.some((a) => BY_ID.has(a.id)) ? { ...w, abilities: w.abilities.map(reworded) } : w,
    ),
    battleFormations: faction.battleFormations.map((f) =>
      f.abilities.some((a) => BY_ID.has(a.id)) ? { ...f, abilities: f.abilities.map(reworded) } : f,
    ),
  };
}
