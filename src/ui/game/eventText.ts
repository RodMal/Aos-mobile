/** Turns engine events into short log lines. Pure. */
import type { CommandId, GameEvent, PlaceReason, PlayerId } from '../../engine/index.js';

export interface LogContext {
  unitName(id: string): string;
  playerName(p: PlayerId): string;
  /** Weapon display name, given the attacking unit and the event's weapon field. */
  weaponName(attacker: string, weapon: string): string;
  objectiveName(id: string): string;
}

export type LogKind = 'major' | 'minor' | 'heading';

export interface LogLine {
  text: string;
  kind: LogKind;
  player?: PlayerId;
  /** Extra lines shown when the entry is expanded (attack dice). */
  detail?: string[];
  /** A shorter form for the latest-actions strip, with what matters first. */
  short?: string;
  /** Left out of the latest-actions strip: the top bar already shows it. */
  quiet?: true;
}

export const PHASE_NAMES: Record<string, string> = {
  hero: 'Hero',
  movement: 'Movement',
  shooting: 'Shooting',
  charge: 'Charge',
  combat: 'Combat',
  end: 'End',
};

export const COMMAND_NAMES: Record<CommandId, string> = {
  rally: 'Rally',
  atTheDouble: 'At the Double',
  allOutAttack: 'All-out Attack',
  allOutDefence: 'All-out Defence',
  forwardToVictory: 'Forward to Victory',
  redeploy: 'Redeploy',
  counterCharge: 'Counter-charge',
  coveringFire: 'Covering Fire',
  magicalIntervention: 'Magical Intervention',
  powerThrough: 'Power Through',
  furyOfTheForest: 'Fury of The Forest',
  landAwakens: 'The Land Awakens',
  goddessOfLife: 'The Goddess Of Life',
  mercilessAmbush: 'Merciless Ambush',
  fromTheDepths: 'From the Depths of the Cauldron',
  rightMotivation: 'The Right Motivation',
  silverSummoner: 'Silver Summoner',
  summonDaemonsOfTzeentch: 'Summon Daemons of Tzeentch',
  etherealTranslocation: 'Ethereal Translocation',
  valorousIntervention: 'Valorous Intervention',
  imbuedWithArcaneFire: 'Imbued with Arcane Fire',
  furyOfThePack: 'Fury of the Pack',
  summonLoyalSubjects: 'Summon Loyal Subjects',
};

/** What a Merciless Ambush roll gives: the X to set up within, not a charge. */
const ambushResult = (reach: number): string =>
  reach > 0 ? `set up wholly within ${inches(reach)} of overgrown terrain` : 'no set-up';

export function inches(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)}"`;
}

const MOVE_VERB: Record<PlaceReason, string> = {
  deploy: 'deployed',
  normal: 'moved',
  run: 'ran',
  retreat: 'retreated',
  charge: 'charged',
  pileIn: 'piled in',
  summon: 'is summoned',
  powerThrough: 'powers through',
  setUp: 'is set up',
  replacement: 'is set up as a replacement',
  relocate: 'is set up again',
};

/** Set-ups, not moves: how far the models came from where they were drawn means nothing. */
const SET_UPS: ReadonlySet<PlaceReason> = new Set([
  'deploy',
  'summon',
  'setUp',
  'replacement',
  'relocate',
]);

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function diceList(d: readonly number[]): string {
  return d.length === 0 ? '–' : d.join(' ');
}

function rollExpr(dice: readonly [number, number], total: number): string {
  const mod = total - (dice[0] + dice[1]);
  const suffix = mod > 0 ? `+${mod}` : mod < 0 ? `${mod}` : '';
  return `${dice[0]}+${dice[1]}${suffix}=${total}`;
}

export function eventLine(ev: GameEvent, ctx: LogContext): LogLine | null {
  switch (ev.t) {
    case 'deploymentStart':
      return { text: 'Deployment', kind: 'heading' };
    case 'roundStart':
      return { text: `Battle round ${ev.round}`, kind: 'heading' };
    case 'priority':
      return {
        text: `Priority: ${ctx.playerName(0)} ${ev.rolls[0]}, ${ctx.playerName(1)} ${ev.rolls[1]}. ${ctx.playerName(ev.winner)} choose.`,
        kind: 'major',
        player: ev.winner,
      };
    case 'turnStart':
      return { text: `${ctx.playerName(ev.player)} turn`, kind: 'heading', player: ev.player };
    case 'phaseStart':
      return {
        text: `${PHASE_NAMES[ev.phase] ?? ev.phase} phase`,
        kind: 'minor',
        quiet: true,
        player: ev.player,
      };
    case 'commandPoints':
      return {
        text: `${ctx.playerName(ev.player)}: ${ev.cp} CP`,
        kind: 'minor',
        quiet: true,
        player: ev.player,
      };
    case 'moved': {
      const dice = ev.dice.length > 0 ? ` (rolled ${ev.dice.join('+')})` : '';
      return {
        text: `${ctx.unitName(ev.unit)} ${MOVE_VERB[ev.kind]}${SET_UPS.has(ev.kind) ? '' : ` ${inches(ev.distance)}`}${dice}`,
        kind: 'major',
      };
    }
    case 'chargeRoll': {
      const result =
        ev.ambushReach === undefined
          ? ev.success
            ? 'in range'
            : 'failed'
          : ambushResult(ev.ambushReach);
      return {
        text: ev.oneDie
          ? `${ctx.unitName(ev.unit)} charge roll (1 die) ${ev.dice[0]}: ${result}`
          : `${ctx.unitName(ev.unit)} charge roll ${ev.dice[0]}+${ev.dice[1]} = ${ev.dice[0] + ev.dice[1]}: ${result}`,
        kind: 'major',
      };
    }
    case 'attacks': {
      const saved = Math.max(0, ev.wounds - ev.unsaved);
      const parts = [
        plural(ev.attacks, 'attack'),
        plural(ev.hits, 'hit'),
        plural(ev.wounds, 'wound'),
        `${saved} saved`,
      ];
      if (ev.warded > 0) parts.push(`${ev.warded} warded`);
      if (ev.mortal > 0) parts.push(`${ev.mortal} mortal`);
      parts.push(`${ev.damage} damage`);
      return {
        text: `${ctx.weaponName(ev.attacker, ev.weapon)} → ${ctx.unitName(ev.target)}: ${parts.join(', ')}`,
        kind: 'major',
        short: `${ctx.weaponName(ev.attacker, ev.weapon)} → ${ctx.unitName(ev.target)}: ${ev.damage} damage (${ev.attacks} attacks, ${ev.hits} hit, ${ev.wounds} wound, ${saved} saved${ev.warded > 0 ? `, ${ev.warded} warded` : ''})`,
        detail: [
          `Attacker: ${ctx.unitName(ev.attacker)}${ev.crits > 0 ? ` · ${plural(ev.crits, 'critical hit')}` : ''}`,
          `Hit rolls: ${diceList(ev.dice.hit)}`,
          `Wound rolls: ${diceList(ev.dice.wound)}`,
          `Save rolls: ${diceList(ev.dice.save)}`,
          ...(ev.dice.ward.length > 0 ? [`Ward rolls: ${diceList(ev.dice.ward)}`] : []),
        ],
      };
    }
    case 'damage': {
      const name = ctx.unitName(ev.unit);
      const detail = [`Source: ${ev.source}`];
      if (ev.destroyed) return { text: `${name} destroyed`, kind: 'major', detail };
      if (ev.slain > 0)
        return { text: `${name} lost ${plural(ev.slain, 'model')}`, kind: 'major', detail };
      return { text: `${name} took ${ev.amount} damage`, kind: 'major', detail };
    }
    case 'command':
      return {
        text: `${ctx.playerName(ev.player)} used ${COMMAND_NAMES[ev.command]} on ${ctx.unitName(ev.unit)}`,
        kind: 'major',
        player: ev.player,
      };
    case 'cast':
      if (ev.fixed) {
        return {
          text: `${ctx.unitName(ev.unit)} ${ev.success ? 'casts' : 'fails to cast'} ${ev.ability} (${ev.fixedBy ?? 'Coatl Familiar'}: ${ev.total} vs ${ev.targetValue}+).`,
          kind: 'major',
        };
      }
      if (ev.miscast) {
        return {
          text: `${ctx.unitName(ev.unit)} miscasts ${ev.ability} (${rollExpr(ev.dice, ev.total)}).`,
          kind: 'major',
        };
      }
      return {
        text: `${ctx.unitName(ev.unit)} ${ev.success ? 'casts' : 'fails to cast'} ${ev.ability} (${rollExpr(ev.dice, ev.total)} vs ${ev.targetValue}+).`,
        kind: 'major',
      };
    case 'unbind':
      return {
        text: `${ctx.unitName(ev.unit)} ${ev.unbound ? 'unbinds' : 'fails to unbind'} ${ev.ability} (${ev.fixedBy ? `${ev.fixedBy}: ${ev.total}` : rollExpr(ev.dice, ev.total)} vs ${ev.castTotal}).`,
        kind: 'major',
      };
    case 'chant':
      if (ev.fixed) {
        return {
          text: `${ctx.unitName(ev.unit)} chants ${ev.ability} (Coatl Familiar: ${ev.total} vs ${ev.targetValue}+)${ev.answered ? ': answered!' : '.'}`,
          kind: 'major',
        };
      }
      return {
        text: `${ctx.unitName(ev.unit)} chants ${ev.ability} (rolled ${ev.die}, total ${ev.total} vs ${ev.targetValue}+)${ev.answered ? ': answered!' : ` (${ev.ritualPoints} ritual points).`}`,
        kind: 'major',
      };
    case 'banish':
      return {
        text: `${ctx.unitName(ev.unit)} ${ev.banished ? 'banishes' : 'fails to banish'} ${ctx.unitName(ev.target)} (${ev.fixedBy ? `${ev.fixedBy}: ${ev.total}` : rollExpr(ev.dice, ev.total)} vs ${ev.targetValue}+).`,
        kind: 'major',
      };
    case 'roll':
      return {
        text: `${ev.label} roll: ${ev.dice.join(' + ')}`,
        kind: 'minor',
        player: ev.player,
      };
    case 'objective':
      return {
        text:
          ev.controller === null
            ? `${ctx.objectiveName(ev.objective)} is contested`
            : `${ctx.playerName(ev.controller)} control ${ctx.objectiveName(ev.objective)}`,
        kind: 'minor',
        ...(ev.controller === null ? {} : { player: ev.controller }),
      };
    case 'score':
      return {
        text: `${ctx.playerName(ev.player)} score ${ev.vp} VP: ${ev.reason}`,
        kind: 'major',
        player: ev.player,
      };
    case 'gameEnd':
      return {
        text:
          ev.winner === 'draw'
            ? `Game over: a draw, ${ev.vp[0]}–${ev.vp[1]}`
            : `Game over: ${ctx.playerName(ev.winner)} win ${ev.vp[0]}–${ev.vp[1]}`,
        kind: 'heading',
      };
    case 'note': {
      // The engine knows the sides by number; the log calls them by their army.
      const text = ev.text.replace(/\bPlayer ([12])\b/g, (_, n: string) =>
        ctx.playerName(n === '1' ? 0 : 1),
      );
      return ev.turnEnd === undefined
        ? { text, kind: 'minor' }
        : { text, kind: 'major', player: ev.turnEnd };
    }
  }
}

/** `declare:` or `spell:<unit id>:<spell name>`; unit ids hold colons ("1:6", "m:1:...") so they are matched whole. */
const SPELL_TRIGGER = /^(?:declare|spell|chant|ownUnbind):(m:\d+:[^:]+|\d+:[^:]+):(.*)$/;

/** The same for a trigger that names a unit and no spell, with what follows the unit's id. */
const UNIT_TRIGGER =
  /^(spell|move|pain|shoot|fight|charge|ownCharge|ownAttack|ambush):(m:\d+:[^:]+|\d+:[^:]+|[^:]+)(?::(.*))?$/;

/** The unit that caused a reaction (the caster, mover, shooter or fighter), if there is one. */
export function triggerUnit(trigger: string): string | null {
  const declared = SPELL_TRIGGER.exec(trigger);
  if (declared) return declared[1]!;
  return UNIT_TRIGGER.exec(trigger)?.[2] ?? null;
}

/** "A", "A and B" or "A, B and C". */
function listed(names: string[]): string {
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** A reaction trigger such as "shoot:1:5" in words, with the units it aims at when known. */
export function reactionText(
  trigger: string,
  ctx: LogContext,
  targets: readonly string[] = [],
): string {
  const at = listed(targets.map((id) => ctx.unitName(id)));
  if (trigger.startsWith('spell:')) {
    const [, casterId, abilityName] = SPELL_TRIGGER.exec(trigger) ?? [];
    return `${casterId ? ctx.unitName(casterId) : 'Enemy Wizard'} cast ${abilityName ?? 'a spell'}${at ? ` on ${at}` : ''}. Unbind?`;
  }
  if (trigger.startsWith('ownUnbind:')) {
    const [, casterId, abilityName] = SPELL_TRIGGER.exec(trigger) ?? [];
    return `${casterId ? ctx.unitName(casterId) : 'Your Wizard'} cast ${abilityName ?? 'a spell'}. Unbind it yourself?`;
  }
  if (trigger.startsWith('declare:')) {
    const [, casterId, abilityName] = SPELL_TRIGGER.exec(trigger) ?? [];
    return `${casterId ? ctx.unitName(casterId) : 'Your Wizard'} is casting ${abilityName ?? 'a spell'}. React before the casting roll?`;
  }
  if (trigger.startsWith('chant:')) {
    const [, casterId, abilityName] = SPELL_TRIGGER.exec(trigger) ?? [];
    return `${casterId ? ctx.unitName(casterId) : 'Your Priest'} rolled a 1 chanting ${abilityName ?? 'a prayer'}. Re-roll it?`;
  }
  if (trigger.startsWith('move:')) {
    const moverId = triggerUnit(trigger);
    return `${moverId ? ctx.unitName(moverId) : 'Enemy unit'} finished a move nearby.`;
  }
  if (trigger.startsWith('pain:')) {
    const [, , unitId, amount] = UNIT_TRIGGER.exec(trigger) ?? [];
    return `${unitId ? ctx.unitName(unitId) : 'Your unit'} is about to take ${amount} damage. Fight Through the Pain?`;
  }
  if (trigger.startsWith('ownCharge:')) {
    return `${ctx.unitName(triggerUnit(trigger)!)} is about to charge. You may use an ability before the charge roll.`;
  }
  if (trigger.startsWith('ownAttack:')) {
    return `${ctx.unitName(triggerUnit(trigger)!)} is about to attack${at ? ` ${at}` : ''}. You may use an ability before the dice are rolled.`;
  }
  if (trigger === 'end:turn') {
    return 'The turn is ending. You may set up a unit that charged again.';
  }
  if (trigger.startsWith('ambush:')) {
    return 'Merciless Ambush: look at the map, then confirm to pay 1 CP and roll the charge, or cancel.';
  }
  if (trigger === 'start:combat') {
    return 'The Combat phase is starting, before any unit fights. You may use these abilities now: once a unit fights it is too late.';
  }
  if (trigger.startsWith('phase:')) {
    const phase = PHASE_NAMES[trigger.slice(6)];
    return phase
      ? `Your opponent's ${phase} phase is ending. You may react with one of these units.`
      : 'The phase is ending. You may react with one of these units.';
  }
  const m = /^(shoot|fight|charge):(.+)$/.exec(trigger);
  if (!m) return trigger;
  const verb = {
    shoot: at ? `is about to shoot ${at}` : 'is about to shoot',
    fight: at ? `is about to attack ${at}` : 'is about to fight',
    charge: 'is charging',
  }[m[1] as 'shoot' | 'fight' | 'charge'];
  return `${ctx.unitName(m[2]!)} ${verb}.`;
}

/** Display name of an objective id such as "golden-lions-1". */
export function objectiveLabel(id: string): string {
  return id
    .split('-')
    .map((w) => (/^\d+$/.test(w) ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}
