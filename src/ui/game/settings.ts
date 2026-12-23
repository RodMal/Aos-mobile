/** The player's own settings, kept on the device. */
import { create } from 'zustand';

export const SETTINGS_KEY = 'aos.settings';

export interface Settings {
  /** Ask about every reaction, also one that could not change anything. */
  askEvery: boolean;
  /** How fast the computer plays. */
  pace: Pace;
  /** Show the dice rolling for a charge or a big spell. */
  dice: boolean;
  /** Buzz when those dice land, on a phone that can. */
  vibrate: boolean;
}

export const PACES = ['slow', 'normal', 'fast'] as const;
export type Pace = (typeof PACES)[number];

/** The wait before each of the computer's actions, in milliseconds. */
export const PACE_MS: Record<Pace, number> = { slow: 1300, normal: 700, fast: 250 };

export const DEFAULT_SETTINGS: Settings = {
  askEvery: false,
  pace: 'normal',
  dice: true,
  vibrate: false,
};

/** The saved settings, with the default for anything missing or of the wrong type. */
export function readSettings(raw: string | null): Settings {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>;
  } catch {
    // Not ours, or damaged: the defaults.
  }
  const kept = Object.fromEntries(
    Object.entries(DEFAULT_SETTINGS).map(([key, value]) => [
      key,
      typeof saved[key] === typeof value ? saved[key] : value,
    ]),
  ) as unknown as Settings;
  return PACES.includes(kept.pace) ? kept : { ...kept, pace: DEFAULT_SETTINGS.pace };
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
