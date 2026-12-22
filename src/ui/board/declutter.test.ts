import { describe, expect, it } from 'vitest';
import { estimateTextWidth, placeLabels, unitCodes, unitNames, zoomBucket } from './declutter.js';

const at = (x: number, y: number, as: string) => ({ x, y, w: 60, h: 14, as });

describe('placeLabels', () => {
  it('leaves out the lesser of two labels that overlap', () => {
    const shown = placeLabels([
      { key: 'a', priority: 1, options: [at(0, 0, 'top')] },
      { key: 'b', priority: 5, options: [at(20, 4, 'top')] },
      { key: 'c', priority: 0, options: [at(200, 0, 'top')] },
    ]);
    expect([...shown.keys()].sort()).toEqual(['b', 'c']);
  });

  it('takes the next place when the first is not free', () => {
    const shown = placeLabels(
      [
        { key: 'a', priority: 1, options: [at(0, 0, 'top'), at(0, 40, 'bottom')] },
        { key: 'b', priority: 2, options: [at(100, 0, 'top'), at(100, 40, 'bottom')] },
      ],
      [{ x: 0, y: 0, w: 20, h: 20 }],
    );
    expect(Object.fromEntries(shown)).toEqual({ a: 'bottom', b: 'top' });
  });
});

describe('unitCodes', () => {
  const codes = (...names: [string, number][]) =>
    unitCodes(names.map(([name, owner], i) => ({ id: String(i), name, owner })));

  it('takes initials, and letters of a single word', () => {
    const c = codes(
      ['Alarielle the Everqueen', 0],
      ['Dryads', 0],
      ['Valayan Guardians with Rune Axes and Shields', 1],
      ['Thrynn on War Throne', 1],
    );
    expect([...c.values()]).toEqual(['AE', 'Dr', 'VG', 'Th']);
  });

  it('keeps names in one army apart, and numbers units that share a name', () => {
    const c = codes(
      ['Spite-Revenants', 0],
      ['Dryads', 0],
      ['Spite-Revenants', 0],
      ['Sylvan Rangers', 0],
      ['Spite-Revenants', 1],
    );
    expect(['0', '1', '2', '3', '4'].map((id) => c.get(id))).toEqual([
      'SR1',
      'Dr',
      'SR2',
      'Sy',
      'SR',
    ]);
  });
});

describe('zoom', () => {
  it('estimates text width and buckets zoom', () => {
    expect(estimateTextWidth('Dryads', 12)).toBeCloseTo(40.32);
    expect(zoomBucket(10)).toBeLessThanOrEqual(10);
    expect(zoomBucket(10)).toBeGreaterThan(8);
    expect(zoomBucket(10.1)).toBe(zoomBucket(10.2));
  });
});

describe('unitNames', () => {
  it('numbers like units the way their codes do', () => {
    const units = [
      { id: 'a', name: 'Stegadon', owner: 0 },
      { id: 'b', name: 'Skink Starseer', owner: 0 },
      { id: 'c', name: 'Stegadon', owner: 0 },
      { id: 'd', name: 'Stegadon', owner: 1 },
    ];
    expect([...unitNames(units).values()]).toEqual([
      'Stegadon 1',
      'Skink Starseer',
      'Stegadon 2',
      'Stegadon',
    ]);
    expect(unitCodes(units).get('c')).toMatch(/2$/);
  });
});
