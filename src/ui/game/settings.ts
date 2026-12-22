/** The player's own settings, kept on the device. */
import { create } from 'zustand';

export const SETTINGS_KEY = 'aos.settings';

export interface Settings {
  /** Ask about every reaction, also one that could not change anything. */
  askEvery: boolean;
}

export const DEFAULT_SETTINGS: Settings = { askEvery: false };

/** The saved settings, with the default for anything missing or of the wrong type. */
export function readSettings(raw: string | null): Settings {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>;
  } catch {
    // Not ours, or damaged: the defaults.
  }
  return Object.fromEntries(
    Object.entries(DEFAULT_SETTINGS).map(([key, value]) => [
      key,
      typeof saved[key] === typeof value ? saved[key] : value,
    ]),
  ) as unknown as Settings;
}

function load(): Settings {
  try {
    return readSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    // Storage disabled (or no browser, in a test): the defaults.
    return DEFAULT_SETTINGS;
  }
}

export const useSettings = create<Settings>(() => load());

export function changeSettings(change: Partial<Settings>): void {
  useSettings.setState(change);
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(useSettings.getState()));
  } catch {
    // Storage disabled: the change lasts until the app closes.
  }
}
