/**
 * Asked once, after a finished game: may finished games be sent to make the computer opponent
 * stronger (RG4)? Not asked while the app has no service to send them to.
 */
import { useState } from 'react';
import { sharing } from '../game/sharing.js';
import { flush, gamesUrl, readOutbox, startSharing, stopSharing } from '../game/upload.js';

export function ShareQuestion() {
  const [open, setOpen] = useState(() => gamesUrl() !== '' && sharing() === null);
  const [earlier, setEarlier] = useState(false);
  if (!open) return null;
  const before = readOutbox().length - 1;
  return (
    <section className="menu-section" data-testid="share-question">
      <h3>Help the computer opponent improve?</h3>
      <p className="muted small">
        Share this game and later ones: the moves, dice and army lists, with a random id and never
        your name. You can stop, or delete them, in the menu.
      </p>
      {before > 0 && (
        <label className="toggle small">
          <input
            type="checkbox"
            checked={earlier}
            onChange={(e) => setEarlier(e.target.checked)}
            data-testid="share-earlier"
          />
          Also share the {before} earlier {before === 1 ? 'game' : 'games'} on this device
        </label>
      )}
      <div className="stack">
        <button
          className="btn wide"
          data-testid="share-yes"
          onClick={() => {
            startSharing(earlier);
            setOpen(false);
            void flush();
          }}
        >
          Share my games
        </button>
        <button
          className="btn wide"
          data-testid="share-no"
          onClick={() => {
            stopSharing();
            setOpen(false);
          }}
        >
          Not now
        </button>
      </div>
    </section>
  );
}
