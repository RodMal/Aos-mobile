import { exportLog } from '../game/exportLog.js';
import { useGame } from '../game/instance.js';

/** Saves the battle log as a text file, or opens the phone's share sheet with it. */
export function ExportLogButton() {
  const session = useGame((s) => s.session);
  const showToast = useGame((s) => s.showToast);
  return (
    <button
      className="btn wide"
      data-testid="export-log"
      onClick={() =>
        void exportLog(session).then(
          (r) => r === 'saved' && showToast('Battle log saved'),
          () => showToast('The battle log could not be saved', 'error'),
        )
      }
    >
      Export battle log
    </button>
  );
}
