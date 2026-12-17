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
  /** How much the line deserves the toast: higher wins (default 1 for major lines). */
  weight?: number;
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
  imbuedWithArcaneFire: 'Imbued with Arcane Fire',
  furyOfThePack: 'Fury of the Pack',
};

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
        player: ev.player,
      };
    case 'commandPoints':
      return {
        text: `${ctx.playerName(ev.player)}: ${ev.cp} CP`,
        kind: 'minor',
        player: ev.player,
      };
    case 'moved': {
      const dice = ev.dice.length > 0 ? ` (rolled ${ev.dice.join('+')})` : '';
      return {
        text: `${ctx.unitName(ev.unit)} ${MOVE_VERB[ev.kind]} ${inches(ev.distance)}${dice}`,
        kind: 'major',
      };
    }
    case 'chargeRoll':
      return {
        text: ev.oneDie
          ? `${ctx.unitName(ev.unit)} charge roll (1 die) ${ev.dice[0]}: ${ev.success ? 'in range' : 'failed'}`
          : `${ctx.unitName(ev.unit)} charge roll ${ev.dice[0]}+${ev.dice[1]} = ${ev.dice[0] + ev.dice[1]}: ${ev.success ? 'in range' : 'failed'}`,
        kind: 'major',
      };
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
        weight: 2,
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
      if (ev.destroyed) return { text: `${name} destroyed`, kind: 'major', weight: 3, detail };
      if (ev.slain > 0)
        return { text: `${name} lost ${plural(ev.slain, 'model')}`, kind: 'major', detail };
      return { text: `${name} took ${ev.amount} damage`, kind: 'major', weight: 0.5, detail };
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
        text: `${ctx.unitName(ev.unit)} ${ev.unbound ? 'unbinds' : 'fails to unbind'} ${ev.ability} (${rollExpr(ev.dice, ev.total)} vs ${ev.castTotal}).`,
        kind: 'major',
      };
    case 'chant':
      if (ev.fixed) {
        return {
          text: `${ctx.unitName(ev.unit)} chants ${ev.ability} (Coatl Familiar: ${ev.total} vs ${ev.targetValue}+)${ev.answered ? ' — answered!' : '.'}`,
          kind: 'major',
        };
      }
      return {
        text: `${ctx.unitName(ev.unit)} chants ${ev.ability} (rolled ${ev.die}, total ${ev.total} vs ${ev.targetValue}+)${ev.answered ? ' — answered!' : ` (${ev.ritualPoints} ritual pts)`}.`,
        kind: 'major',
      };
    case 'banish':
      return {
        text: `${ctx.unitName(ev.unit)} ${ev.banished ? 'banishes' : 'fails to banish'} ${ctx.unitName(ev.target)} (${rollExpr(ev.dice, ev.total)} vs ${ev.targetValue}+).`,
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
        weight: 4,
      };
    case 'note':
      return { text: ev.text, kind: 'minor' };
  }
}

/** The line worth a toast from one batch of events: the last major one, else the last one. */
export function toastLine(lines: readonly LogLine[]): LogLine | null {
  let best: LogLine | null = null;
  let bestWeight = -Infinity;
  for (const line of lines) {
    const w = line.weight ?? (line.kind === 'minor' ? 0 : 1);
    if (w >= bestWeight) {
      best = line;
      bestWeight = w;
    }
  }
  return best;
}

/** `declare:` or `spell:<unit id>:<spell name>`; unit ids hold colons ("1:6", "m:1:...") so they are matched whole. */
const SPELL_TRIGGER = /^(?:declare|spell|chant|ownUnbind):(m:\d+:[^:]+|\d+:[^:]+):(.*)$/;

/** The unit that caused a reaction (the caster, mover, shooter or fighter), if there is one. */
export function triggerUnit(trigger: string): string | null {
  const declared = SPELL_TRIGGER.exec(trigger);
  if (declared) return declared[1]!;
  const m = /^(?:spell|move|pain|shoot|fight|charge|ambush):([^:]+)/.exec(trigger);
  return m ? m[1]! : null;
}

/** A reaction trigger such as "shoot:1:5" in words. */
export function reactionText(trigger: string, ctx: LogContext): string {
  if (trigger.startsWith('spell:')) {
    const [, casterId, abilityName] = SPELL_TRIGGER.exec(trigger) ?? [];
    return `${casterId ? ctx.unitName(casterId) : 'Enemy Wizard'} cast ${abilityName ?? 'a spell'}. Unbind?`;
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
    const [, moverId] = trigger.split(':');
    return `${moverId ? ctx.unitName(moverId) : 'Enemy unit'} finished a move nearby.`;
  }
  if (trigger.startsWith('pain:')) {
    const [, unitId, amount] = trigger.split(':');
    return `${unitId ? ctx.unitName(unitId) : 'Your unit'} is about to take ${amount} damage. Fight Through the Pain?`;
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
    shoot: 'is about to shoot',
    fight: 'is about to fight',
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
