import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, readSettings } from './settings.js';

describe('readSettings', () => {
  it('keeps what was saved and fills in the rest', () => {
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings('{"askEvery":true,"gone":1}')).toEqual({
      ...DEFAULT_SETTINGS,
      askEvery: true,
    });
  });

  it('falls back when the saved text is damaged', () => {
    expect(readSettings('{')).toEqual(DEFAULT_SETTINGS);
    expect(readSettings('{"askEvery":"yes"}')).toEqual(DEFAULT_SETTINGS);
    expect(readSettings('{"pace":"warp"}')).toEqual(DEFAULT_SETTINGS);
    expect(readSettings('{"pace":"slow"}').pace).toBe('slow');
  });
});
