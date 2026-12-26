/**
 * I123: no real player names in the app. Research docs may cite a player as a source; `src/`
 * and `data/` must not name one. The name is assembled here so this file does not match itself.
 */
import { describe, expect, it } from 'vitest';
import { BUILT_IN_LISTS } from '../data/lists.js';

const FILES = {
  ...import.meta.glob<string>('/src/**/*.{ts,tsx,css,json,md,html}', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob<string>('/data/**/*.{json,md}', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
};
const NAMES = [['Hor', 'ton'].join('')];

describe('no real player names (I123)', () => {
  it('src/ and data/ never contain one', () => {
    expect(Object.keys(FILES).length).toBeGreaterThan(200);
    const hits = Object.entries(FILES).flatMap(([file, text]) =>
      NAMES.filter((n) => text.toLowerCase().includes(n.toLowerCase())).map((n) => `${file}: ${n}`),
    );
    expect(hits).toEqual([]);
  });

  it('built-in lists are named for their army', () => {
    for (const list of BUILT_IN_LISTS)
      expect(list.title).toMatch(
        /^(Sylvaneth|Seraphon|Daughters of Khaine|Cities of Sigmar|Ogor Mawtribes|Blades of Khorne|Disciples of Tzeentch|Khazalite Holds|Nighthaunt|Lumineth Realm-lords|Idoneth Deepkin|Flesh-eater Courts|Ironjawz|Kruleboyz)\b/,
      );
  });
});
