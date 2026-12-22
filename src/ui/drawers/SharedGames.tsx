/**
 * The menu's finished games section (RG4): the switch for sharing them, deleting what was shared,
 * and saving the ones on this device to a file that `pnpm train GAMES=<file>` reads. Without a
 * service to send games to there is only the file.
 */
import { useState } from 'react';
import { useGame } from '../game/instance.js';
import { saveFile } from '../game/saveFile.js';
import { setSharing, sharing } from '../game/sharing.js';
import { deleteShared, gamesUrl, outgoing, readOutbox, stopSharing } from '../game/upload.js';

export function SharedGames() {
  const showToast = useGame((s) => s.showToast);
  const online = gamesUrl() !== '';
  const [on, setOn] = useState(() => sharing() === true);
  const games = readOutbox();

  const save = async () => {
    const text = JSON.stringify({ games: games.map(outgoing) });
    const done = await saveFile('sigmar-forge-games.json', 'application/json', text);
    if (done === 'saved') showToast('Games saved to a file');
  };
  const remove = async () => {
    setOn(false);
    showToast(
      (await deleteShared()) ? 'Your shared games are deleted' : 'Could not delete them: try again',
    );
  };

  return (
    <section className="menu-section" data-testid="shared-games">
      <h3>Finished games</h3>
      <p className="muted small" data-testid="upload-note">
        {online
          ? 'Shared games make the computer opponent stronger. They hold the moves, dice and army lists, with a random id and never your name.'
          : 'Finished games stay on this device.'}
      </p>
      {online && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={on}
            data-testid="share-switch"
            onChange={(e) => {
              // Turned on here, only games finished from now on are sent.
              if (e.target.checked) setSharing(true);
              else stopSharing();
              setOn(e.target.checked);
            }}
          />
          Share my finished games
        </label>
      )}
      <button
        className="btn wide"
        onClick={() => void save()}
        disabled={games.length === 0}
        data-testid="save-games"
      >
        Save my games to a file ({games.length})
      </button>
      {online && (
        <button className="btn wide" onClick={() => void remove()} data-testid="delete-shared">
          Delete my shared games
        </button>
      )}
    </section>
  );
}
