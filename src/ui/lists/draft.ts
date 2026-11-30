/**
 * Editing an army list in the builder (L3). Pure: every edit returns a new list. Units stay in
 * regiment order; a regiment's first unit is its leader, and regiment 0's leader is the general.
 */
import { factionLabel, factionOf, TACTIC_CARDS, type FactionSlug } from '../../data/catalog.js';
import type { ArmyList, ArmyListUnit } from '../../data/lists.js';
import { factionTerrainOf } from '../../rules/army/legality.js';

export function blankList(faction: FactionSlug, id: string): ArmyList {
  const f = factionOf(faction);
  const terrain = factionTerrainOf(faction);
  const spell = f.lores.find((l) => l.kind === 'spell');
  return {
    id,
    title: `${factionLabel(faction)} – new list`,
    faction,
    formation: f.battleFormations[0]!.name,
    ...(spell ? { spellLore: spell.name } : {}),
    tacticCards: [TACTIC_CARDS[0]!.name, TACTIC_CARDS[1]!.name],
    units: [],
    ...(terrain ? { factionTerrain: terrain.name } : {}),
  };
}

/** The regiment numbers in use, always including 0 (the general's). */
export function regimentNumbers(list: ArmyList): number[] {
  return [...new Set([0, ...list.units.map((u) => u.regiment)])].sort((a, b) => a - b);
}

/** Indices in `list.units` of one regiment's units, leader first. */
export function regimentUnits(list: ArmyList, regiment: number): number[] {
  return list.units.flatMap((u, i) => (u.regiment === regiment ? [i] : []));
}

const sorted = (units: ArmyListUnit[]): ArmyListUnit[] =>
  units
    .map((u, i) => ({ u, i }))
    .sort((a, b) => a.u.regiment - b.u.regiment || a.i - b.i)
    .map(({ u }) => u);

const withUnits = (list: ArmyList, units: ArmyListUnit[]): ArmyList => ({
  ...list,
  units: sorted(units),
});

/** Makes `name` the regiment's leader (the general for regiment 0); its other units stay. */
export function setLeader(list: ArmyList, regiment: number, name: string): ArmyList {
  const leader: ArmyListUnit = { name, regiment, ...(regiment === 0 ? { general: true } : {}) };
  const first = list.units.findIndex((u) => u.regiment === regiment);
  const units = list.units.map((u) => ({ ...u }));
  if (first >= 0) units[first] = leader;
  else units.push(leader);
  // Put the leader first in its regiment.
  const rest = units.filter((u) => u !== leader);
  const at = rest.findIndex((u) => u.regiment >= regiment);
  rest.splice(at < 0 ? rest.length : at, 0, leader);
  return withUnits(list, rest);
}

export function addUnit(list: ArmyList, regiment: number, name: string): ArmyList {
  return withUnits(list, [...list.units, { name, regiment }]);
}

/** A new regiment led by this hero. */
export function addRegiment(list: ArmyList, leader: string): ArmyList {
  const next = Math.max(0, ...list.units.map((u) => u.regiment)) + 1;
  return withUnits(list, [...list.units, { name: leader, regiment: next }]);
}

/**
 * Removes a unit. Removing a leader removes its regiment; later regiments move up one (the
 * general's regiment keeps number 0).
 */
export function removeUnit(list: ArmyList, index: number): ArmyList {
  const unit = list.units[index]!;
  const leads = list.units.findIndex((u) => u.regiment === unit.regiment) === index;
  if (!leads)
    return withUnits(
      list,
      list.units.filter((_, i) => i !== index),
    );
  const r = unit.regiment;
  const units = list.units
    .filter((u) => u.regiment !== r)
    .map((u) => (r > 0 && u.regiment > r ? { ...u, regiment: u.regiment - 1 } : u));
  return withUnits(list, units);
}

export function setReinforced(list: ArmyList, index: number, reinforced: boolean): ArmyList {
  return withUnits(
    list,
    list.units.map((u, i) => {
      if (i !== index) return u;
      const { reinforced: _r, ...rest } = u;
      return reinforced ? { ...rest, reinforced: true } : rest;
    }),
  );
}

/** Sets the unit's enhancement from one table (null: none from that table). */
export function setEnhancement(
  list: ArmyList,
  index: number,
  tableId: string,
  name: string | null,
): ArmyList {
  const table = factionOf(list.faction).enhancements.find((t) => t.id === tableId);
  const inTable = new Set(table?.options.map((o) => o.name) ?? []);
  return withUnits(
    list,
    list.units.map((u, i) => {
      if (i !== index) return u;
      const { enhancements: _e, ...rest } = u;
      const kept = (u.enhancements ?? []).filter((e) => !inTable.has(e));
      const next = name ? [...kept, name] : kept;
      return next.length > 0 ? { ...rest, enhancements: next } : rest;
    }),
  );
}
