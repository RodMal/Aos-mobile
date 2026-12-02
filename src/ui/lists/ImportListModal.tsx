/**
 * Modal for pasting an army list (L4): accepts the GW AoS app share format, New Recruit
 * plain-text exports, or this app's JSON export. Shows unmatched lines and errors clearly
 * instead of dropping anything silently.
 */
import { useEffect, useState } from 'react';
import { importList } from '../../data/listImport.js';
import type { ArmyList } from '../../data/lists.js';
import { Modal } from '../prompts/Modal.js';
import { importText, newListId } from './savedLists.js';

export interface ImportReport {
  unmatched: string[];
  warnings: string[];
}

export function ImportListModal({
  onImported,
  onImportedMany,
  onClose,
}: {
  onImported(list: ArmyList, report: ImportReport): void;
  onImportedMany(lists: ArmyList[]): void;
  onClose(): void;
}) {
  const [text, setText] = useState('');
  const [failure, setFailure] = useState<ImportReport | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleImport = () => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('{')) {
      const jsonResult = importText(trimmed);
      if (typeof jsonResult !== 'string') {
        if (jsonResult.length === 1) {
          onImported({ ...jsonResult[0]!, id: newListId() }, { unmatched: [], warnings: [] });
        } else {
          onImportedMany(jsonResult);
        }
        return;
      }
      setFailure({ warnings: [jsonResult], unmatched: [] });
      return;
    }

    const result = importList(text, newListId());
    if (!result.list) {
      setFailure({ unmatched: result.unmatched, warnings: result.warnings });
      return;
    }
    onImported(result.list, { unmatched: result.unmatched, warnings: result.warnings });
  };

  return (
    <Modal title="Import list" testId="import-modal">
      <p className="muted small">
        Paste a list from the Warhammer Age of Sigmar app, New Recruit, or an exported JSON list.
      </p>
      <textarea
        className="record import-textarea"
        data-testid="import-text"
        aria-label="Paste an army list"
        placeholder="Paste list text here…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (failure) setFailure(null);
        }}
      />
      {failure && (
        <div className="stack" data-testid="import-error">
          {failure.warnings.length > 0 && (
            <ul className="problems">
              {failure.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
          {failure.unmatched.length > 0 && (
            <>
              <p className="small bad">Could not match these lines:</p>
              <ul className="problems" data-testid="import-unmatched">
                {failure.unmatched.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <div className="import-actions">
        <button className="btn" data-testid="import-cancel" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          data-testid="import-submit"
          disabled={!text.trim()}
          onClick={handleImport}
        >
          Import
        </button>
      </div>
    </Modal>
  );
}
