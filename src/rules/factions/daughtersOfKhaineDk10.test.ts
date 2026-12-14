import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import { castingBonusOf, forcedFightTarget, unitGrants } from '../../engine/abilities/effects.js';
import { usedWeapon, weaponTargets } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { allocateDamage } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  startGame,
} from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import {
  BLOODY_HANDED_ID,
  CRIMSON_DRAUGHT_ID,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DARKLING_ELIXIR_ID,
  DOK_PACK_ID,
  FINAL_FRENZY_ID,
  HERETICS_BANE_ID,
  HONOURED_AMONG_SECTS_ID,
  LOYAL_UNTO_DEATH_ID,
  MURDEROUS_DUELLIST_ID,
  SHADOW_BLOODED_ID,
} from './daughtersOfKhaine.js';

/** The Coven of Blood list in another formation, with these enhancements. */
function list(formation: string, hag: string, slaughter: string, gladiatrix?: string): ArmyList {
  return {
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
    id: `dok-${formation}`,
    formation,
    units: DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units.map((u) =>
      u.name === 'Hag Queen'
        ? { ...u, enhancements: [hag] }
        : u.name === 'Slaughter Queen'
          ? { ...u, enhancements: [slaughter] }
          : u.name === 'High Gladiatrix' && gladiatrix
            ? { ...u, enhancements: [gladiatrix] }
            : u,
    ),
  };
}

function setup(army: ArmyList) {
  const scenario = createScenario([army, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    Object.assign(s.players[0].ext![DOK_PACK_ID]!, { anointed: [], blessings: [], loyal: [] });
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.name === name)!;
  return { scenario, engine, fresh, ctxOf, named };
}

const rolled = (label: string, pass: (d: number[]) => boolean) => (r: { events: GameEvent[] }) =>
  r.events.some((x) => x.t === 'roll' && x.label.startsWith(label) && pass(x.dice));

describe('Formations, heroic traits and artefacts (DK10)', () => {
  const devotees = setup(list('Frenzied Devotees', 'Honoured Among Sects', 'Crimson Draught'));
  const murderers = setup(list('Cold-Hearted Murderers', 'Murderous Duellist', 'Darkling Elixir'));
  const ritualists = setup(
    list('Fervent Ritualists', 'Shadow-Blooded', 'Witchbrew', 'Loyal Unto Death'),
  );

  it(`Heretic's Bane (${HERETICS_BANE_ID}): at the start of the enemy turn, -1 to an enemy Wizard's casting for each 3+`, () => {
    const { engine, fresh, ctxOf, named, scenario } = devotees;
    const s = fresh();
    s.active = 1;
    s.stack = [];
    for (const o of s.objectives) o.controller = null;
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(engine.decision(s)?.kind).not.toBe('packChoice');
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 0;
    EXT.startOfTurn!(ctxOf(s), 0);
    const seer = named(s, 'Skink Starseer');
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'hereticsBane' });
    const r = engine.apply(s, { t: 'choose', value: seer.id });
    const roll = r.events.find((x) => x.t === 'roll' && x.label === "Heretic's Bane");
    expect(roll?.t === 'roll' && roll.dice.length).toBe(2);
    const n = roll?.t === 'roll' ? roll.dice.filter((d) => d >= 3).length : -1;
    expect(castingBonusOf(scenario, r.state, named(r.state, 'Skink Starseer'))).toBe(-n);
    // Once per turn.
    EXT.startOfTurn!(ctxOf(r.state), 0);
    expect(engine.decision(r.state)?.kind).not.toBe('packChoice');
  });

  it(`Honoured Among Sects (${HONOURED_AMONG_SECTS_ID}): an anointed bearer has every blessing`, () => {
    const { fresh, named, scenario } = devotees;
    const s = fresh();
    const hag = named(s, 'Hag Queen');
    expect(unitGrants(scenario, s, hag).moveBonus ?? 0).toBe(0);
    (s.players[0].ext![DOK_PACK_ID] as { anointed: string[] }).anointed = [hag.id];
    const g = unitGrants(scenario, s, hag);
    expect(g.moveBonus).toBe(3);
    expect(g.retreatAndCharge).toBe(true);
    // Only the bearer.
    expect(unitGrants(scenario, s, named(s, 'Slaughter Queen')).moveBonus ?? 0).toBe(0);
  });

  it(`Crimson Draught (${CRIMSON_DRAUGHT_ID}): the bearer re-rolls charge rolls`, () => {
    const { fresh, named, scenario } = devotees;
    const s = fresh();
    expect(unitGrants(scenario, s, named(s, 'Slaughter Queen')).chargeReroll).toBe(
      'Crimson Draught',
    );
  });

  it(`Bloody-Handed Worshippers (${BLOODY_HANDED_ID}): a unit near the anointed fights right after it, with Crit (Auto-wound) or Crit (Mortal)`, () => {
    const { engine, fresh, ctxOf, named, scenario } = murderers;
    const s = fresh();
    const hag = named(s, 'Hag Queen');
    const sisters = named(s, 'Blood Sisters');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [hag.id, sisters.id, krox.id]);
    placeUnit(scenario, s, hag.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 26);
    placeUnit(scenario, s, krox.id, 24, 22);
    const c = editable(enterCombat(engine, s));
    c.stack = [];
    const h = named(c, 'Hag Queen');
    const sis = named(c, 'Blood Sisters');
    expect(unitDistance(scenario, h, sis)).toBeLessThanOrEqual(3);
    sis.charged = true;
    (c.players[0].ext![DOK_PACK_ID] as { anointed: string[] }).anointed = [h.id];
    // The Hag Queen is picked to fight: its fight waits on the stack.
    h.fought = true;
    c.stack = [{ t: 'targets', unit: h.id, mode: 'fight' }];
    EXT.afterActionChoices!(ctxOf(c), 0);
    expect(engine.decision(c)).toMatchObject({ kind: 'packChoice', key: 'worshippers' });
    const picked = editable(engine.apply(c, { t: 'choose', value: sis.id }).state);
    // Then the Hag Queen's own fight is resolved.
    expect(picked.stack.at(-1)).toMatchObject({ t: 'targets', unit: h.id });
    expect(named(picked, 'Blood Sisters').fought).toBe(false);
    picked.stack = [];
    EXT.afterActionChoices!(ctxOf(picked), 0);
    const after = named(picked, 'Blood Sisters');
    expect(after.fought).toBe(true);
    expect(picked.stack.at(-1)).toMatchObject({ t: 'place', reason: 'pileIn', unit: after.id });
    // The Heartshard Glaive has Crit (Mortal) already, so it gains Crit (Auto-wound).
    const glaive = profileOf(scenario, after).weapons.find((w) => w.kind === 'melee')!;
    const kinds = usedWeapon(scenario, picked, after, glaive).abilities.map((a) => a.t);
    expect(kinds).toContain('critAutoWound');
    // Asked once per fight.
    EXT.afterActionChoices!(ctxOf(picked), 0);
    expect(picked.stack.at(-1)).toMatchObject({ t: 'place', reason: 'pileIn' });
  });

  it(`Murderous Duellist (${MURDEROUS_DUELLIST_ID}): on 2D6 at least its Control, a 1-model enemy must attack the bearer`, () => {
    const { engine, fresh, named, scenario } = murderers;
    const s = fresh();
    const hag = named(s, 'Hag Queen');
    const seer = named(s, 'Skink Starseer');
    const sisters = named(s, 'Blood Sisters');
    keepOnly(s, [hag.id, seer.id, sisters.id]);
    placeUnit(scenario, s, hag.id, 20, 22);
    placeUnit(scenario, s, seer.id, 22.5, 22);
    placeUnit(scenario, s, sisters.id, 25, 22);
    const c = enterCombat(engine, s);
    const control = profileOf(scenario, seer).control;
    const use = {
      t: 'ability' as const,
      unit: hag.id,
      abilityId: MURDEROUS_DUELLIST_ID,
      target: seer.id,
    };
    expect(engine.decision(c)).toMatchObject({
      kind: 'reaction',
      options: expect.arrayContaining([
        expect.objectContaining({ abilityId: MURDEROUS_DUELLIST_ID, targets: [seer.id] }),
      ]),
    });
    if (control > 2) {
      const miss = applyUntil(
        engine,
        c,
        use,
        rolled('Murderous Duellist', (d) => d[0]! + d[1]! < control),
      );
      expect(forcedFightTarget(scenario, miss.state, named(miss.state, seer.name))).toBeUndefined();
    }
    const hit = applyUntil(
      engine,
      c,
      use,
      rolled('Murderous Duellist', (d) => d[0]! + d[1]! >= control),
    );
    const s2 = hit.state;
    expect(forcedFightTarget(scenario, s2, named(s2, seer.name))).toBe(hag.id);
    for (const w of weaponTargets(scenario, s2, named(s2, seer.name), 'fight')) {
      expect(w.targets.map((t) => t.unit)).toEqual([hag.id]);
    }
  });

  it(`Darkling Elixir (${DARKLING_ELIXIR_ID}): at the end of your turn, a unit in combat Retreats on a 3+`, () => {
    const { engine, fresh, ctxOf, named, scenario } = murderers;
    const s = fresh();
    const queen = named(s, 'Slaughter Queen');
    const sisters = named(s, 'Blood Sisters');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [queen.id, sisters.id, krox.id]);
    placeUnit(scenario, s, queen.id, 20, 30);
    placeUnit(scenario, s, sisters.id, 20, 24);
    placeUnit(scenario, s, krox.id, 24, 24);
    s.active = 0;
    s.stack = [];
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'darkling' });
    const use = { t: 'choose' as const, value: sisters.id };
    const fail = applyUntil(
      engine,
      s,
      use,
      rolled('Darkling Elixir', (d) => d[0]! < 3),
    );
    expect(fail.state.stack.at(-1)).not.toMatchObject({ t: 'place', reason: 'retreat' });
    const pass = applyUntil(
      engine,
      s,
      use,
      rolled('Darkling Elixir', (d) => d[0]! >= 3),
    );
    expect(pass.state.stack.at(-1)).toMatchObject({
      t: 'place',
      reason: 'retreat',
      unit: sisters.id,
    });
  });

  it(`Final Frenzy (${FINAL_FRENZY_ID}): at the end of a turn, units on objectives get slain models back`, () => {
    const { fresh, ctxOf, named, scenario } = ritualists;
    const s = fresh();
    const sisters = named(s, 'Blood Sisters');
    keepOnly(s, [sisters.id]);
    const o = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, sisters.id, o.x, o.y);
    sisters.models[sisters.models.length - 1]!.alive = false;
    sisters.models[sisters.models.length - 2]!.alive = false;
    const alive = () => sisters.models.filter((m) => m.alive).length;
    const before = alive();
    s.stack = [];
    const events: GameEvent[] = [];
    EXT.turnEndChoices!(ctxOf(s, events), 0);
    expect(alive()).toBeGreaterThan(before);
    expect(events.some((e) => e.t === 'note' && e.text.startsWith('Final Frenzy'))).toBe(true);
    // Once per turn.
    sisters.models[sisters.models.length - 1]!.alive = false;
    const again = alive();
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(alive()).toBe(again);
  });

  it(`Shadow-Blooded (${SHADOW_BLOODED_ID}): Daughters of Khaine units wholly within 12" redeploy at least 4"`, () => {
    const { fresh, named, scenario } = ritualists;
    const s = fresh();
    const hag = named(s, 'Hag Queen');
    const sisters = named(s, 'Blood Sisters');
    placeUnit(scenario, s, hag.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 26);
    expect(unitGrants(scenario, s, sisters).redeployMinimum).toBe(4);
    placeUnit(scenario, s, sisters.id, 20, 50);
    expect(unitGrants(scenario, s, sisters).redeployMinimum).toBeUndefined();
  });

  it(`Loyal Unto Death (${LOYAL_UNTO_DEATH_ID}): the guard dies in the Hero's place, which heals D3`, () => {
    const { engine, fresh, ctxOf, named, scenario } = ritualists;
    const s = fresh();
    s.round = 1;
    s.stack = [];
    const glad = named(s, 'High Gladiatrix');
    const queen = named(s, 'Slaughter Queen');
    EXT.startOfRound!(ctxOf(s), 0);
    // Answer Anointed Ritualist, then Loyal Unto Death.
    let t = engine.apply(s, { t: 'choose', value: '' }).state;
    expect(engine.decision(t)).toMatchObject({ kind: 'packChoice', key: 'loyal' });
    t = editable(engine.apply(t, { t: 'choose', value: queen.id }).state);
    placeUnit(scenario, t, queen.id, 20, 22);
    placeUnit(scenario, t, named(t, glad.name).id, 22, 22);
    const q = named(t, queen.name);
    const health = profileOf(scenario, q).health;
    allocateDamage(ctxOf(t), q, health + 5, 'test');
    expect(q.status).toBe('battlefield');
    expect(q.damage).toBeLessThan(health);
    expect(named(t, glad.name).status).toBe('destroyed');
    // Only once: the guard has gone.
    allocateDamage(ctxOf(t), q, health + 5, 'test');
    expect(q.status).toBe('destroyed');
  });
});
