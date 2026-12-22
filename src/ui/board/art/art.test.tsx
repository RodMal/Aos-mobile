import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { battlefieldFor, BATTLEPLAN_IDS } from '../../../data/battlefield.js';
import { scatter, TerrainArt } from './TerrainArt.js';
import { glyphFor, UnitGlyph } from './UnitGlyph.js';

describe('the marks on bases', () => {
  it('names the mark from the keywords, the most telling one first', () => {
    expect(glyphFor(['HERO', 'WIZARD (2)', 'MONSTER'])).toBe('monster');
    expect(glyphFor(['HERO', 'WIZARD (2)', 'INFANTRY'])).toBe('wizard');
    expect(glyphFor(['PRIEST (1)', 'HERO'])).toBe('priest');
    expect(glyphFor(['HERO', 'INFANTRY'])).toBe('hero');
    expect(glyphFor(['WAR MACHINE'])).toBe('machine');
    expect(glyphFor(['CAVALRY'])).toBe('cavalry');
    expect(glyphFor(['INFANTRY'])).toBeNull();
  });
  it('stays upright when the table is turned', () => {
    const html = renderToStaticMarkup(
      <UnitGlyph fp={{ kind: 'circle', cx: 5, cy: 6, r: 1 }} kind="hero" hero rot={90} />,
    );
    expect(html).toContain('translate(5 6) rotate(-90)');
    expect(html).toContain('glyph hero');
  });
});

describe('terrain art', () => {
  it('draws the same scenery for the same feature every time', () => {
    const a = scatter('ruin-1');
    const b = scatter('ruin-1');
    const c = scatter('ruin-2');
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(c()).not.toBe(first[0]);
  });
  it('draws every kind on every battleplan, within the feature but for its shadow', () => {
    for (const id of BATTLEPLAN_IDS) {
      for (const t of battlefieldFor(id).terrain) {
        const html = renderToStaticMarkup(
          <svg>
            <TerrainArt t={t} />
          </svg>,
        );
        expect(html).not.toContain('NaN');
        expect(html).toContain('art-shadow');
        const xs = t.polygon.map((p) => p[0]);
        const faces = [
          ...html.matchAll(/points="([^"]+)" class="(?:rock|crystal)-[a-z]+"/g),
        ].flatMap((m) => m[1]!.split(' ').map((p) => Number(p.split(',')[0])));
        for (const x of faces) {
          expect(x).toBeGreaterThanOrEqual(Math.min(...xs) - 0.01);
          expect(x).toBeLessThanOrEqual(Math.max(...xs) + 0.01);
        }
      }
    }
  });
});
