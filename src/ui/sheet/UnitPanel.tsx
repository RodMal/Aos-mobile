/** A selected unit: compact card, actions from the engine, and the expandable warscroll. */
import { useMemo } from 'react';
import { TIME_FLOW_REROLL_ID, type UnitOption, type UnitState } from '../../engine/index.js';
import { useUnitNames } from '../board/layers.js';
import { chargeOdds, oddsText, reachText } from '../game/chargeOdds.js';
import { engine, playerName, scenario } from '../game/engine.js';
import { endPhase, optionLabel, phaseName, runOption } from '../game/actions.js';
import { useGameState, useHuman, useHumanDecision } from '../game/hooks.js';
import { useUi } from '../game/uiStore.js';
import { fightWord } from '../game/fightStatus.js';
import { WYLDWOOD_OUTLINES } from '../../data/wyldwood.js';
import { grudgeMarks } from '../../rules/factions/khazaliteHolds.js';
import { delusionsOf } from '../../rules/factions/fleshEaterCore.js';
import { jawzMarks } from '../../rules/factions/ironjawzCore.js';
import { krewMarks } from '../../rules/factions/kruleboyzCore.js';
import { tidesOf } from '../../rules/factions/idonethHeroes.js';
import { scriptureOf } from '../../rules/factions/luminethCore.js';
import { Icon } from '../components/Icon.js';
import { FullCard, StatLine } from '../components/UnitCard.js';
import { ReadyUnits } from './DecisionPanel.js';

/** A small silhouette of a Wyldwood crescent piece, for choosing which to set up. */
function PieceShape({ piece }: { piece: number }) {
  const pts = WYLDWOOD_OUTLINES[piece - 1];
  if (!pts) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  return (
    <svg
      className="piece-shape"
      data-testid="piece-shape"
      width={24}
      height={24}
      viewBox={`${x0} ${y0} ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      style={{ marginRight: 8, verticalAlign: 'middle' }}
    >
      <polygon points={pts.map((p) => p.join(',')).join(' ')} fill="currentColor" />
    </svg>
  );
}

/** A charge roll, or the re-roll of one that failed (not of a Merciless Ambush: no charge follows). */
function rollsCharge(o: UnitOption, unit?: UnitState): boolean {
  if (unit?.ambushRolled) return false;
  return (
    o.t === 'charge' ||
    (o.t === 'command' && o.command === 'forwardToVictory') ||
    (o.t === 'ability' && o.abilityId === TIME_FLOW_REROLL_ID)
  );
}

function OptionButton({
  unitId,
  o,
  className,
  odds,
}: {
  unitId: string;
  o: UnitOption;
  className: string;
  /** What the roll needs and its chance, for a charge. */
  odds?: string;
}) {
  const setAbilityPick = useUi((s) => s.setAbilityPick);
  const moveCamera = useUi((s) => s.moveCamera);
  const opens = o.t === 'ability' || (o.t === 'command' && (o.targets?.length ?? 0) > 0);
  return (
    <button
      className={`btn ${className} ${odds ? 'with-odds' : ''}`}
      onClick={() => {
        // Abilities and targeted commands open a panel with their text and targets;
        // everything else acts at once.
        if (opens) {
          const targets = o.targets ?? [];
          setAbilityPick({
            unit: unitId,
            option: o,
            target: targets.length === 1 ? targets[0]! : null,
          });
          if (targets.length > 0) moveCamera({ kind: 'frame', units: [unitId, ...targets] });
        } else runOption(unitId, o);
      }}
      data-action={o.t === 'move' ? o.kind : o.t}
      data-ability={o.t === 'ability' ? o.abilityId : undefined}
    >
      {o.t === 'ability' && o.abilityId === 'awakened-wyldwood-setup' && o.choice && (
        <PieceShape piece={Number(o.choice)} />
      )}
      {optionLabel(unitId, o)}
      {odds && (
        <span className="odds" data-testid="charge-odds">
          {odds}
        </span>
      )}
    </button>
  );
}

export function UnitPanel({ unitId }: { unitId: string }) {
  const state = useGameState();
  const human = useHuman();
  const decision = useHumanDecision();
  const expanded = useUi((s) => s.sheetExpanded);
  const setExpanded = useUi((s) => s.setSheetExpanded);
  const select = useUi((s) => s.select);
  const unit = state.units[unitId];
  const options = useMemo(
    () => (decision ? engine.unitOptions(state, unitId) : []),
    [decision, state, unitId],
  );
  const names = useUnitNames(state);
  const roll = options.find((o) => rollsCharge(o, unit));
  const odds = useMemo(
    () => (roll && unit ? chargeOdds(scenario, state, unit, roll.t !== 'charge') : null),
    [roll, state, unit],
  );
  const oddsFor = (o: UnitOption) => (odds && rollsCharge(o, unit) ? oddsText(odds) : undefined);
  if (!unit) return null;
  // Moves and attacks are buttons; spells, abilities and commands are a list below them.
  const basic = options.filter((o) => o.t !== 'ability' && o.t !== 'command');
  const special = options.filter((o) => o.t === 'ability' || o.t === 'command');
  const mine = unit.owner === human;
  const effects = state.effects?.filter((e) => e.targetUnit === unit.id) ?? [];
  const ritualPoints = unit.ritualPoints ?? 0;
  const slivers = state.emberstoneSlivers?.[unit.id] ?? 0;
  const grudges = grudgeMarks(engine.scenario, state, unit);
  const scripture = scriptureOf(engine.scenario, state, unit);
  const tides = tidesOf(engine.scenario, state, unit);
  const delusions = delusionsOf(engine.scenario, state, unit);
  const marks = [...jawzMarks(state, unit), ...krewMarks(engine.scenario, state, unit)];
  const status =
    unit.status !== 'battlefield'
      ? unit.status === 'destroyed'
        ? 'Destroyed'
        : unit.inAmbush
          ? 'In reserve in ambush'
          : 'In reserve'
      : [
          unit.moved &&
            `${unit.moved === 'normal' ? 'moved' : unit.moved === 'run' ? 'ran' : 'retreated'}`,
          unit.charged && 'charged',
          unit.shot && 'shot',
          fightWord(state, unit) || false,
        ]
          .filter(Boolean)
          .join(' · ');
  return (
    <div className="panel unit-panel" data-testid="unit-panel" data-unit={unitId}>
      <header className="unit-head">
        <span className={`side-mark ${mine ? 'friendly' : 'enemy'}`} aria-hidden="true" />
        <div className="unit-title">
          <h2 className="panel-title" data-testid="unit-name">
            {unit.name}
          </h2>
          <p className="panel-hint">
            {mine ? 'Yours' : playerName(unit.owner)}
            {status ? ` · ${status}` : ''}
          </p>
        </div>
        <button
          className="btn small-btn details-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          data-testid="details-toggle"
        >
          Warscroll
          <span className={`chev ${expanded ? 'up' : ''}`}>
            <Icon name="chevron" size={16} />
          </span>
        </button>
        <button className="icon-btn" aria-label="Close" onClick={() => select(null)}>
          <Icon name="close" />
        </button>
      </header>
      <StatLine unit={unit} />
      {(ritualPoints > 0 ||
        slivers > 0 ||
        grudges > 0 ||
        scripture !== '' ||
        tides.length > 0 ||
        delusions.length > 0 ||
        marks.length > 0 ||
        effects.length > 0) && (
        <div className="ready tags" data-testid="unit-effects">
          {ritualPoints > 0 && <span className="chip">Ritual {ritualPoints}</span>}
          {grudges > 0 && (
            <span className="chip" data-testid="grudge-marks">
              {grudges === 1 ? '1 grudge mark' : `${grudges} grudge marks`}
            </span>
          )}
          {scripture && (
            <span className="chip" data-testid="battle-scripture">
              Runes: {scripture}
            </span>
          )}
          {tides.map((t) => (
            <span key={t} className="chip" data-testid="tides">
              {t}
            </span>
          ))}
          {marks.map((m) => (
            <span key={m} className="chip" data-testid="orruk-mark">
              {m}
            </span>
          ))}
          {delusions.map((d) => (
            <span key={d} className="chip" data-testid="delusion">
              Delusion: {d}
            </span>
          ))}
          {marks.map((m) => (
            <span key={m} className="chip" data-testid="jawz-marks">
              {m}
            </span>
          ))}
          {slivers > 0 && <span className="chip">Emberstone {slivers}</span>}
          {effects.map((eff, i) => (
            <span key={`${eff.id}-${i}`} className="chip">
              {eff.name}
            </span>
          ))}
        </div>
      )}
      {mine && options.length > 0 && (
        <div className="unit-actions" data-testid="unit-actions">
          {basic.length > 0 && (
            <div className="actions">
              {basic.map((o, k) => (
                <OptionButton
                  key={k}
                  unitId={unitId}
                  o={o}
                  className={k === 0 ? 'primary' : ''}
                  odds={oddsFor(o)}
                />
              ))}
            </div>
          )}
          {odds && (
            <p className="charge-reach" data-testid="charge-reach">
              {`${odds.dice}D6. ${reachText(odds, (id) => names.get(id) ?? id)}`}
            </p>
          )}
          {special.length > 0 && (
            <div className="option-list">
              {special.map((o, k) => (
                <OptionButton
                  key={k}
                  unitId={unitId}
                  o={o}
                  className="option-row"
                  odds={oddsFor(o)}
                />
              ))}
            </div>
          )}
        </div>
      )}
      {/* This unit has nothing to do: point at the ones that do, so the prompt is not hidden. */}
      {options.length === 0 && (decision?.kind === 'main' || decision?.kind === 'fightPick') && (
        <ReadyUnits
          label={decision.kind === 'fightPick' ? 'Can fight' : 'Can act'}
          only={decision.kind === 'fightPick' ? 'fight' : undefined}
        />
      )}
      {options.length === 0 && decision?.kind === 'main' && (
        <button className="btn primary wide" onClick={endPhase} data-testid="end-phase">
          End {phaseName(decision.phase).toLowerCase()} phase
        </button>
      )}
      {expanded && <FullCard unit={unit} />}
    </div>
  );
}
