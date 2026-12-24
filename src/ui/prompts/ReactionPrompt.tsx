/**
 * A generic reaction, in the sheet below (or beside) the board: what is happening, one row for each
 * command or ability, then a tap on the unit, here or on the board. Arrows show who acts on whom.
 */
import { useEffect, useMemo, useState, type PointerEvent } from 'react';
import {
  BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
  type Decision,
  type ReactionOption,
  type UnitId,
} from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { useUnitNames } from '../board/layers.js';
import { reactionText, triggerUnit } from '../game/eventText.js';
import { chargeOdds, reachText } from '../game/chargeOdds.js';
import { attackRisks, percent, type AttackRisk } from '../game/danger.js';
import { engine, logContext, scenario } from '../game/engine.js';
import { useGameState, useHuman } from '../game/hooks.js';
import {
  choiceUnit,
  reactionGroups,
  reactionTargets,
  reactionTitle,
  type ReactionChoice,
  type ReactionGroup,
} from '../game/reactionGroups.js';
import { canAddAbilityTarget, useUi } from '../game/uiStore.js';
import { EndOfTurnNote, SheetPrompt } from './Modal.js';
import { MuteButton } from './MuteButton.js';

const price = (cost: number) => (cost > 0 ? `${cost} CP` : 'Free');

export function ReactionPrompt({ d }: { d: Extract<Decision, { kind: 'reaction' }> }) {
  const state = useGameState();
  const human = useHuman();
  const cp = state.players[human].cp;
  const groups = useMemo(() => reactionGroups(d.options), [d.options]);
  // A lone row that needs a unit is open from the start: there is nothing else to choose first.
  const [openName, setOpenName] = useState<string | null>(null);
  const open =
    groups.find((g) => g.name === openName) ??
    (groups.length === 1 && needsUnit(groups[0]!) ? groups[0]! : null);
  const [picked, setPicked] = useState<number | null>(null);
  const [hot, setHot] = useState<UnitId | null>(null);
  const [picks, setPicks] = useState<UnitId[]>([]);
  const choice = open && picked !== null ? (open.choices[picked] ?? null) : null;

  const trigger = triggerUnit(d.trigger);
  const aimedAt = useMemo(() => reactionTargets(state), [state]);
  // What the attack could cost: worked out at once, so nothing moves under a finger later.
  const risks = useMemo(
    () =>
      attackRisks(
        engine,
        state,
        human,
        d.options.flatMap((o) =>
          o.command === 'allOutDefence' && o.cost <= state.players[human].cp ? [o.unit] : [],
        ),
      ),
    [state, human, d.options],
  );
  const names = useUnitNames(state);
  const name = (id: UnitId) => names.get(id) ?? id;
  // Who does what to whom is the heading; a phase that ends or begins has a heading of its own.
  const text = reactionText(d.trigger, { ...logContext(state.units), unitName: name }, aimedAt);

  // Counter-charge: what each unit that could make it has to roll.
  const charges = useMemo(
    () =>
      new Map(
        d.options.flatMap((o) =>
          o.command === 'counterCharge'
            ? [[o.unit, chargeOdds(scenario, state, state.units[o.unit]!)] as const]
            : [],
        ),
      ),
    [state, d.options],
  );
  const ownCharge = d.trigger.startsWith('ownCharge:') && trigger ? state.units[trigger] : null;

  const { setFlagged, setArrows, setPromptPick, moveCamera } = useUi.getState();
  // On the board: who acts and at whom, and where the open row could be used.
  useEffect(() => {
    const offered = open ? candidates(open) : [];
    const shown = choice ? [choice.unit, choice.target] : hot ? [hot] : offered;
    setFlagged([
      ...new Set(
        [trigger, ...aimedAt, ...shown].filter((x): x is string => !!x && !!state.units[x]),
      ),
    ]);
    setArrows([
      ...(trigger && state.units[trigger] ? aimedAt.map((to) => ({ from: trigger, to })) : []),
      ...(choice?.target ? [{ from: choice.unit, to: choice.target }] : []),
    ]);
  }, [trigger, aimedAt, open, choice, hot, state, setFlagged, setArrows]);
  useEffect(() => {
    setPromptPick({
      candidates: open ? candidates(open) : [],
      onPick: (id) => {
        if (!open) return;
        if (open.multi) setPicks((now) => toggle(open.multi!, now, id));
        else setPicked(open.choices.findIndex((c) => choiceUnit(c) === id));
      },
    });
  }, [open, setPromptPick]);
  useEffect(
    () => () => {
      setFlagged([]);
      setArrows([]);
      setPromptPick(null);
    },
    [setFlagged, setArrows, setPromptPick],
  );
  // Bring what the question is about into view, once the panel has its height (the board keeps
  // clear of it): the attack, or else the units that could answer and whom they could charge.
  const frame = [
    ...new Set([
      trigger,
      ...aimedAt,
      ...(aimedAt.length > 0
        ? []
        : [
            ...groups.flatMap((g) => g.choices.flatMap((c) => [c.unit, c.target])),
            ...groups.flatMap((g) => (g.multi ? [g.multi.unit, ...candidates(g)] : [])),
            ...[...charges.values()].map((c) => c.targets[0]?.unit),
          ]),
    ]),
  ]
    .filter((x): x is string => !!x)
    .join(' ');
  useEffect(() => {
    if (!frame) return;
    const t = setTimeout(
      () => moveCamera({ kind: 'frame', units: frame.split(' '), onlyIfHidden: true }),
      60,
    );
    return () => clearTimeout(t);
  }, [frame, moveCamera]);

  const openRow = (g: ReactionGroup) => {
    setPicked(null);
    setPicks([]);
    setOpenName(open === g && groups.length > 1 ? null : g.name);
  };
  const show = (id: UnitId) =>
    moveCamera({ kind: 'unit', unit: id, zoom: false, onlyIfHidden: true });
  const hover = (id: UnitId) => ({
    onPointerEnter: (e: PointerEvent) => e.pointerType === 'mouse' && setHot(id),
    onPointerLeave: (e: PointerEvent) => e.pointerType === 'mouse' && setHot(null),
  });
  const chipLabel = (g: ReactionGroup, c: ReactionChoice) => {
    const odds = isCounterCharge(c) ? charges.get(c.unit) : undefined;
    if (odds) return `${name(c.unit)} · ${percent(odds.targets[0]?.chance ?? 0)}`;
    if (!c.target) return name(c.unit);
    const oneUser = g.choices.every((x) => x.unit === c.unit);
    return oneUser ? name(c.target) : `${name(c.unit)} on ${name(c.target)}`;
  };

  /** Under Counter-charge: what the picked unit, or the only one, needs. */
  const chargeLine = (g: ReactionGroup) => {
    const c = g.choices.length === 1 ? g.choices[0]! : open === g ? choice : null;
    const odds = c && isCounterCharge(c) ? charges.get(c.unit) : undefined;
    return (
      odds && (
        <p className="react-effect" data-testid="charge-reach">
          {reachText(odds, name)}
        </p>
      )
    );
  };

  return (
    <SheetPrompt
      title={trigger ? text : reactionTitle(d.trigger)}
      titleTestId={trigger ? 'reaction-text' : undefined}
      testId="reaction"
    >
      {!trigger && (
        <p className="prompt-text" data-testid="reaction-text">
          {text}
        </p>
      )}
      {risks.map((r) => (
        <p key={r.unit} className="danger-line" data-testid="danger">
          <strong>
            {name(r.unit)} has {r.left} health left.
          </strong>{' '}
          {riskText(r)}
        </p>
      ))}
      {ownCharge && (
        <p className="prompt-text" data-testid="charge-reach">
          {reachText(chargeOdds(scenario, state, ownCharge), name)}
        </p>
      )}
      {d.trigger === 'end:turn' && <EndOfTurnNote />}
      <div className="stack">
        {groups.map((g) => {
          const only = needsUnit(g) ? null : g.choices[0]!;
          const isOpen = open === g;
          return (
            <div key={`${g.name}:${g.cost}`} className={`react-row ${isOpen ? 'open' : ''}`}>
              {groups.length === 1 && !only ? (
                // The one thing on offer, open already: a line, not a button.
                <p className="react-only" data-testid={g.testId} data-open="true">
                  <RowLabel name={g.name} who="" cost={g.cost} />
                </p>
              ) : (
                <button
                  className="btn wide react-btn"
                  data-testid={g.testId}
                  data-open={only ? undefined : isOpen}
                  disabled={g.cost > cp}
                  aria-expanded={only ? undefined : isOpen}
                  {...(only ? hover(only.unit) : {})}
                  onClick={() => (only ? dispatch(only.action) : openRow(g))}
                >
                  <RowLabel
                    name={g.name}
                    who={
                      !only
                        ? `${candidates(g).length} units`
                        : only.target
                          ? `${name(only.unit)} on ${name(only.target)}`
                          : name(only.unit)
                    }
                    cost={g.cost}
                  />
                </button>
              )}
              {g.effect && <p className="react-effect">{g.effect}</p>}
              {chargeLine(g)}
              {isOpen && !only && (
                <div className="react-units">
                  <p className="react-hint">
                    {g.multi
                      ? `Tap up to ${g.multi.maxTargets ?? 1} targets, here or on the board.`
                      : `Tap a ${g.choices[0]?.target ? 'target' : 'unit'}, here or on the board.`}
                  </p>
                  <div className="row-chips" role="group" aria-label={`Units for ${g.name}`}>
                    {g.multi
                      ? (g.multi.targets ?? []).map((t) => (
                          <button
                            key={t}
                            className={`chip enemy ${picks.includes(t) ? 'chosen' : ''}`}
                            data-reaction-unit={t}
                            aria-pressed={picks.includes(t)}
                            disabled={!picks.includes(t) && !canTake(g.multi!, picks, t)}
                            {...hover(t)}
                            onClick={() => {
                              setPicks(toggle(g.multi!, picks, t));
                              show(t);
                            }}
                          >
                            {name(t)}
                          </button>
                        ))
                      : g.choices.map((c, i) => (
                          <button
                            key={i}
                            className={`chip ${state.units[choiceUnit(c)]?.owner === human ? '' : 'enemy'} ${picked === i ? 'chosen' : ''}`}
                            data-reaction-unit={choiceUnit(c)}
                            aria-pressed={picked === i}
                            {...hover(choiceUnit(c))}
                            onClick={() => {
                              setPicked(i);
                              show(choiceUnit(c));
                            }}
                          >
                            {chipLabel(g, c)}
                          </button>
                        ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        <MuteButton d={d} />
      </div>
      <div className="prompt-foot">
        <button
          className={`btn grow ${choice || picks.length > 0 || risks.some(helps) ? '' : 'primary'}`}
          onClick={() => dispatch({ t: 'pass' })}
        >
          Skip
        </button>
        {open?.multi && picks.length > 0 && (
          <button
            className="btn primary grow"
            data-testid="reaction-use"
            onClick={() => {
              dispatch({
                t: 'ability',
                unit: open.multi!.unit,
                abilityId: BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
                targets: picks,
              });
              setPicks([]);
            }}
          >
            Use on {picks.length} {picks.length === 1 ? 'target' : 'targets'}
          </button>
        )}
        {open && choice && (
          <button
            className="btn primary grow"
            data-testid="reaction-use"
            disabled={open.cost > cp}
            onClick={() => {
              setPicked(null);
              dispatch(choice.action);
            }}
          >
            {open.name} · {price(open.cost)}
          </button>
        )}
      </div>
    </SheetPrompt>
  );
}

/** True when All-out Defence takes at least one time in twenty off the risk. */
function helps(r: AttackRisk): boolean {
  return r.defended !== null && r.risk - r.defended >= 0.05;
}

function riskText(r: AttackRisk): string {
  const now = `This attack destroys it about ${percent(r.risk, 5)} of the time`;
  if (r.defended === null) return `${now}.`;
  return helps(r)
    ? `${now}, ${percent(r.defended, 5)} with All-out Defence.`
    : `${now}, and All-out Defence hardly changes that.`;
}

function RowLabel({ name, who, cost }: { name: string; who: string; cost: number }) {
  return (
    <>
      <span className="react-name">
        {name}
        {who && <span className="react-who"> · {who}</span>}
      </span>
      <span className="react-cost">
        <span className="sr-only"> · </span>
        {price(cost)}
      </span>
    </>
  );
}

const isCounterCharge = (c: ReactionChoice) =>
  c.action.t === 'command' && c.action.command === 'counterCharge';

/** False for a row that one tap can use: it has a single unit, and at most one target. */
function needsUnit(g: ReactionGroup): boolean {
  return !!g.multi || g.choices.length > 1;
}

function candidates(g: ReactionGroup): UnitId[] {
  return g.multi ? (g.multi.targets ?? []) : [...new Set(g.choices.map(choiceUnit))];
}

function canTake(o: ReactionOption, now: UnitId[], id: UnitId): boolean {
  return now.length < (o.maxTargets ?? 1) && canAddAbilityTarget({ option: o, targets: now }, id);
}

function toggle(o: ReactionOption, now: UnitId[], id: UnitId): UnitId[] {
  if (now.includes(id)) return now.filter((x) => x !== id);
  return canTake(o, now, id) ? [...now, id] : now;
}
