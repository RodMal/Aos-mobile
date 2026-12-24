/** Placing a unit (move, run, retreat, charge, pile-in): status, re-form tools, confirm. */
import { useMemo } from 'react';
import { HIDDEN_HUNTERS_ID } from '../../engine/abilities/seraphon.js';
import { reserveDeployDef } from '../../engine/reserve.js';
import { commandBlocker } from '../../rules/core/commands.js';
import { TIME_FLOW_REROLL_ID, timeFlowReroll, type UnitState } from '../../engine/index.js';
import { DEPLOY_CHOICE } from '../../engine/deployment.js';
import { dispatch } from '../game/actions.js';
import { beginDraft, editDraft, engageDraft, isChameleon } from '../game/draftActions.js';
import { chargeOdds, oddsText } from '../game/chargeOdds.js';
import { scenario } from '../game/engine.js';
import { inches } from '../game/eventText.js';
import { useDecision, useGameState } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import {
  faceEnemy,
  maxDistance,
  reformDraft,
  rotateDraft,
  setUpLimits,
  setUpReach,
} from '../game/placementEdit.js';
import { useUi } from '../game/uiStore.js';
import { Icon } from '../components/Icon.js';
import { finePointer, tapWord } from '../components/pointer.js';

const TITLES: Record<string, string> = {
  normal: 'Move',
  run: 'Run',
  retreat: 'Retreat',
  charge: 'Charge',
  pileIn: 'Pile in',
  summon: 'Set up manifestation',
  powerThrough: 'Power Through',
  deploy: 'Deploy',
  setUp: 'Set up',
  replacement: 'Set up replacement',
};

function Tool({
  icon,
  label,
  onClick,
  pressed,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  pressed?: boolean;
}) {
  return (
    <button
      className={`tool ${pressed ? 'on' : ''}`}
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

/** A re-roll can also fail a charge that is in range now, so its odds stand on the button. */
function RerollOdds({ unit }: { unit: UnitState }) {
  const state = useGameState();
  const text = useMemo(() => oddsText(chargeOdds(scenario, state, unit, true)), [state, unit]);
  return (
    <span className="odds" data-testid="charge-odds">
      {text}
    </span>
  );
}

export function PlacePanel() {
  const draft = useUi((s) => s.draft);
  const setDraft = useUi((s) => s.setDraft);
  const state = useGameState();
  const d = useDecision();
  if (!draft || !d || d.kind !== 'place') return null;
  const unit = state.units[draft.unit]!;
  // A set-up has no move distance (the models stand where the unit was slain).
  const dist =
    d.reason === 'replacement' || d.reason === 'relocate'
      ? 0
      : maxDistance(scenario, state, draft.placement);
  const first = draft.violations[0];
  // A summoned manifestation is measured from its caster, not from where it was suggested.
  const reach = setUpReach(scenario, state, draft.placement);
  const fromCaster = reach
    ? `${inches(Math.round(reach.dist * 10) / 10)} from ${reach.caster.name} (max ${inches(reach.range)})`
    : null;
  const setUp = setUpLimits(scenario, state, draft.placement);
  const top = state.stack[state.stack.length - 1];
  const n = draft.placement.models.length;
  const diceText =
    d.dice.length > 0
      ? ` · rolled ${d.dice.join(' + ')}${d.dice.length > 1 ? ` = ${d.dice.reduce((a, b) => a + b, 0)}` : ''}`
      : '';
  const passLabel =
    d.reason === 'pileIn'
      ? 'Skip'
      : d.reason === 'charge'
        ? 'Give up'
        : d.reason === 'run'
          ? 'Stay put'
          : 'Cancel';
  const note =
    d.reason === 'deploy'
      ? 'Drag or rotate to set up wholly within the green area: your territory, at least 9" from the enemy\'s.'
      : d.reason === 'charge'
        ? 'Placed in contact with the nearest enemy. Drag to choose another spot within ½" of an enemy unit.'
        : d.reason === 'pileIn' && d.free
          ? `Free pile-in: you are no longer in combat, so each model may move up to ${inches(d.allowance)} in any direction.`
          : d.reason === 'pileIn'
            ? `Piled in towards the nearest enemy. Each model may move up to ${inches(d.allowance)} and must not end further from it.`
            : d.reason === 'summon'
              ? 'Drag to set up wholly within range of the caster, then confirm.'
              : d.reason === 'relocate'
                ? 'Drag to set up again where the ability allows, then confirm. Skip leaves the unit where it stands.'
                : d.reason === 'replacement'
                  ? 'Drag to set up within the limits below, then confirm. Cancel takes it back.'
                  : d.reason === 'setUp'
                    ? 'Drag or rotate: more than 3" from objectives and enemy units, 12" from your other Wyldwoods, 1" from other terrain.'
                    : d.reason === 'powerThrough'
                      ? 'Move up to your allowance. You may stay in combat with the units you were fighting, or leave, but not enter combat with any other unit.'
                      : top?.t === 'place' && top.by !== undefined
                        ? `You move this enemy unit, up to ${inches(d.allowance)}. Drag it anywhere, then confirm.`
                        : top?.t === 'place' && top.endInOvergrowth
                          ? 'The move must end within your creeping overgrowth and not in combat.'
                          : draft.adjust
                            ? `${tapWord()} a model, then drag anywhere to move it.`
                            : finePointer()
                              ? 'Drag anywhere to move the unit. The wheel zooms; Enter confirms.'
                              : 'Drag anywhere to move the unit. Two fingers pan and zoom.';
  // A set-up is not a move: no distance to spend, none to report.
  const settingUp = ['deploy', 'summon', 'setUp', 'replacement', 'relocate'].includes(d.reason);
  const canForwardToVictory =
    d.reason === 'charge' &&
    !unit.chargeRerolled &&
    !commandBlocker(state, d.player, 'forwardToVictory', unit) &&
    !state.players[d.player].commandsUsed?.includes('forwardToVictory');

  // Increase Time Flow: the charge roll may be re-rolled once (free).
  const ambush = top?.t === 'place' && top.relocate?.kind === 'ambush';
  const canReroll = (d.reason === 'charge' || ambush) && timeFlowReroll(scenario, state, unit);

  const confirm = () => {
    if (draft.violations.length > 0) return;
    if (dispatch({ t: 'place', placement: draft.placement })) setDraft(null);
  };

  return (
    <div className="panel place-panel" data-testid="place-panel">
      <header className="place-head">
        <h2 className="panel-title">
          {d.reason === 'relocate'
            ? `Set up ${unit.name}${unit.status === 'reserve' ? '' : ' again'}`
            : `${TITLES[d.reason] ?? 'Place'} ${unit.name}`}
        </h2>
        <p className="panel-hint">
          {d.reason === 'setUp'
            ? 'Hero phase · anywhere legal'
            : d.reason === 'replacement' || d.reason === 'relocate'
              ? 'Set up · see the limits below'
              : reach
                ? `Wholly within ${inches(reach.range)} of ${reach.caster.name}`
                : Number.isFinite(d.allowance) && !settingUp
                  ? `Up to ${inches(d.allowance)}`
                  : 'Anywhere legal'}
          {diceText}
        </p>
      </header>
      {d.deployChoices && (
        <label className="deploy-next">
          <span>Deploy next</span>
          <select
            className="select"
            data-testid="deploy-next"
            value={d.unit}
            onChange={(e) => {
              if (dispatch({ t: 'choose', value: `${DEPLOY_CHOICE}${e.target.value}` })) {
                setDraft(null);
              }
            }}
          >
            {d.deployChoices.map((r) => (
              <optgroup
                key={r.regiment}
                label={r.regiment === 0 ? "General's regiment" : `Regiment ${r.regiment}`}
              >
                {r.units.map((id) => (
                  <option key={id} value={id}>
                    {state.units[id]!.name}
                    {state.units[id]!.models.length > 1 && ` (${state.units[id]!.models.length})`}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      {/* A fixed height (styles.css): a warning coming or going never moves the buttons below. */}
      <p
        className={`place-status ${first ? 'bad' : dist > 0 ? 'ok' : ''}`}
        data-testid="place-status"
        role="status"
      >
        {first
          ? `${first.message}${fromCaster ? ` ${fromCaster}.` : ''}`
          : fromCaster
            ? `${fromCaster}. Ready to confirm.`
            : dist > 0.05
              ? `${settingUp ? '' : `Moved ${inches(Math.round(dist * 10) / 10)}. `}Ready to confirm.`
              : note}
      </p>
      {setUp && (
        <div className="setup-limits" data-testid="setup-limits">
          <ul>
            {setUp.limits.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          {setUp.nearest && (
            <p
              className={`panel-hint small ${setUp.gap > 0 && setUp.nearest.dist <= setUp.gap + 1e-6 ? 'bad' : ''}`}
              data-testid="setup-nearest"
            >
              {`Nearest enemy: ${setUp.nearest.name}, ${inches(Math.round(setUp.nearest.dist * 10) / 10)} away`}
              {setUp.gap > 0 ? ` (needs more than ${inches(setUp.gap)})` : ''}
            </p>
          )}
        </div>
      )}
      <div className="tools" role="toolbar" aria-label="Formation">
        {(d.reason === 'charge' ||
          d.reason === 'pileIn' ||
          d.reason === 'deploy' ||
          isChameleon(state)) && (
          <Tool
            icon="engage"
            label={d.reason === 'deploy' || isChameleon(state) ? 'Auto' : 'Engage'}
            onClick={() => {
              if (!engageDraft())
                useGame.getState().showToast('No legal position found. Drag the unit.', 'error');
            }}
          />
        )}
        <Tool icon="rotl" label="−15°" onClick={() => editDraft((x) => rotateDraft(x, -15))} />
        <Tool icon="rotr" label="+15°" onClick={() => editDraft((x) => rotateDraft(x, 15))} />
        <Tool
          icon="face"
          label="Face"
          onClick={() => editDraft((x, u, s) => faceEnemy(scenario, s, u, x))}
        />
        {n > 1 && (
          <>
            <Tool
              icon="narrow"
              label="Narrow"
              onClick={() =>
                editDraft((x, u) => reformDraft(scenario, u, x, x.facing, x.frontage - 1))
              }
            />
            <Tool
              icon="wide"
              label="Widen"
              onClick={() =>
                editDraft((x, u) => reformDraft(scenario, u, x, x.facing, x.frontage + 1))
              }
            />
            <Tool
              icon="adjust"
              label="Adjust"
              pressed={draft.adjust}
              onClick={() => setDraft({ ...draft, adjust: !draft.adjust, activeModel: null })}
            />
          </>
        )}
        <Tool icon="reset" label="Reset" onClick={() => beginDraft(state, draft.unit)} />
      </div>
      {canForwardToVictory && (
        <button
          className="btn wide with-odds"
          onClick={() => {
            if (dispatch({ t: 'command', command: 'forwardToVictory', unit: d.unit })) {
              setDraft(null);
            }
          }}
          data-testid="forward-to-victory"
        >
          Forward to Victory · 1 CP
          <RerollOdds unit={unit} />
        </button>
      )}
      {canReroll && (
        <button
          className={`btn wide ${ambush ? '' : 'with-odds'}`}
          onClick={() => {
            if (dispatch({ t: 'ability', unit: d.unit, abilityId: TIME_FLOW_REROLL_ID })) {
              // An ambush keeps the spot the player picked, checked against the new roll.
              if (ambush) editDraft((x) => x);
              else setDraft(null);
            }
          }}
          data-testid="time-flow-reroll"
        >
          {`Re-roll the ${ambush ? 'ambush' : 'charge'} · Increase Time Flow`}
          {!ambush && <RerollOdds unit={unit} />}
        </button>
      )}
      {d.reason === 'deploy' && d.canAmbush && (
        <button
          className="btn wide"
          onClick={() => {
            const abilityId = d.ambushAbilityId ?? HIDDEN_HUNTERS_ID;
            if (dispatch({ t: 'ability', unit: d.unit, abilityId })) {
              setDraft(null);
            }
          }}
          data-testid="hidden-hunters"
        >
          {d.ambushAbilityId && reserveDeployDef(d.ambushAbilityId)
            ? reserveDeployDef(d.ambushAbilityId)!.label
            : d.ambushAbilityId && d.ambushAbilityId !== HIDDEN_HUNTERS_ID
              ? 'Hidden Agent: set up in reserve in hiding'
              : 'Hidden Hunters: set up in reserve in ambush'}
        </button>
      )}
      <div className="confirm-row">
        {d.canPass && (
          <button
            className="btn"
            onClick={() => dispatch({ t: 'pass' }) && setDraft(null)}
            data-testid="place-cancel"
          >
            {passLabel}
          </button>
        )}
        <button
          className="btn primary grow"
          disabled={draft.violations.length > 0}
          onClick={confirm}
          data-testid="place-confirm"
        >
          Confirm
        </button>
      </div>
    </div>
  );
}
