/**
 * Using a spell, prayer, summon, ability or targeted command: what it is, its full printed
 * text, the legal targets (tap one here or on the board), and one button that rolls.
 */
import { useEffect, useState } from 'react';
import { COMMANDS } from '../../engine/index.js';
import { dispatch, optionLabel, runOption } from '../game/actions.js';
import { findAbility } from '../game/engine.js';
import { COMMAND_NAMES } from '../game/eventText.js';
import { useGameState, useHumanDecision } from '../game/hooks.js';
import { unitLabels } from '../game/unitNames.js';
import { canAddAbilityTarget, toggleAbilityTarget, useUi } from '../game/uiStore.js';
import { AbilityView } from '../components/AbilityView.js';
import { tapWord } from '../components/pointer.js';

/** A line on how the roll works, for abilities with no printed text of their own. */
const HOW: Record<string, string> = {
  spell: 'Casting roll of 2D6: it is cast on the casting value or more, unless it is unbound.',
  summon:
    'Casting roll of 2D6: on the casting value or more the manifestation is set up, unless the spell is unbound.',
  prayer: 'Chanting roll of a D6, plus any ritual points you spend.',
  banish: 'Banishment roll of 2D6: the manifestation is removed on its banishment value or more.',
};

const VERB: Record<string, string> = {
  spell: 'Cast',
  summon: 'Summon',
  prayer: 'Chant',
  banish: 'Banish',
  activated: 'Use',
};

export function AbilityPanel() {
  const pick = useUi((s) => s.abilityPick);
  const setPick = useUi((s) => s.setAbilityPick);
  const state = useGameState();
  const decision = useHumanDecision();
  // The game moved on (undo, a prompt, the phase ended): the pick is stale, so close it.
  const stale =
    !!pick && (!decision || (decision.kind !== 'main' && decision.kind !== 'fightPick'));
  useEffect(() => {
    if (stale) setPick(null);
  }, [stale, setPick]);
  // The panel is taller than the unit card, so frame the caster and targets again once the
  // sheet has settled at its new height; otherwise they end up hidden behind it.
  const sheetHeight = useUi((s) => s.sheetHeight);
  const moveCamera = useUi((s) => s.moveCamera);
  const framed = pick && !stale ? [pick.unit, ...(pick.option.targets ?? [])] : null;
  const frameKey = framed ? framed.join('|') : '';
  useEffect(() => {
    if (frameKey && sheetHeight > 0) moveCamera({ kind: 'frame', units: frameKey.split('|') });
  }, [frameKey, sheetHeight, moveCamera]);
  // Eruption of Fury: rage dice to spend and the melee weapon (null = the maximum / the first).
  // The choice is kept with the pick it was made for, so a new pick starts from the defaults.
  const pickKey = pick
    ? `${pick.unit}|${pick.option.t === 'ability' ? pick.option.abilityId : ''}`
    : '';
  const [choice, setChoice] = useState<{
    key: string;
    rage: number | null;
    weaponId: string | null;
  }>({ key: '', rage: null, weaponId: null });
  const current = choice.key === pickKey ? choice : { key: pickKey, rage: null, weaponId: null };
  const rage = current.rage;
  const weaponId = current.weaponId;
  const setRage = (n: number) => setChoice({ ...current, rage: n });
  const setWeaponId = (id: string) => setChoice({ ...current, weaponId: id });
  if (!pick || stale) return null;
  const unit = state.units[pick.unit];
  if (!unit) return null;
  const { option } = pick;
  const targets = option.targets ?? [];
  const ability = option.t === 'ability' ? findAbility(option.abilityId) : null;
  const kind = option.t === 'ability' ? option.kind : 'command';
  const needsTarget = targets.length > 0;
  // "Pick up to 3": toggle targets; the cast needs at least one.
  const most = option.t === 'ability' ? (option.maxTargets ?? 1) : 1;
  // "Any number of targets" (The Light of Truth) reads as the number there are.
  const maxTargets = option.t === 'ability' && most > 9 ? Math.max(2, option.targets.length) : most;
  const multi = needsTarget && maxTargets > 1;
  const chosen = pick.targets ?? [];
  // A point on the battlefield (Crest of Chotec): tapped on the board, within this range.
  const pointRange = option.t === 'ability' ? option.pointRange : undefined;
  const needsPoint = pointRange !== undefined;
  const ready = needsPoint
    ? !!pick.point
    : !needsTarget || (multi ? chosen.length > 0 : !!pick.target);

  // Two units with the same name get a number, in the order they stand in the army list.
  const labels = unitLabels(state, targets);

  const maxRage = option.t === 'ability' ? (option.maxRageDice ?? 0) : 0;
  const weapons = option.t === 'ability' ? (option.weapons ?? []) : [];
  const eruption = option.t === 'ability' && maxRage > 0;
  const dice = Math.min(rage ?? maxRage, maxRage);
  const weapon = weaponId ?? weapons[0]?.id;

  const confirm = () => {
    if (!ready) return;
    if (needsPoint && option.t === 'ability' && pick.point) {
      dispatch({ t: 'ability', unit: pick.unit, abilityId: option.abilityId, point: pick.point });
    } else if (multi && option.t === 'ability') {
      dispatch({ t: 'ability', unit: pick.unit, abilityId: option.abilityId, targets: chosen });
    } else if (eruption && option.t === 'ability') {
      dispatch({
        t: 'ability',
        unit: pick.unit,
        abilityId: option.abilityId,
        target: pick.target ?? targets[0],
        rageDice: dice,
        ...(weapon ? { weaponId: weapon } : {}),
      });
    } else {
      runOption(pick.unit, option, pick.target ?? undefined);
    }
    setPick(null);
  };

  return (
    <div className="panel ability-panel" data-testid="ability-panel">
      <header>
        <h2 className="panel-title">{optionLabel(pick.unit, option)}</h2>
        <p className="panel-hint">
          {unit.name}
          {needsPoint && ` · ${tapWord().toLowerCase()} a spot on the board within ${pointRange}"`}
          {needsTarget &&
            (multi
              ? ` · ${chosen.length} of up to ${maxTargets} targets`
              : ` · ${tapWord().toLowerCase()} a highlighted unit or a name`)}
        </p>
      </header>
      <div className="ability-text">
        {ability ? (
          <AbilityView ability={ability} />
        ) : eruption ? (
          <p>
            <strong>Eruption of Fury.</strong> Spend 1 to {maxRage} rage dice: one combat attack per
            die with the chosen melee weapon, no critical hits. Each unmodified 6 inflicts D3 mortal
            damage on every enemy unit in combat with this unit and raises the opponent&apos;s fury;
            each unmodified 1 inflicts D3 mortal damage on this unit.
          </p>
        ) : option.t === 'command' ? (
          <p>
            <strong>{COMMAND_NAMES[option.command]}.</strong> {COMMANDS[option.command].effect}
          </p>
        ) : null}
        {HOW[kind] && <p className="muted small">{HOW[kind]}</p>}
      </div>
      {needsTarget && (
        <>
          <div
            className="ready"
            data-testid="ability-targets"
            role={multi ? 'group' : 'radiogroup'}
            aria-label={multi ? `Targets, up to ${maxTargets}` : 'Target'}
          >
            {targets.map((id) => {
              const on = multi ? chosen.includes(id) : pick.target === id;
              return (
                <button
                  key={id}
                  role={multi ? 'checkbox' : 'radio'}
                  aria-checked={on}
                  disabled={
                    multi && !on && (chosen.length >= maxTargets || !canAddAbilityTarget(pick, id))
                  }
                  className={`chip ${on ? 'chosen' : ''} ${
                    state.units[id]?.owner === unit.owner ? '' : 'enemy'
                  }`}
                  data-target={id}
                  onClick={() =>
                    setPick(multi ? toggleAbilityTarget(pick, id) : { ...pick, target: id })
                  }
                >
                  {labels.get(id)}
                </button>
              );
            })}
          </div>
          {multi && (
            <p className="muted small" data-testid="ability-target-count">
              {chosen.length} of up to {maxTargets} targets picked
            </p>
          )}
        </>
      )}
      {needsPoint && (
        <p className="muted small" data-testid="ability-point">
          {pick.point
            ? 'Spot picked: tap elsewhere in the ring to move it.'
            : `No spot picked yet: ${tapWord().toLowerCase()} inside the ring.`}
        </p>
      )}
      {eruption && (
        <div className="rage-choice" data-testid="rage-choice">
          <div className="stepper" role="group" aria-label="Rage dice">
            <span className="stepper-label">Rage dice</span>
            <button
              className="btn"
              aria-label="Fewer rage dice"
              disabled={dice <= 1}
              onClick={() => setRage(Math.max(1, dice - 1))}
            >
              −
            </button>
            <span className="stepper-value" data-testid="rage-dice">
              {dice}
            </span>
            <button
              className="btn"
              aria-label="More rage dice"
              disabled={dice >= maxRage}
              onClick={() => setRage(Math.min(maxRage, dice + 1))}
            >
              +
            </button>
            <span className="muted small">of {maxRage}</span>
          </div>
          {weapons.length > 1 && (
            <div className="ready" role="radiogroup" aria-label="Weapon" data-testid="rage-weapons">
              {weapons.map((w) => (
                <button
                  key={w.id}
                  role="radio"
                  aria-checked={weapon === w.id}
                  className={`chip ${weapon === w.id ? 'chosen' : ''}`}
                  data-weapon={w.id}
                  onClick={() => setWeaponId(w.id)}
                >
                  {w.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="confirm-row">
        <button className="btn" onClick={() => setPick(null)} data-testid="ability-cancel">
          Cancel
        </button>
        <button
          className="btn primary grow"
          disabled={!ready}
          onClick={confirm}
          data-testid="ability-confirm"
        >
          {VERB[kind] ?? `Use · ${option.t === 'command' ? option.cost : 0} CP`}
          {option.t === 'ability' && option.targetValue ? ` · needs ${option.targetValue}+` : ''}
        </button>
      </div>
    </div>
  );
}
