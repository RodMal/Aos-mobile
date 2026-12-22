/**
 * The army list builder (L3): general, regiments from heroes and the units they may take,
 * reinforcement, enhancements, formation, lores, battle tactic cards and faction terrain, with
 * the points and every reason the list is not legal. One code path; CSS adapts the layout.
 */
import { useMemo, useState } from 'react';
import {
  factionLabel,
  factionOf,
  factionSlugs,
  TACTIC_CARDS,
  type FactionSlug,
} from '../../data/catalog.js';
import {
  enhancementPoints,
  listPoints,
  LORE_POINTS_COUNTED,
  lorePoints,
  unitPoints,
  type ArmyList,
} from '../../data/lists.js';
import {
  checkList,
  enhancementChoices,
  factionTerrainsOf,
  leaderChoices,
  regimentUnitChoices,
  warscrollNamed,
} from '../../rules/army/legality.js';
import {
  addRegiment,
  addUnit,
  blankList,
  regimentNumbers,
  regimentUnits,
  removeUnit,
  setEnhancement,
  setLeader,
  setReinforced,
} from './draft.js';
import { BuiltInSelect } from './BuiltInSelect.js';
import type { ImportReport } from './ImportListModal.js';
import { useSavedLists, visibleBuiltIns } from './savedLists.js';

const pts = (n: number): string => (n > 0 ? ` (${n} pts)` : '');

/** A lore's points as the option label shows them. */
function lorePts(faction: FactionSlug, name: string): string {
  const n = lorePoints(faction, name);
  if (n === 0) return '';
  return LORE_POINTS_COUNTED ? ` (${n} pts)` : ' (points unknown)';
}

export function ListBuilder({
  initial,
  importReport,
  onDismissImportReport,
  onSave,
  onCancel,
}: {
  initial: ArmyList;
  importReport?: ImportReport | null;
  onDismissImportReport?(): void;
  onSave(list: ArmyList): void;
  onCancel(): void;
}) {
  const [list, setList] = useState<ArmyList>(initial);
  const check = useMemo(() => checkList(list), [list]);
  const points = listPoints(list);
  const faction = factionOf(list.faction);
  const lores = (kind: 'spell' | 'prayer' | 'manifestation') =>
    faction.lores.filter((l) => l.kind === kind);
  const terrains = factionTerrainsOf(list.faction);
  const hidden = useSavedLists((s) => s.hidden);
  const starts = visibleBuiltIns(hidden).filter((l) => l.faction === list.faction);

  const loreField = (
    kind: 'spell' | 'prayer' | 'manifestation',
    key: 'spellLore' | 'prayerLore' | 'manifestationLore',
    label: string,
  ) => {
    const options = lores(kind);
    if (options.length === 0) return null;
    return (
      <label className="field">
        <span className="muted small">{label}</span>
        <select
          className="select"
          aria-label={label}
          value={list[key] ?? ''}
          onChange={(e) => {
            const { [key]: _old, ...rest } = list;
            setList(e.target.value ? { ...rest, [key]: e.target.value } : rest);
          }}
        >
          <option value="">None</option>
          {options.map((l) => (
            <option key={l.id} value={l.name}>
              {l.name}
              {lorePts(list.faction, l.name)}
            </option>
          ))}
        </select>
      </label>
    );
  };

  return (
    <div className="builder" data-testid="list-builder">
      <header className="builder-head">
        <div>
          <strong>{list.title || 'Untitled list'}</strong>
          <div className={`small ${check.legal ? 'ok' : 'bad'}`} data-testid="list-points">
            {points.total} / {check.limit} pts · {check.legal ? 'legal' : 'not legal'}
            {!LORE_POINTS_COUNTED && points.lores > 0 ? ' · lore points unknown' : ''}
          </div>
        </div>
        <div className="builder-actions">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="btn primary"
            data-testid="save-list"
            disabled={list.units.length === 0 || !list.title.trim()}
            onClick={() => onSave({ ...list, title: list.title.trim() })}
          >
            Save
          </button>
        </div>
      </header>

      <div className="builder-body">
        {importReport &&
          (importReport.unmatched.length > 0 || importReport.warnings.length > 0) && (
            <section className="builder-section import-report" data-testid="import-report">
              <div className="builder-unit-head">
                <h3>Import notices</h3>
                {onDismissImportReport && (
                  <button className="btn small-btn" onClick={onDismissImportReport}>
                    Dismiss
                  </button>
                )}
              </div>
              {importReport.unmatched.length > 0 && (
                <>
                  <p className="small bad">Could not match these lines:</p>
                  <ul className="problems" data-testid="import-unmatched">
                    {importReport.unmatched.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
              {importReport.warnings.length > 0 && (
                <ul className="import-warnings" data-testid="import-warnings">
                  {importReport.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
        <section className="builder-section">
          <label className="field">
            <span className="muted small">List name</span>
            <input
              className="input"
              data-testid="list-name"
              maxLength={100}
              value={list.title}
              onChange={(e) => setList({ ...list, title: e.target.value })}
            />
          </label>
          <p className="muted small">Faction</p>
          <div className="seg" role="radiogroup" aria-label="Faction">
            {factionSlugs().map((slug) => (
              <button
                key={slug}
                role="radio"
                aria-checked={list.faction === slug}
                className={`seg-btn ${list.faction === slug ? 'on' : ''}`}
                onClick={() => {
                  if (slug !== list.faction) setList({ ...blankList(slug, list.id) });
                }}
              >
                {factionLabel(slug)}
              </button>
            ))}
          </div>
          {starts.length > 0 && (
            <label className="field">
              <span className="muted small">Start from a built-in list</span>
              <BuiltInSelect
                lists={starts}
                value=""
                label="Start from a built-in list"
                placeholder="Keep this list…"
                testId="start-from-built-in"
                onPick={(from) => {
                  if (!from) return;
                  if (
                    list.units.length > 0 &&
                    !window.confirm(`Replace this list's units with "${from.title}"?`)
                  )
                    return;
                  setList({ ...from, id: list.id, title: list.title });
                }}
              />
            </label>
          )}
          <div className="builder-grid">
            <label className="field">
              <span className="muted small">Battle formation</span>
              <select
                className="select"
                aria-label="Battle formation"
                value={list.formation}
                onChange={(e) => setList({ ...list, formation: e.target.value })}
              >
                {faction.battleFormations.map((f) => (
                  <option key={f.id} value={f.name}>
                    {f.name}
                    {pts(f.points ?? 0)}
                  </option>
                ))}
              </select>
            </label>
            {loreField('spell', 'spellLore', 'Spell lore')}
            {loreField('prayer', 'prayerLore', 'Prayer lore')}
            {loreField('manifestation', 'manifestationLore', 'Manifestation lore')}
            {[0, 1].map((k) => (
              <label className="field" key={k}>
                <span className="muted small">Battle tactic card {k + 1}</span>
                <select
                  className="select"
                  aria-label={`Battle tactic card ${k + 1}`}
                  value={list.tacticCards[k]}
                  onChange={(e) => {
                    const cards: [string, string] = [...list.tacticCards];
                    cards[k] = e.target.value;
                    setList({ ...list, tacticCards: cards });
                  }}
                >
                  {TACTIC_CARDS.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {terrains.length > 0 && (
            <label className="field">
              <span className="muted small">Faction terrain</span>
              <select
                className="select"
                aria-label="Faction terrain"
                value={list.factionTerrain ?? ''}
                onChange={(e) => {
                  const { factionTerrain: _t, ...rest } = list;
                  setList(e.target.value ? { ...rest, factionTerrain: e.target.value } : rest);
                }}
              >
                <option value="">None</option>
                {terrains.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                    {pts(t.points ?? 0)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>

        {regimentNumbers(list).map((r) => (
          <Regiment key={r} list={list} regiment={r} onChange={setList} />
        ))}

        <section className="builder-section">
          <label className="field">
            <span className="muted small">Add a regiment</span>
            <select
              className="select"
              aria-label="Add a regiment"
              data-testid="add-regiment"
              value=""
              onChange={(e) => e.target.value && setList(addRegiment(list, e.target.value))}
            >
              <option value="">Choose a hero to lead it…</option>
              {leaderChoices(list.faction, false).map((w) => (
                <option key={w.id} value={w.name}>
                  {w.name}
                  {pts(w.points ?? 0)}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="builder-section" data-testid="list-problems">
          <h3>{check.legal ? 'The list is legal' : 'Why the list is not legal'}</h3>
          {check.problems.length > 0 && (
            <ul className="problems">
              {check.problems.map((p, i) => (
                <li key={i}>{p.message}</li>
              ))}
            </ul>
          )}
          <p className="muted small">
            Checked against the General's Handbook 2026-27 rules in the game data: {check.limit}{' '}
            points, regiments, one general, unique units and enhancement limits.
            {LORE_POINTS_COUNTED
              ? ' Lore points are counted from the faction data; the owner has yet to confirm them.'
              : ' Lore points are unknown and not counted.'}
          </p>
        </section>
      </div>
    </div>
  );
}

function Regiment({
  list,
  regiment,
  onChange,
}: {
  list: ArmyList;
  regiment: number;
  onChange(list: ArmyList): void;
}) {
  const members = regimentUnits(list, regiment);
  const leaderIndex = members[0];
  const leader = leaderIndex === undefined ? null : list.units[leaderIndex]!;
  const leaderScroll = leader ? warscrollNamed(list.faction, leader.name) : null;
  const general = regiment === 0;
  const title = general ? "General's regiment" : `Regiment ${regiment}`;
  const choices = leaderScroll ? regimentUnitChoices(list.faction, leaderScroll) : [];

  return (
    <section className="builder-section" data-testid={`regiment-${regiment}`}>
      <h3>{title}</h3>
      <label className="field">
        <span className="muted small">{general ? 'General' : 'Leader'}</span>
        <select
          className="select"
          aria-label={general ? 'General' : `Regiment ${regiment} leader`}
          value={leader?.name ?? ''}
          onChange={(e) => e.target.value && onChange(setLeader(list, regiment, e.target.value))}
        >
          {!leader && <option value="">Choose…</option>}
          {leader && !leaderScroll && <option value={leader.name}>{leader.name}</option>}
          {leaderChoices(list.faction, general).map((w) => (
            <option key={w.id} value={w.name}>
              {w.name}
              {pts(w.points ?? 0)}
            </option>
          ))}
        </select>
      </label>
      {members.map((i) => (
        <UnitRow key={i} list={list} index={i} leader={i === leaderIndex} onChange={onChange} />
      ))}
      {leaderScroll && (
        <label className="field">
          <span className="muted small">Add a unit</span>
          <select
            className="select"
            aria-label={`Add a unit to ${title}`}
            data-testid={`add-unit-${regiment}`}
            value=""
            onChange={(e) => e.target.value && onChange(addUnit(list, regiment, e.target.value))}
          >
            <option value="">Choose a unit…</option>
            {choices.map((w) => (
              <option key={w.id} value={w.name}>
                {w.name}
                {pts(w.points ?? 0)}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}

function UnitRow({
  list,
  index,
  leader,
  onChange,
}: {
  list: ArmyList;
  index: number;
  leader: boolean;
  onChange(list: ArmyList): void;
}) {
  const unit = list.units[index]!;
  const w = warscrollNamed(list.faction, unit.name);
  const tables = w ? enhancementChoices(list.faction, w) : [];
  const chosen = new Set(unit.enhancements ?? []);
  const cost =
    unitPoints(list.faction, unit) +
    (unit.enhancements ?? []).reduce((n, e) => n + enhancementPoints(list.faction, e), 0);
  return (
    <div className="builder-unit" data-testid="builder-unit">
      <div className="builder-unit-head">
        <span>
          {leader ? <strong>{unit.name}</strong> : unit.name}
          <span className="muted small"> {cost} pts</span>
        </span>
        <button
          className="btn small-btn"
          aria-label={`Remove ${unit.name}`}
          onClick={() => onChange(removeUnit(list, index))}
        >
          {leader ? 'Remove regiment' : 'Remove'}
        </button>
      </div>
      {w?.reinforce.allowed && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={!!unit.reinforced}
            onChange={(e) => onChange(setReinforced(list, index, e.target.checked))}
          />
          Reinforced (+{(w.points ?? 0) * (w.reinforce.pointsMultiplier - 1)} pts)
        </label>
      )}
      {unit.weapons && Object.keys(unit.weapons).length > 0 && (
        <p className="muted small">
          Weapons:{' '}
          {Object.entries(unit.weapons)
            .map(([name, count]) => `${count}x ${name}`)
            .join(', ')}
        </p>
      )}
      {tables.map(({ table, options }) => (
        <label className="field" key={table.id}>
          <span className="muted small">{table.name}</span>
          <select
            className="select"
            aria-label={`${table.name} for ${unit.name}`}
            value={options.find((o) => chosen.has(o.name))?.name ?? ''}
            onChange={(e) =>
              onChange(setEnhancement(list, index, table.id, e.target.value || null))
            }
          >
            <option value="">None</option>
            {options.map((o) => (
              <option key={o.id} value={o.name}>
                {o.name}
                {pts(o.points ?? 0)}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
