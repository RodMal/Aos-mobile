/**
 * The army lists screen (L3): the built-in and saved lists, a new list for either faction, edit,
 * delete, and copy/paste export and import. Opens the builder for a new or saved list.
 */
import { useState } from 'react';
import {
  factionLabel,
  factionSlugs,
  isKnownFaction,
  type FactionSlug,
} from '../../data/catalog.js';
import { builtInLists, listPoints, type ArmyList } from '../../data/lists.js';
import { checkList } from '../../rules/army/legality.js';
import { blankList } from './draft.js';
import { ListBuilder } from './ListBuilder.js';
import { exportText, importText, newListId, useSavedLists } from './savedLists.js';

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
  const { save, remove, add } = useSavedLists.getState();
  const [editing, setEditing] = useState<ArmyList | null>(null);
  const [exported, setExported] = useState<{ id: string; text: string } | null>(null);
  const [paste, setPaste] = useState('');
  const [note, setNote] = useState<string | null>(null);

  if (editing) {
    return (
      <div className="lists-overlay" role="dialog" aria-label="List builder">
        <ListBuilder
          initial={editing}
          onCancel={() => setEditing(null)}
          onSave={(list) => {
            save(list);
            setEditing(null);
            setNote(`Saved "${list.title}".`);
          }}
        />
      </div>
    );
  }

  const start = (faction: FactionSlug) => setEditing(blankList(faction, newListId()));
  const copy = (list: ArmyList) =>
    setEditing({ ...list, id: newListId(), title: `${list.title} (copy)`.slice(0, 100) });

  return (
    <div className="lists-overlay" role="dialog" aria-label="Army lists">
      <div className="lists" data-testid="army-lists">
        <header className="builder-head">
          <strong>Army lists</strong>
          <button className="btn" onClick={onClose} data-testid="close-lists">
            Done
          </button>
        </header>
        <div className="builder-body">
          {note && (
            <p className="small ok" role="status">
              {note}
            </p>
          )}
          <section className="builder-section">
            <h3>New list</h3>
            <div className="seg">
              {factionSlugs().map((slug) => (
                <button
                  key={slug}
                  className="seg-btn"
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
              <div className="list-row" key={list.id} data-testid="saved-list">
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
            {builtInLists().map((list) => (
              <div className="list-row" key={list.id}>
                <div>
                  <div>{list.title}</div>
                  <Summary list={list} />
                </div>
                <div className="list-row-actions">
                  <button className="btn small-btn" onClick={() => copy(list)}>
                    Copy to edit
                  </button>
                </div>
              </div>
            ))}
          </section>
          <section className="builder-section">
            <h3>Import</h3>
            <textarea
              className="record"
              placeholder="Paste an exported list here"
              aria-label="Paste an exported list"
              data-testid="import-text"
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
            />
            <button
              className="btn"
              data-testid="import-list"
              disabled={!paste.trim()}
              onClick={() => {
                const result = importText(paste);
                if (typeof result === 'string') {
                  setNote(result);
                  return;
                }
                add(result);
                setPaste('');
                setNote(
                  result.length === 1
                    ? `Imported "${result[0]!.title}".`
                    : `Imported ${result.length} lists.`,
                );
              }}
            >
              Import
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
