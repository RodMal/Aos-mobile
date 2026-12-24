import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Decision } from '../../engine/index.js';

// The app's store reads the page's URL when it loads.
vi.stubGlobal('window', { location: { search: '?seed=1&side=0' } });
// The sheet the prompt goes into is not there in static markup: only what it says is of interest.
vi.mock('./Modal.js', () => ({
  SheetPrompt: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));
const { PrayerPrompt } = await import('./PrayerPrompt.js');

type Prayer = Extract<Decision, { kind: 'prayer' }>;
const prayer: Prayer = {
  kind: 'prayer',
  player: 0,
  unit: '0:5',
  ability: 'Song Of War',
  die: 5,
  points: 6,
  banked: 1,
  targetValue: 5,
};

describe('the prayer prompt', () => {
  it('offers the second targets of a high chant, the default one chosen', () => {
    const html = renderToStaticMarkup(
      <PrayerPrompt
        d={{ ...prayer, points: 10, secondTargets: ['0:2', '0:3'], secondTarget: '0:2' }}
      />,
    );
    expect(html).toContain('pick a second target');
    expect(html).toContain('No second target');
    expect(html).toMatch(/aria-checked="true"[^>]*data-target="0:2"/);
    expect(html).toMatch(/aria-checked="false"[^>]*data-target="0:3"/);
  });

  it('is as before for a prayer without one', () => {
    const html = renderToStaticMarkup(<PrayerPrompt d={prayer} />);
    expect(html).not.toContain('second target');
    expect(html).toContain('Bank 6 ritual points');
  });
});
