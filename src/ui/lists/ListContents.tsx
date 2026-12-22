/** What is in an army list, to read: its units by regiment, then formation, lores and tactics. */
import { listPoints, type ArmyList } from '../../data/lists.js';
import { regimentNumbers, regimentUnits } from './draft.js';

export function ListContents({ list }: { list: ArmyList }) {
  const points = listPoints(list);
  const extras: [string, string | undefined][] = [
    ['Battle formation', list.formation],
    ['Spell lore', list.spellLore],
    ['Prayer lore', list.prayerLore],
    ['Manifestation lore', list.manifestationLore],
    ['Faction terrain', list.factionTerrain],
    ['Battle tactics', list.tacticCards.join(', ')],
  ];
  return (
    <div className="list-contents" data-testid="list-contents">
      {regimentNumbers(list).map((r) => (
        <div key={r}>
          <h4>{r === 0 ? "General's regiment" : `Regiment ${r}`}</h4>
          <ul>
            {regimentUnits(list, r).map((i) => {
              const u = list.units[i]!;
              const notes = [
                ...(u.reinforced ? ['reinforced'] : []),
                ...(u.enhancements ?? []),
                ...Object.entries(u.weapons ?? {}).map(([name, n]) => `${n} × ${name}`),
              ];
              return (
                <li key={i}>
                  {u.name}
                  {notes.length > 0 && <span className="muted small"> · {notes.join(', ')}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <dl>
        {extras.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt className="muted small">{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      <p className="muted small">{points.total} points in all</p>
    </div>
  );
}
