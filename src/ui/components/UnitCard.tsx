/** Unit cards: a compact stat line and the full warscroll. */
import { aliveCount, type UnitState } from '../../engine/index.js';
import { countModels, startingSize } from '../../engine/addedModels.js';
import { diceText, type UnitProfile, type Weapon } from '../../data/profile.js';
import { displayKeyword } from '../../data/markup.js';
import { profileFor, scenario } from '../game/engine.js';
import { useGameState } from '../game/hooks.js';
import { effectiveWard } from '../../engine/abilities/effects.js';
import { moveOf } from '../../rules/factions/seraphon.js';
import { AbilityView } from './AbilityView.js';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="stat">
      <span className="stat-label">{label}</span> <span className="stat-value">{value}</span>
    </span>
  );
}

function moveText(p: UnitProfile, move: number): string {
  if (p.moveDice) return `${diceText(p.moveDice)}"`;
  return p.move > 0 ? `${move}"` : '–';
}

/** The unit's characteristics on one line, and how much of it is left. */
export function StatLine({ unit }: { unit: UnitState }) {
  const p = profileFor(unit);
  const state = useGameState();
  const alive = aliveCount(unit);
  const ward = effectiveWard(scenario, state, unit);
  return (
    <div className="stats" data-testid="stat-line">
      <Stat label="Move" value={moveText(p, moveOf(scenario, state, unit))} />
      <Stat label="Health" value={String(p.health)} />
      <Stat label="Save" value={p.save >= 7 ? '–' : `${p.save}+`} />
      <Stat label="Control" value={String(p.control)} />
      {ward !== undefined && <Stat label="Ward" value={`${ward}+`} />}
      {unit.models.length > 1 && <Stat label="Models" value={`${alive}/${startingSize(unit)}`} />}
      {unit.addedFrom !== undefined && (
        <Stat
          label="Horrors"
          value={`${countModels(unit, 'started')} Blue, ${countModels(unit, 'added')} Brimstone`}
        />
      )}
      {unit.damage > 0 && <Stat label="Damage" value={String(unit.damage)} />}
    </div>
  );
}

function WeaponRows({ weapons, title }: { weapons: Weapon[]; title: string }) {
  if (weapons.length === 0) return null;
  const ranged = weapons[0]!.kind === 'ranged';
  return (
    <table className="weapons">
      <thead>
        <tr>
          <th className="w-name">{title}</th>
          {ranged && <th>Rng</th>}
          <th>Atk</th>
          <th>Hit</th>
          <th>Wnd</th>
          <th>Rnd</th>
          <th>Dmg</th>
        </tr>
      </thead>
      <tbody>
        {weapons.map((w) => (
          <tr key={w.id}>
            <td className="w-name">
              {w.name}
              {w.abilityText.length > 0 && (
                <span className="w-abilities">{w.abilityText.join(', ')}</span>
              )}
            </td>
            {ranged && <td>{w.range}"</td>}
            <td>{diceText(w.attacks)}</td>
            <td>{w.hit >= 7 ? '–' : `${w.hit}+`}</td>
            <td>{w.wound >= 7 ? '–' : `${w.wound}+`}</td>
            <td>{w.rend ? `-${w.rend}` : '–'}</td>
            <td>{diceText(w.damage)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Everything printed on the warscroll, plus this unit's enhancements. */
export function FullCard({ unit }: { unit: UnitState }) {
  const p = profileFor(unit);
  const armyUnit = scenario.armies[unit.owner].units[unit.armyIndex];
  const enhancements = armyUnit?.enhancements ?? [];
  return (
    <div className="full-card" data-testid="full-card">
      <WeaponRows weapons={p.weapons.filter((w) => w.kind === 'ranged')} title="Ranged weapons" />
      <WeaponRows weapons={p.weapons.filter((w) => w.kind === 'melee')} title="Melee weapons" />
      {p.abilities.length > 0 && <h3 className="section-title">Abilities</h3>}
      {p.abilities.map((a) => (
        <AbilityView key={a.id} ability={a} />
      ))}
      {enhancements.length > 0 && <h3 className="section-title">Enhancements</h3>}
      {enhancements.map((e) => (
        <AbilityView key={e.ability.id} ability={e.ability} />
      ))}
      <p className="keywords unit-keywords">{p.keywords.map(displayKeyword).join(' · ')}</p>
      <p className="muted small">
        {p.points} points{p.reinforced ? ' · reinforced' : ''}
        {armyUnit?.general ? ' · general' : ''}
      </p>
    </div>
  );
}
