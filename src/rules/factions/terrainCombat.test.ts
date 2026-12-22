/**
 * Owner ruling I833: an ability used in the combat phase can pick enemy faction terrain wherever
 * the terrain meets the ability's own limits. One that needs a keyword the terrain lacks, or a
 * unit that charged, cannot. The computer does not spend them on terrain.
 */
import { describe, expect, it } from 'vitest';
import type { FactionSlug } from '../../data/catalog.js';
import { builtInLists, SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { packNpcAction } from '../../engine/extensions.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { unitDistance } from '../../engine/query.js';
import {
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  startGame,
} from '../../engine/test-helpers.js';
import type { ReactionOption } from '../../engine/types.js';

const TERRAIN = '1:terrain';
const SELF = '0:0';

interface Case {
  faction: FactionSlug;
  unit: string;
  ability: string;
  charged?: boolean;
  enhancement?: string;
}
const of = (
  faction: FactionSlug,
  unit: string,
  ability: string,
  extra: Partial<Case> = {},
): Case => ({ faction, unit, ability, ...extra });

const CAN: Case[] = [
  of('blades-of-khorne', 'Khorgorath', 'Horrific Predators'),
  of('blades-of-khorne', 'Skarbrand', 'Roar of Total Rage'),
  of('blades-of-khorne', 'Skullgrinder', 'Bone-crushing Strikes'),
  of('cities-of-sigmar', 'Tahlia Vedra, Lioness of the Parch', 'Paralysing Venom'),
  of('cities-of-sigmar', 'Sorceress', 'Word of Pain'),
  of('cities-of-sigmar', 'War Hydra', 'Six-headed Strike'),
  of('cities-of-sigmar', 'Freeguild Steelhelms', 'Steel of Helm and Heart'),
  of('cities-of-sigmar', 'Jorvan Kreel, Heir of the Kraken', 'Prowling Ash Panther'),
  of('daughters-of-khaine', 'The Shadow Queen', 'Crown of Serpents'),
  of('daughters-of-khaine', "Gryselle's Arenai", 'Acrobatic Bloodshed'),
  of('daughters-of-khaine', 'The Shadeborn', 'Mask of Shadowed Mirrors'),
  of('khazalite-holds', 'Auric Runefather on Magmadroth', 'Raging Inferno'),
  of('khazalite-holds', 'Auric Runesmiter on Magmadroth', 'Lashing Tail'),
  of('khazalite-holds', 'Auric Runeson on Magmadroth', 'Calamitous Crash'),
  of('khazalite-holds', 'Gholems of Gazul', 'Armour-crushing Swings'),
  of('khazalite-holds', 'Gholems of Valaya', 'Shield Strike', { charged: true }),
  of('ogor-mawtribes', 'Huskard on Stonehorn', 'Primal Bellow'),
  of('ogor-mawtribes', 'Huskard on Thundertusk', 'Freezing Aura'),
  of('ogor-mawtribes', 'Thundertusk Beastriders', 'Chilling Onslaught', { charged: true }),
  of('ogor-mawtribes', 'Maulbeast Cavalry', 'Shock and Gore', { charged: true }),
  of('ogor-mawtribes', 'Tyrant on Glutthorn', 'Glutthorn Stampede', { charged: true }),
  of('ogor-mawtribes', 'Morga the Mighty, Overtyrant', 'A Light Snack'),
  of('seraphon', 'Saurus Scar-Veteran on Carnosaur', 'Devour'),
  of('seraphon', 'Skinks', 'Cunning Skirmishers'),
  of('seraphon', 'Stegadon Chief', 'Call of Itzl'),
  of('seraphon', 'Stegadon Chief', 'Thunderous Charge', { charged: true }),
  of('sylvaneth', 'Revenant Seekers', 'Deafening Drone'),
  of('sylvaneth', 'Kurnoth Hunters with Kurnoth Greatswords', 'Crashing Impact', {
    charged: true,
  }),
  of('blades-of-khorne', 'Slaughterpriest', 'Scorpion Tails', { enhancement: 'Scorpion Tails' }),
  of('daughters-of-khaine', 'Slaughter Queen', 'Murderous Duellist', {
    enhancement: 'Murderous Duellist',
  }),
  of('ogor-mawtribes', 'Tyrant', 'The Crusherguts', {
    enhancement: 'The Crusherguts',
    charged: true,
  }),
  of('seraphon', 'Saurus Scar-Veteran on Carnosaur', 'Titanic Slam', {
    enhancement: 'Titanic Slam',
  }),
  of('sylvaneth', 'Arch-Revenant', 'Amberglade Nectar', { enhancement: 'Amberglade Nectar' }),
];

/** These hit every enemy in reach, so the option names no target. */
const HITS_ALL: Case[] = [
  of('cities-of-sigmar', 'Freeguild Marshal on Griffon', 'Piercing Bloodroar'),
  of('cities-of-sigmar', 'Dreadlord on Black Dragon', 'Indiscriminate Slaughter'),
];

const CANNOT: Case[] = [
  of('daughters-of-khaine', 'Blood Sisters', 'Crystal Touch'),
  of('daughters-of-khaine', 'Sisters of Slaughter', 'Dance of Death'),
  of('blades-of-khorne', 'Skulltaker', "Heroes' Bane"),
  of('khazalite-holds', 'Valayan Guardians with Rune Axes and Shields', 'Shield Maidens'),
  of('ogor-mawtribes', 'Hunters with Sabrefangs', 'Ferocious Sabrefangs'),
  of('sylvaneth', 'Kurnoth Hunters with Kurnoth Scythes', 'Tanglethorn Thicket'),
  of('sylvaneth', 'Treelord', 'Strangling Grasp'),
];

/** The unit within 1" of the enemy Wyldwood at the start of the combat phase, nothing else near. */
function standoff(c: Case) {
  const base = builtInLists().find((l) => l.faction === c.faction)!;
  const list: ArmyList = {
    ...base,
    units: [
      {
        name: c.unit,
        regiment: 0,
        general: true,
        ...(c.enhancement ? { enhancements: [c.enhancement] } : {}),
      },
    ],
  };
  const scenario = createScenario([list, SYLVANETH_LORDS_OF_THE_CLAN]);
  const engine = createEngine(scenario);
  const s = editable(startGame(engine, 1));
  keepOnly(s, [SELF, TERRAIN, '1:0']);
  placeUnit(scenario, s, TERRAIN, 44, 22);
  placeUnit(scenario, s, SELF, 24, 22);
  placeUnit(scenario, s, '1:0', 4, 40);
  for (let i = 0; i < 6; i++) {
    const gap = unitDistance(scenario, s.units[SELF]!, s.units[TERRAIN]!);
    for (const m of s.units[TERRAIN]!.models) m.x -= gap - 0.5;
  }
  s.active = 0;
  s.phase = 'combat';
  s.stack = [];
  s.units[SELF]!.charged = Boolean(c.charged);
  const state = enterCombat(engine, s);
  const d = engine.decision(state);
  const options: ReactionOption[] = d?.kind === 'reaction' && d.player === 0 ? d.options : [];
  return { engine, state, option: options.find((o) => o.name?.startsWith(c.ability)) };
}

const npcTarget = (engine: ReturnType<typeof createEngine>, state: GameState) => {
  const a = packNpcAction(engine, state);
  return a?.t === 'ability' ? (a.target ?? null) : null;
};

describe('combat phase abilities and enemy faction terrain (owner, I833)', () => {
  for (const c of CAN) {
    it(`${c.ability} (${c.unit}) can pick it`, () => {
      const { engine, state, option } = standoff(c);
      expect(option?.targets).toContain(TERRAIN);
      const used = engine.apply(state, {
        t: 'ability',
        unit: SELF,
        abilityId: option!.abilityId!,
        target: TERRAIN,
      }).state;
      expect(used.units[TERRAIN]!.status).toBe('battlefield');
      if (c.ability !== 'Crashing Impact') expect(npcTarget(engine, state)).not.toBe(TERRAIN);
    });
  }
  for (const c of HITS_ALL) {
    it(`${c.ability} (${c.unit}) hits it`, () => {
      const { engine, state, option } = standoff(c);
      const use = { t: 'ability', unit: SELF, abilityId: option!.abilityId! } as const;
      const name = state.units[TERRAIN]!.name;
      const rolled = engine
        .apply(state, use)
        .events.some((e) => e.t === 'roll' && e.label.includes(name));
      expect(rolled).toBe(true);
    });
  }
  for (const c of CANNOT) {
    it(`${c.ability} (${c.unit}) cannot: its own limits rule the terrain out`, () => {
      expect(standoff(c).option?.targets ?? []).not.toContain(TERRAIN);
    });
  }
});
