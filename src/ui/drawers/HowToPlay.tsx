/** A one-page guide to the app's controls, opened from the start screen and the menu (F4). */
import { useEffect } from 'react';

export function HowToPlay({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-wrap help-wrap" role="dialog" aria-modal="true" aria-label="How to play">
      <div className="scrim" onClick={onClose} />
      <section className="modal help" data-testid="how-to-play">
        <h2>How to play</h2>
        <h3>Start a game</h3>
        <p>
          Pick your army list and the computer&apos;s list, choose a battleplan, then start. The
          game saves as you play; Continue on the start screen picks it up again.
        </p>
        <h3>Move a unit</h3>
        <p>
          When the sheet offers a move, drag the unit to where it should go. The ghost shows the new
          spot and turns red when the move is not legal. Confirm to make the move.
        </p>
        <h3>Adjust single models</h3>
        <p>
          Press Adjust while placing a unit, then drag any one model on its own. Dragging off the
          models moves the board instead.
        </p>
        <h3>Look around the board</h3>
        <p>
          Pinch to zoom and drag with one finger to pan. On a computer, use the mouse wheel and
          drag. The buttons at the side zoom, show the whole table and measure distances.
        </p>
        <h3>The decision sheet</h3>
        <p>
          The sheet at the bottom (at the side on a computer) shows what you can do now: actions,
          rolls, reactions and the button to end the phase. A waiting reaction can be tucked away
          and reopened from its bar.
        </p>
        <h3>The log</h3>
        <p>
          The strip under the top bar shows the latest rolls and actions. Tap it, or the Log button,
          for every roll and result so far. Undo takes back your last action when the game allows
          it.
        </p>
        <h3>The computer&apos;s turn</h3>
        <p>
          While the computer opponent is deciding, the top bar shows that it is thinking. Wait for
          it to finish; you will be asked when a choice is yours.
        </p>
        <button className="btn primary wide" onClick={onClose} data-testid="how-to-play-close">
          Close
        </button>
      </section>
    </div>
  );
}
