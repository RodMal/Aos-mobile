/** A generic reaction. */
import { useEffect, useState } from 'react';
import type { Decision } from '../../engine/index.js';
import {
  ARK_OF_SOTEK_ID,
  ARMOUR_CRUNCHER_ID,
  ARMOUR_CRUNCHER_ROLL_ID,
  BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
  CELESTIAL_CONDUIT_ID,
  BLOOD_FRENZY_ID,
  MAIM_AND_TEAR_ID,
  THUNDEROUS_ROAR_ID,
  COATL_FAMILIAR_ID,
  GROUNDSHAKER_ID,
  HUNTMASTERS_STRIKE_ID,
  LIFEBLOOM_ID,
  LIVING_BATTERING_RAM_ID,
  MERCILESS_AMBUSH_ID,
  RHYTHM_OF_THE_CHASE_ID,
  SCYTHING_BLADE_ID,
  STAR_VENOM_ID,
  VENOMITE_SWARM_ID,
  VENGEFUL_FOREST_SPIRITS_ID,
  WYLDWOOD_REVENANTS_ID,
} from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { COMMAND_NAMES, reactionText, triggerUnit } from '../game/eventText.js';
import { logContext } from '../game/engine.js';
import { useGameState, useHuman } from '../game/hooks.js';
import { canAddAbilityTarget, useUi } from '../game/uiStore.js';
import { EndOfTurnNote, Modal, PeekBar } from './Modal.js';

/** A reaction: the choices, plus a way to look at the board (and the units named) first. */
export function ReactionPrompt({ d }: { d: Extract<Decision, { kind: 'reaction' }> }) {
  const state = useGameState();
  const human = useHuman();
  const [peek, setPeek] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [ark, setArk] = useState<string[]>([]);
  const cp = state.players[human].cp;
  const trigger = triggerUnit(d.trigger);
  const listed = [...new Set(d.options.map((o) => o.unit))];
  const setFlagged = useUi((s) => s.setFlagged);
  useEffect(() => {
    setFlagged([trigger, picked, hot].filter((x): x is string => !!x && !!state.units[x]));
    return () => setFlagged([]);
  }, [trigger, picked, hot, state, setFlagged]);
  // A reaction is due: whatever drawer is open (the log, say) closes so it cannot hide it.
  useEffect(() => {
    useUi.getState().openDrawer(null);
  }, []);
  const show = (id: string) => {
    setPicked(id);
    useUi.getState().moveCamera({ kind: 'unit', unit: id, zoom: false, onlyIfHidden: true });
  };
  if (peek) {
    return <PeekBar onReopen={() => setPeek(false)} />;
  }
  return (
    <Modal title="Reaction" testId="reaction">
      <p data-testid="reaction-text">{reactionText(d.trigger, logContext(state.units))}</p>
      {d.trigger === 'end:turn' && <EndOfTurnNote />}
      <div className="row-chips" role="group" aria-label="Units">
        {[...(trigger ? [trigger] : []), ...listed.filter((id) => id !== trigger)].map((id) => (
          <button
            key={id}
            className={`chip ${state.units[id]?.owner === human ? '' : 'enemy'} ${picked === id ? 'chosen' : ''}`}
            data-reaction-unit={id}
            aria-pressed={picked === id}
            onClick={() => show(id)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setHot(id)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setHot(null)}
          >
            {state.units[id]?.name ?? id}
          </button>
        ))}
      </div>
      <div className="stack">
        <button className="btn wide" data-testid="reaction-see-map" onClick={() => setPeek(true)}>
          See the map
        </button>
        {d.options.map((o, i) => {
          const unitName = state.units[o.unit]?.name ?? o.unit;
          const hover = {
            onPointerEnter: () => setHot(o.unit),
            onPointerLeave: () => setHot(null),
          };
          if (o.ability === 'unbind') {
            return (
              <button
                key={i}
                className="btn wide"
                {...hover}
                onClick={() => dispatch({ t: 'ability', unit: o.unit, abilityId: 'unbind' })}
              >
                Unbind · {unitName} · Free
              </button>
            );
          }
          if (o.ability === 'huntmastersStrike') {
            return (
              <button
                key={i}
                className="btn wide"
                data-testid="huntmasters-strike"
                {...hover}
                onClick={() =>
                  dispatch({
                    t: 'ability',
                    unit: o.unit,
                    abilityId: HUNTMASTERS_STRIKE_ID,
                  })
                }
              >
                Huntmaster&apos;s Strike · {unitName} · Free
              </button>
            );
          }
          if (o.ability === 'rhythmOfTheChase') {
            return (o.targets ?? []).map((target) => (
              <button
                key={`${i}-${target}`}
                className="btn wide"
                data-testid="rhythm-of-the-chase"
                {...hover}
                onClick={() =>
                  dispatch({
                    t: 'ability',
                    unit: o.unit,
                    abilityId: RHYTHM_OF_THE_CHASE_ID,
                    target,
                  })
                }
              >
                Rhythm of the Chase · {unitName} on {state.units[target]?.name ?? target} · Free
              </button>
            ));
          }
          if (o.ability === 'scythingBlade') {
            return (
              <button
                key={i}
                className="btn wide"
                data-testid="scything-blade"
                {...hover}
                onClick={() =>
                  dispatch({ t: 'ability', unit: o.unit, abilityId: SCYTHING_BLADE_ID })
                }
              >
                Scything Blade (move in a straight line, D6 mortal damage on 2+) · {unitName} · Free
              </button>
            );
          }
          if (o.ability === 'lifebloom') {
            return (
              <button
                key={i}
                className="btn wide"
                data-testid="lifebloom"
                {...hover}
                onClick={() => dispatch({ t: 'ability', unit: o.unit, abilityId: LIFEBLOOM_ID })}
              >
                Lifebloom (heal 2D6) · {unitName} · Free
              </button>
            );
          }
          if (o.ability === 'bloodFrenzy') {
            return (
              <button
                key={i}
                className="btn wide"
                data-testid="blood-frenzy"
                {...hover}
                onClick={() => dispatch({ t: 'ability', unit: o.unit, abilityId: BLOOD_FRENZY_ID })}
              >
                Blood Frenzy (3+ for Strike-first) · {unitName} · Free
              </button>
            );
          }
          if (o.ability === 'vengefulForestSpirits') {
            return (
              <button
                key={i}
                className="btn wide"
                data-testid="vengeful-forest-spirits"
                {...hover}
                onClick={() =>
                  dispatch({ t: 'ability', unit: o.unit, abilityId: VENGEFUL_FOREST_SPIRITS_ID })
                }
              >
                Vengeful Forest Spirits (D3 mortal damage on 2+ to {(o.targets ?? []).length} enemy{' '}
                {(o.targets ?? []).length === 1 ? 'unit' : 'units'} within 3&quot;) · Free
              </button>
            );
          }
          if (o.ability === 'arkOfSotek' || o.ability === 'oubliette') {
            const oubliette = o.ability === 'oubliette';
            const max = o.maxTargets ?? 1;
            const mine = ark.filter((t) => o.targets?.includes(t));
            return (
              <div
                key={i}
                className="stack"
                data-testid={oubliette ? 'bound-oubliette' : 'ark-of-sotek'}
              >
                <div
                  className="row-chips"
                  role="group"
                  aria-label={`${oubliette ? 'Bound for the Great Oubliette' : 'Ark of Sotek'} targets, up to ${max}`}
                >
                  {(o.targets ?? []).map((t) => (
                    <button
                      key={t}
                      className={`chip enemy ${mine.includes(t) ? 'chosen' : ''}`}
                      aria-pressed={mine.includes(t)}
                      disabled={
                        !mine.includes(t) &&
                        (mine.length >= max ||
                          !canAddAbilityTarget({ option: o, targets: mine }, t))
                      }
                      onClick={() =>
                        setArk(mine.includes(t) ? mine.filter((x) => x !== t) : [...mine, t])
                      }
                    >
                      {state.units[t]?.name ?? t}
                    </button>
                  ))}
                </div>
                <button
                  className="btn wide"
                  data-testid={oubliette ? 'bound-oubliette-use' : 'ark-of-sotek-use'}
                  disabled={mine.length === 0}
                  {...hover}
                  onClick={() => {
                    dispatch({
                      t: 'ability',
                      unit: o.unit,
                      abilityId: oubliette ? BOUND_FOR_THE_GREAT_OUBLIETTE_ID : ARK_OF_SOTEK_ID,
                      targets: mine,
                    });
                    setArk([]);
                  }}
                >
                  {oubliette ? 'Bound for the Great Oubliette' : 'Ark of Sotek'} · {unitName} ·{' '}
                  {mine.length} of up to {max} targets · Free
                </button>
              </div>
            );
          }
          if (
            o.ability === 'livingBatteringRam' ||
            o.ability === 'groundshaker' ||
            o.ability === 'venomiteSwarm' ||
            o.ability === 'thunderousRoar' ||
            o.ability === 'maimAndTear' ||
            o.ability === 'armourCruncher' ||
            o.ability === 'armourCruncherRoll'
          ) {
            const [name, abilityId, testId] = {
              livingBatteringRam: [
                'Living Battering Ram',
                LIVING_BATTERING_RAM_ID,
                'living-battering-ram',
              ],
              groundshaker: ['Groundshaker', GROUNDSHAKER_ID, 'groundshaker'],
              venomiteSwarm: ['Venomite Swarm', VENOMITE_SWARM_ID, 'venomite-swarm'],
              thunderousRoar: [
                'Thunderous Roar (3+: no commands)',
                THUNDEROUS_ROAR_ID,
                'thunderous-roar',
              ],
              maimAndTear: ['Maim and Tear', MAIM_AND_TEAR_ID, 'maim-and-tear'],
              armourCruncher: [
                'Armour Cruncher (spend a rage dice)',
                ARMOUR_CRUNCHER_ID,
                'armour-cruncher',
              ],
              armourCruncherRoll: [
                'Armour Cruncher (roll a dice)',
                ARMOUR_CRUNCHER_ROLL_ID,
                'armour-cruncher-roll',
              ],
            }[o.ability] as [string, string, string];
            return (o.targets ?? []).map((target) => (
              <button
                key={`${i}-${target}`}
                className="btn wide"
                data-testid={testId}
                {...hover}
                onClick={() => dispatch({ t: 'ability', unit: o.unit, abilityId, target })}
              >
                {name} · {unitName} on {state.units[target]?.name ?? target} · Free
              </button>
            ));
          }
          if (o.ability === 'pack' && o.abilityId) {
            const abilityId = o.abilityId;
            const targets = o.targets ?? [];
            if (targets.length === 0) {
              return (
                <button
                  key={i}
                  className="btn wide"
                  data-testid="pack-ability"
                  {...hover}
                  onClick={() => dispatch({ t: 'ability', unit: o.unit, abilityId })}
                >
                  {o.name ?? abilityId} · {unitName} · Free
                </button>
              );
            }
            return targets.map((target) => (
              <button
                key={`${i}-${target}`}
                className="btn wide"
                data-testid="pack-ability"
                {...hover}
                onClick={() => dispatch({ t: 'ability', unit: o.unit, abilityId, target })}
              >
                {o.name ?? abilityId} · {unitName} on {state.units[target]?.name ?? target} · Free
              </button>
            ));
          }
          if (o.ability === 'starVenom') {
            return (o.targets ?? []).map((target) => (
              <button
                key={`${i}-${target}`}
                className="btn wide"
                data-testid="star-venom"
                {...hover}
                onClick={() =>
                  dispatch({ t: 'ability', unit: o.unit, abilityId: STAR_VENOM_ID, target })
                }
              >
                Star-venom · {unitName} on {state.units[target]?.name ?? target} · Free
              </button>
            ));
          }
          if (o.ability === 'mercilessAmbush') {
            return (
              <button
                key={i}
                className="btn wide"
                data-testid="merciless-ambush-confirm"
                disabled={o.cost > cp}
                {...hover}
                onClick={() =>
                  dispatch({ t: 'ability', unit: o.unit, abilityId: MERCILESS_AMBUSH_ID })
                }
              >
                Merciless Ambush · {unitName} · {o.cost} CP · roll the charge
              </button>
            );
          }
          if (o.ability === 'wyldwoodRevenants') {
            return (
              <button
                key={i}
                className="btn wide"
                data-testid="wyldwood-revenants"
                {...hover}
                onClick={() =>
                  dispatch({ t: 'ability', unit: o.unit, abilityId: WYLDWOOD_REVENANTS_ID })
                }
              >
                Wyldwood Revenants (re-roll the 1) · {unitName} · Free
              </button>
            );
          }
          if (o.ability === 'celestialConduit' || o.ability === 'coatlFamiliar') {
            const conduit = o.ability === 'celestialConduit';
            return (
              <button
                key={i}
                className="btn wide"
                data-testid={conduit ? 'celestial-conduit' : 'coatl-familiar'}
                {...hover}
                onClick={() =>
                  dispatch({
                    t: 'ability',
                    unit: o.unit,
                    abilityId: conduit ? CELESTIAL_CONDUIT_ID : COATL_FAMILIAR_ID,
                  })
                }
              >
                {conduit ? 'Celestial Conduit' : 'Coatl Familiar (add D6)'} · {unitName} · Free
              </button>
            );
          }
          if (!o.command) return null;
          const command = o.command;
          return (
            <button
              key={i}
              className="btn wide"
              disabled={o.cost > cp}
              {...hover}
              onClick={() => dispatch({ t: 'command', command, unit: o.unit })}
            >
              {COMMAND_NAMES[command]} · {unitName} · {o.cost} CP
            </button>
          );
        })}
        <button className="btn primary wide" onClick={() => dispatch({ t: 'pass' })}>
          Skip
        </button>
      </div>
    </Modal>
  );
}
