/**
 * The army lists screen (L3): the built-in and saved lists, a new list for any faction, edit,
 * delete, and copy/paste export and import. Opens the builder for a new or saved list. Deleting a
 * built-in list takes it out of the picker; it can be brought back here.
 */
import { useState, type CSSProperties } from 'react';
import {
  factionLabel,
  factionSlugs,
  isKnownFaction,
  type FactionSlug,
} from '../../data/catalog.js';
import { listPoints, type ArmyList } from '../../data/lists.js';
import { checkList } from '../../rules/army/legality.js';
import { factionColour } from '../factionColors.js';
import { blankList } from './draft.js';
import { BuiltInSelect } from './BuiltInSelect.js';
import { ImportListModal, type ImportReport } from './ImportListModal.js';
import { ListBuilder } from './ListBuilder.js';
import { ListContents } from './ListContents.js';
import { exportText, newListId, useSavedLists, visibleBuiltIns } from './savedLists.js';

function Summary({ list }: { list: ArmyList }) {
  const legal = checkList(list).legal;
  return (
    <span className="muted small">
      {listPoints(list).total} pts · {legal ? 'legal' : 'not legal'}
    </span>
  );
}

export function ArmyLists({ onClose }: { onClose(): void }) {
  const saved = useSavedLists((s) => s.lists);
  const hidden = useSavedLists((s) => s.hidden);
  const { save, remove, add, hide, restoreHidden } = useSavedLists.getState();
  const builtIns = visibleBuiltIns(hidden);
  const [editing, setEditing] = useState<ArmyList | null>(null);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [importing, setImporting] = useState(false);
  const [exported, setExported] = useState<{ id: string; text: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const shown = builtIns.find((l) => l.id === shownId) ?? null;

  if (editing) {
    return (
      <div className="lists-overlay" role="dialog" aria-label="List builder">
        <ListBuilder
          initial={editing}
          importReport={importReport}
          onDismissImportReport={() => setImportReport(null)}
          onCancel={() => {
            setEditing(null);
            setImportReport(null);
          }}
          onSave={(list) => {
            save(list);
            setEditing(null);
            setImportReport(null);
            setNote(`Saved "${list.title}".`);
          }}
        />
      </div>
    );
  }

  const start = (faction: FactionSlug) => {
    setImportReport(null);
    setEditing(blankList(faction, newListId()));
  };
  const copy = (list: ArmyList) => {
    setImportReport(null);
    setEditing({ ...list, id: newListId(), title: `${list.title} (copy)`.slice(0, 100) });
  };

  return (
    <div className="lists-overlay" role="dialog" aria-label="Army lists">
      <div className="lists" data-testid="army-lists">
        <header className="builder-head">
          <strong>Army lists</strong>
          <div className="builder-actions">
            <button
              className="btn primary"
              data-testid="open-import-list"
              onClick={() => setImporting(true)}
            >
              Import list
            </button>
            <button className="btn" onClick={onClose} data-testid="close-lists">
              Done
            </button>
          </div>
        </header>
        <div className="builder-body">
          {note && (
            <p className="small ok" role="status">
              {note}
            </p>
          )}
          <section className="builder-section">
            <h3>New list</h3>
            <div className="faction-grid">
              {factionSlugs().map((slug) => (
                <button
                  key={slug}
                  className="faction-btn"
                  style={{ '--faction': factionColour(slug) } as CSSProperties}
                  data-testid={`new-list-${slug}`}
                  onClick={() => start(slug)}
                >
                  {factionLabel(slug)}
                </button>
              ))}
            </div>
          </section>
          <section className="builder-section">
            <h3>Your lists</h3>
            {saved.length === 0 && <p className="muted small">No saved lists yet.</p>}
            {saved.map((list) => (
              <div
                className="list-row"
                key={list.id}
                style={{ '--faction': factionColour(list.faction) } as CSSProperties}
                data-testid="saved-list"
              >
                <div>
                  <div>{list.title}</div>
                  <Summary list={list} />
                </div>
                <div className="list-row-actions">
                  <button
                    className="btn small-btn"
                    disabled={!isKnownFaction(list.faction)}
                    onClick={() => setEditing(list)}
                  >
                    Edit
                  </button>
                  <button
                    className="btn small-btn"
                    onClick={() =>
                      setExported(
                        exported?.id === list.id ? null : { id: list.id, text: exportText(list) },
                      )
                    }
                  >
                    Export
                  </button>
                  <button
                    className="btn small-btn"
                    aria-label={`Delete ${list.title}`}
                    onClick={() => {
                      if (window.confirm(`Delete "${list.title}"?`)) remove(list.id);
                    }}
                  >
                    Delete
                  </button>
                </div>
                {exported?.id === list.id && (
                  <div className="list-export">
                    <textarea
                      className="record"
                      readOnly
                      value={exported.text}
                      aria-label={`Export of ${list.title}`}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <button
                      className="btn small-btn"
                      onClick={() => {
                        void navigator.clipboard?.writeText(exported.text).then(
                          () => setNote('Copied the list.'),
                          () => setNote('Copy failed: select the text and copy it.'),
                        );
                      }}
                    >
                      Copy
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>
          <section className="builder-section">
            <h3>Built-in lists</h3>
            {builtIns.length === 0 && <p className="muted small">All built-in lists deleted.</p>}
            {builtIns.length > 0 && (
              <BuiltInSelect
                lists={builtIns}
                value={shown?.id ?? ''}
                label="Built-in lists"
                placeholder="Choose a list to see it…"
                testId="built-in-lists"
                onPick={(list) => setShownId(list?.id ?? null)}
              />
            )}
            {shown && (
              <div
                className="list-row"
                style={{ '--faction': factionColour(shown.faction) } as CSSProperties}
                data-testid="built-in-list"
              >
                <div>
                  <div>{shown.title}</div>
                  <Summary list={shown} />
                </div>
                <div className="list-row-actions">
                  <button className="btn small-btn" onClick={() => copy(shown)}>
                    Copy to edit
                  </button>
                  <button
                    className="btn small-btn"
                    aria-label={`Delete ${shown.title}`}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Delete "${shown.title}"? You can restore built-in lists here.`,
                        )
                      ) {
                        hide(shown.id);
                        setShownId(null);
                        setNote(`Deleted "${shown.title}".`);
                      }
                    }}
                  >
                    Delete
                  </button>
                </div>
                <ListContents list={shown} />
              </div>
            )}
            {hidden.length > 0 && (
              <button
                className="btn small-btn"
                data-testid="restore-built-in-lists"
                onClick={() => {
                  restoreHidden();
                  setNote('Restored the built-in lists.');
                }}
              >
                Restore deleted built-in lists ({hidden.length})
              </button>
            )}
          </section>
        </div>
      </div>
      {importing && (
        <ImportListModal
          onClose={() => setImporting(false)}
          onImported={(list, report) => {
            save(list);
            setImporting(false);
            setImportReport(
              report.unmatched.length > 0 || report.warnings.length > 0 ? report : null,
            );
            setEditing(list);
          }}
          onImportedMany={(lists) => {
            add(lists);
            setImporting(false);
            setNote(`Imported ${lists.length} lists.`);
          }}
        />
      )}
    </div>
  );
}
