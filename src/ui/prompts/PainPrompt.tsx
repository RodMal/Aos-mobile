/** Fight Through the Pain. */
import { useEffect, useMemo, useState } from 'react';
import type { Decision, ReactionOption, UnitId } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { scenario } from '../game/engine.js';
import { healthLeft, painSaves, percent } from '../game/danger.js';
import { useGameState } from '../game/hooks.js';
import { painQuestions, phaseKey } from '../game/reactionSkip.js';
import { useUi } from '../game/uiStore.js';
import { useUnitNames } from '../board/layers.js';
import { SheetPrompt } from './Modal.js';
import { MuteButton } from './MuteButton.js';

/**
 * Fight Through the Pain: the damage about to land and how many rage dice to spend on it. Damage
 * waiting on several units is one question, with the dice shared out between them; the later units
 * are then answered from it (`painPlan`).
 */
export function PainPrompt({
  d,
  option,
  fury,
}: {
  d: Extract<Decision, { kind: 'reaction' }>;
  option: ReactionOption;
  fury: number;
}) {
  const state = useGameState();
  const max = option.maxRageDice ?? 0;
  const hits = useMemo(() => painQuestions(scenario, state, option), [state, option]);
  // To begin with, as many dice as there is damage, from the first unit on.
  const [dice, setDice] = useState<Record<UnitId, number>>(() => {
    let left = max;
    return Object.fromEntries(
      hits.map(({ unit, damage }) => {
        const n = Math.min(left, damage);
        left -= n;
        return [unit, n];
      }),
    );
  });
  const spent = hits.reduce((n, h) => n + (dice[h.unit] ?? 0), 0);
  const names = useUnitNames(state);
  const name = (id: UnitId) => names.get(id) ?? id;
  const left = (id: UnitId) => healthLeft(scenario, state.units[id]!);
  const chance = (id: UnitId, damage: number, n: number) =>
    painSaves(scenario, state, state.units[id]!, damage, n);
  // The dice are the answer to press when they may save a unit that the damage destroys.
  const rescue = hits.some(
    (h) => h.damage >= left(h.unit) && chance(h.unit, h.damage, dice[h.unit] ?? 0) > 0,
  );
  const setFlagged = useUi((s) => s.setFlagged);
  const setPromptPick = useUi((s) => s.setPromptPick);
  useEffect(() => {
    setFlagged(hits.map((h) => h.unit));
    setPromptPick({ candidates: [], onPick: () => {} });
    return () => {
      setFlagged([]);
      setPromptPick(null);
    };
  }, [hits, setFlagged, setPromptPick]);

  const answer = (use: boolean) => {
    const under = state.stack[state.stack.length - 2];
    if (under?.t === 'allocate' && hits.length > 1) {
      useUi.getState().setPainPlan({
        phase: phaseKey(state),
        attacker: under.attacker,
        dice: hits.slice(1).map((h) => ({ unit: h.unit, dice: use ? (dice[h.unit] ?? 0) : 0 })),
      });
    }
    const now = use ? (dice[option.unit] ?? 0) : 0;
    dispatch(
      now > 0
        ? {
            t: 'ability',
            unit: option.unit,
            abilityId: 'fight-through-the-pain',
            rageDice: now,
          }
        : { t: 'pass' },
    );
  };

  return (
    <SheetPrompt title="Fight Through the Pain" testId="reaction">
      {hits.map(({ unit, damage }) => {
        const n = dice[unit] ?? 0;
        const least = hits.length > 1 ? 0 : 1;
        const saves = chance(unit, damage, n);
        return (
          <div key={unit} className="pain-unit">
            <p data-testid="pain-damage">
              <strong>{name(unit)}</strong> is about to take <strong>{damage} damage</strong>. It
              has <strong>{left(unit)} health</strong> left.
            </p>
            {damage >= left(unit) && (
              <p className="danger-line" data-testid="danger">
                <strong>This destroys {name(unit)}.</strong>{' '}
                {n === 0
                  ? 'No rage dice are set aside for it.'
                  : saves > 0
                    ? `${n} rage ${n === 1 ? 'die has' : 'dice have'} a ${percent(saves)} chance to save it.`
                    : `${n} rage ${n === 1 ? 'die is' : 'dice are'} too few to save it.`}
              </p>
            )}
            <div className="stepper" role="group" aria-label={`Rage dice for ${name(unit)}`}>
              <span className="stepper-label">Rage dice</span>
              <button
                className="btn"
                aria-label="Fewer rage dice"
                disabled={n <= least}
                onClick={() => setDice({ ...dice, [unit]: n - 1 })}
              >
                −
              </button>
              <span className="stepper-value" data-testid="pain-dice">
                {n}
              </span>
              <button
                className="btn"
                aria-label="More rage dice"
                disabled={spent >= max}
                onClick={() => setDice({ ...dice, [unit]: n + 1 })}
              >
                +
              </button>
              {hits.length === 1 && <span className="muted small">of {max}</span>}
            </div>
          </div>
        );
      })}
      <p className="muted small">
        Each rage die spent lowers your fury level by 1 (now {fury}) and removes 1 damage on a 3+.
        {hits.length > 1 && ` You have ${max} to share out.`}
      </p>
      <MuteButton d={d} />
      <div className="prompt-foot">
        <button
          className={`btn grow ${rescue ? '' : 'primary'}`}
          data-testid="pain-skip"
          onClick={() => answer(false)}
        >
          Take the damage
        </button>
        <button
          className={`btn grow ${rescue ? 'primary' : ''}`}
          data-testid="pain-spend"
          disabled={spent === 0}
          onClick={() => answer(true)}
        >
          Spend {spent} rage {spent === 1 ? 'die' : 'dice'}
        </button>
      </div>
    </SheetPrompt>
  );
}
