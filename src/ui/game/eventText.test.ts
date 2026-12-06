import { describe, expect, it } from 'vitest';
import {
  eventLine,
  objectiveLabel,
  reactionText,
  toastLine,
  triggerUnit,
  type LogContext,
} from './eventText.js';

const ctx: LogContext = {
  unitName: (id) => ({ a: 'Dryads', b: 'Saurus Warriors', k: 'Belthanos' })[id] ?? id,
  playerName: (p) => (p === 0 ? 'Sylvaneth' : 'Seraphon'),
  weaponName: (_a, w) => (w === 'w1' ? 'Kurnoth Scythe' : w),
  objectiveName: objectiveLabel,
};

describe('eventLine', () => {
  it('describes moves with the distance in inches', () => {
    expect(
      eventLine({ t: 'moved', unit: 'a', kind: 'normal', dice: [], distance: 5.234 }, ctx)?.text,
    ).toBe('Dryads moved 5.2"');
    expect(
      eventLine({ t: 'moved', unit: 'a', kind: 'run', dice: [4], distance: 9 }, ctx)?.text,
    ).toBe('Dryads ran 9" (rolled 4)');
  });

  it('summarises attacks and keeps the dice for the detail view', () => {
    const line = eventLine(
      {
        t: 'attacks',
        attacker: 'k',
        target: 'b',
        weapon: 'w1',
        mode: 'fight',
        attacks: 12,
        hits: 8,
        crits: 1,
        wounds: 5,
        unsaved: 3,
        mortal: 0,
        damage: 6,
        warded: 0,
        dice: { hit: [1, 6], wound: [4], save: [2, 5], ward: [] },
      },
      ctx,
    )!;
    expect(line.text).toBe(
      'Kurnoth Scythe → Saurus Warriors: 12 attacks, 8 hits, 5 wounds, 2 saved, 6 damage',
    );
    expect(line.detail).toContain('Hit rolls: 1 6');
    expect(line.detail?.some((d) => d.startsWith('Ward'))).toBe(false);
  });

  it('describes charges, damage, priority, scoring and the end', () => {
    expect(eventLine({ t: 'chargeRoll', unit: 'a', dice: [3, 4], success: true }, ctx)?.text).toBe(
      'Dryads charge roll 3+4 = 7: in range',
    );
    expect(
      eventLine(
        { t: 'damage', unit: 'b', amount: 4, slain: 2, destroyed: false, source: 'attacks' },
        ctx,
      )?.text,
    ).toBe('Saurus Warriors lost 2 models');
    expect(eventLine({ t: 'priority', rolls: [5, 2], winner: 0 }, ctx)?.text).toContain(
      'Sylvaneth choose',
    );
    expect(eventLine({ t: 'score', player: 1, vp: 2, reason: 'objectives' }, ctx)?.text).toBe(
      'Seraphon score 2 VP: objectives',
    );
    expect(eventLine({ t: 'gameEnd', winner: 'draw', vp: [10, 10] }, ctx)?.text).toBe(
      'Game over: a draw, 10–10',
    );
    expect(
      eventLine({ t: 'objective', objective: 'golden-lions-1', controller: 0 }, ctx)?.text,
    ).toBe('Sylvaneth control Golden Lions 1');
    expect(eventLine({ t: 'deploymentStart' }, ctx)).toEqual({
      text: 'Deployment',
      kind: 'heading',
    });
  });

  it('shows the modifier in casting, unbind and banish roll log text', () => {
    expect(
      eventLine(
        {
          t: 'cast',
          unit: 'k',
          ability: 'Celestial Deliverance',
          dice: [2, 1],
          total: 6,
          targetValue: 7,
          success: false,
          miscast: false,
        },
        ctx,
      )?.text,
    ).toBe('Belthanos fails to cast Celestial Deliverance (2+1+3=6 vs 7+).');
    // Coatl Familiar (D1): the casting roll is set to 7, not rolled.
    expect(
      eventLine(
        {
          t: 'cast',
          unit: 'k',
          ability: "Comet's Call",
          dice: [0, 0],
          total: 7,
          targetValue: 6,
          success: true,
          miscast: false,
          fixed: true,
        },
        ctx,
      )?.text,
    ).toBe("Belthanos casts Comet's Call (set to 7 vs 6+).");
    expect(
      eventLine(
        {
          t: 'cast',
          unit: 'k',
          ability: 'Jade Thorns',
          dice: [4, 3],
          total: 6,
          targetValue: 7,
          success: false,
          miscast: false,
        },
        ctx,
      )?.text,
    ).toBe('Belthanos fails to cast Jade Thorns (4+3-1=6 vs 7+).');
    expect(
      eventLine(
        {
          t: 'cast',
          unit: 'k',
          ability: 'Jade Thorns',
          dice: [4, 3],
          total: 7,
          targetValue: 7,
          success: true,
          miscast: false,
        },
        ctx,
      )?.text,
    ).toBe('Belthanos casts Jade Thorns (4+3=7 vs 7+).');
    expect(
      eventLine(
        {
          t: 'cast',
          unit: 'k',
          ability: 'Jade Thorns',
          dice: [1, 1],
          total: 4,
          targetValue: 6,
          success: false,
          miscast: true,
        },
        ctx,
      )?.text,
    ).toBe('Belthanos miscasts Jade Thorns (1+1+2=4).');
    expect(
      eventLine(
        {
          t: 'unbind',
          unit: 'k',
          caster: 'b',
          ability: 'Jade Thorns',
          dice: [3, 4],
          total: 9,
          castTotal: 8,
          unbound: true,
        },
        ctx,
      )?.text,
    ).toBe('Belthanos unbinds Jade Thorns (3+4+2=9 vs 8).');
    expect(
      eventLine(
        {
          t: 'banish',
          unit: 'k',
          target: 'b',
          dice: [3, 3],
          total: 8,
          targetValue: 7,
          banished: true,
        },
        ctx,
      )?.text,
    ).toBe('Belthanos banishes Saurus Warriors (3+3+2=8 vs 7+).');
  });

  it('picks the last major line for a toast', () => {
    const a = eventLine({ t: 'moved', unit: 'a', kind: 'normal', dice: [], distance: 3 }, ctx)!;
    const b = eventLine({ t: 'phaseStart', phase: 'shooting', player: 0 }, ctx)!;
    expect(toastLine([a, b])).toBe(a);
    expect(toastLine([b])).toBe(b);
    expect(toastLine([])).toBeNull();
  });

  it('prefers destroyed units and attack summaries for the toast', () => {
    const dmg = eventLine(
      { t: 'damage', unit: 'b', amount: 2, slain: 0, destroyed: false, source: 'x' },
      ctx,
    )!;
    const moved = eventLine({ t: 'moved', unit: 'a', kind: 'normal', dice: [], distance: 3 }, ctx)!;
    const dead = eventLine(
      { t: 'damage', unit: 'b', amount: 9, slain: 5, destroyed: true, source: 'x' },
      ctx,
    )!;
    expect(toastLine([moved, dmg])).toBe(moved);
    expect(toastLine([dead, moved])).toBe(dead);
  });

  it('describes reaction triggers', () => {
    expect(reactionText('shoot:b', ctx)).toBe('Saurus Warriors is about to shoot.');
    expect(reactionText('something else', ctx)).toBe('something else');
    expect(reactionText('declare:0:3:Celestial Doom', ctx)).toBe(
      '0:3 is casting Celestial Doom. React before the casting roll?',
    );
    expect(reactionText('spell:0:3:Celestial Doom', ctx)).toBe('0:3 cast Celestial Doom. Unbind?');
    expect(reactionText('chant:0:5:Song Of War', ctx)).toBe(
      '0:5 rolled a 1 chanting Song Of War. Re-roll it?',
    );
    expect(reactionText('start:combat', ctx)).toMatch(/Combat phase is starting/);
    expect(reactionText('move:a', ctx)).toBe('Dryads finished a move nearby.');
    expect(reactionText('phase:movement', ctx)).toContain('Movement phase');
  });

  it('finds the unit that triggered a reaction', () => {
    expect(triggerUnit('shoot:b')).toBe('b');
    expect(triggerUnit('spell:a:Smite')).toBe('a');
    // Unit ids hold colons.
    expect(triggerUnit('declare:0:3:Celestial Doom')).toBe('0:3');
    expect(triggerUnit('spell:1:6:Celestial Doom')).toBe('1:6');
    expect(triggerUnit('declare:m:0:abc-1:Pendulum')).toBe('m:0:abc-1');
    expect(triggerUnit('chant:0:5:Song Of War')).toBe('0:5');
    expect(triggerUnit('pain:b:3')).toBe('b');
    expect(triggerUnit('phase:hero')).toBeNull();
  });
});
