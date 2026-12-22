/**
 * Whether this player's finished games may be sent to the game store (RG4). Off until the player
 * says yes: the question comes once, after a finished game (`ShareQuestion`), and the menu has the
 * same switch. The answer lives on the device.
 */
export const SHARE_KEY = 'aos.games.share';

/** The player's answer; null before they were asked. */
export function sharing(store: Storage = localStorage): boolean | null {
  try {
    const v = store.getItem(SHARE_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    // Storage disabled: the answer could not be kept, so never ask and never send.
    return false;
  }
}

export function setSharing(on: boolean, store: Storage = localStorage): void {
  try {
    store.setItem(SHARE_KEY, on ? 'on' : 'off');
  } catch {
    // Storage disabled: sharing stays off.
  }
}
