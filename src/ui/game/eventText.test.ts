import { describe, expect, it } from 'vitest';
import {
  eventLine,
  objectiveLabel,
  reactionText,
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

  it('gives no distance for a set-up: nothing moved', () => {
    for (const [kind, text] of [
      ['deploy', 'Dryads deployed'],
      ['summon', 'Dryads is summoned'],
      ['relocate', 'Dryads is set up again'],
    ] as const)
      expect(eventLine({ t: 'moved', unit: 'a', kind, dice: [], distance: 0 }, ctx)?.text).toBe(
        text,
      );
  });

  it('calls the sides by their army in notes', () => {
    const note = (text: string) => eventLine({ t: 'note', text }, ctx)?.text;
    expect(note('Player 1 picks Kroak as the fugitive.')).toBe(
      'Sylvaneth picks Kroak as the fugitive.',
    );
    expect(note('Player 2 seizes the initiative.')).toBe('Seraphon seizes the initiative.');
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
      eventLine({ t: 'chargeRoll', unit: 'a', dice: [5, 0], success: false, oneDie: true }, ctx)
        ?.text,
    ).toBe('Dryads charge roll (1 die) 5: failed');
    expect(
      eventLine({ t: 'chargeRoll', unit: 'a', dice: [2, 1], success: true, ambushReach: 3 }, ctx)
        ?.text,
    ).toBe('Dryads charge roll 2+1 = 3: set up wholly within 3" of overgrown terrain');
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

  it('has a short form of an attack with the damage first, and marks what the top bar shows', () => {
    const attack = eventLine(
      {
        t: 'attacks',
        attacker: 'a',
        target: 'b',
        weapon: 'w',
        mode: 'shoot',
        attacks: 5,
        hits: 4,
        crits: 0,
        wounds: 3,
        unsaved: 2,
        warded: 0,
        mortal: 0,
        damage: 4,
        dice: { hit: [], wound: [], save: [], ward: [] },
      },
      ctx,
    )!;
    expect(attack.short).toContain(': 4 damage (5 attacks, 4 hit, 3 wound, 1 saved)');
    expect(eventLine({ t: 'phaseStart', phase: 'shooting', player: 0 }, ctx)!.quiet).toBe(true);
    expect(eventLine({ t: 'commandPoints', player: 0, cp: 4 }, ctx)!.quiet).toBe(true);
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
    expect(reactionText('move:0:3', ctx)).toBe('0:3 finished a move nearby.');
    expect(reactionText('pain:0:3:2', ctx)).toMatch(/^0:3 is about to take 2 damage/);
    expect(reactionText('ownCharge:0:3', ctx)).toMatch(/^0:3 is about to charge/);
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
    for (const kind of ['shoot', 'fight', 'charge', 'ownCharge', 'move', 'ambush'])
      expect(triggerUnit(`${kind}:1:5`), kind).toBe('1:5');
    expect(triggerUnit('pain:1:5:3')).toBe('1:5');
    expect(triggerUnit('shoot:m:0:abc-1')).toBe('m:0:abc-1');
    expect(triggerUnit('phase:hero')).toBeNull();
  });
});
