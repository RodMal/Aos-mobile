/**
 * What a base carries, at a glance (GH225): a mark for Heroes, Monsters, Wizards, Priests,
 * Cavalry and War Machines, taken from the warscroll's keywords. Infantry has none. A Hero's
 * mark is gold. Marks stay upright whichever way the table is turned.
 */
import type { Footprint } from '../../../geom/index.js';
import type { Rot } from '../view.js';

export type GlyphKind = 'monster' | 'wizard' | 'priest' | 'hero' | 'machine' | 'cavalry';

/** The first keyword in this order names the mark. */
const ORDER: readonly (readonly [string, GlyphKind])[] = [
  ['MONSTER', 'monster'],
  ['WIZARD', 'wizard'],
  ['PRIEST', 'priest'],
  ['HERO', 'hero'],
  ['WAR MACHINE', 'machine'],
  ['CAVALRY', 'cavalry'],
];

/** The mark for a warscroll's keywords (`WIZARD (2)` counts as Wizard), or null. */
export function glyphFor(keywords: readonly string[]): GlyphKind | null {
  const has = (k: string) => keywords.some((w) => w === k || w.startsWith(`${k} (`));
  return ORDER.find(([k]) => has(k))?.[1] ?? null;
}

/** Each drawn in a box from -1 to 1. */
const PATHS: Record<GlyphKind, string> = {
  hero: 'M-.72 .55 L-.85 -.4 L-.4 .02 L0 -.68 L.4 .02 L.85 -.4 L.72 .55 Z',
  wizard: 'M0 -.95 L.22 -.22 L.95 0 L.22 .22 L0 .95 L-.22 .22 L-.95 0 L-.22 -.22 Z',
  priest:
    'M0 -.95 C.15 -.45 .68 -.2 .62 .32 C.57 .72 .28 .9 0 .9 C-.28 .9 -.57 .72 -.62 .32 C-.66 -.02 -.36 -.12 -.3 -.45 C-.08 -.3 -.04 -.6 0 -.95 Z',
  monster:
    'M-.78 -.8 C-.3 -.35 -.28 .3 -.5 .88 C-.62 .3 -.68 -.3 -.78 -.8 Z M-.12 -.92 C.3 -.4 .3 .35 .04 .95 C-.02 .35 -.04 -.35 -.12 -.92 Z M.5 -.8 C.88 -.35 .86 .3 .58 .8 C.56 .3 .56 -.3 .5 -.8 Z',
  cavalry:
    'M-.72 .85 L-.38 .85 L-.44 .1 A.44 .5 0 1 1 .44 .1 L.38 .85 L.72 .85 L.8 .08 A.8 .88 0 1 0 -.8 .08 Z',
  machine:
    'M0 -.88 A.88 .88 0 1 0 .01 -.88 Z M0 -.6 A.6 .6 0 1 1 -.01 -.6 Z M-.12 -.7 H.12 V.7 H-.12 Z M-.7 -.12 H.7 V.12 H-.7 Z',
};

/** Half the size a mark may take on a base. */
export function markRoom(fp: Footprint): number {
  if (fp.kind === 'circle') return fp.r;
  if (fp.kind === 'ellipse') return Math.min(fp.rx, fp.ry);
  if (fp.kind === 'rect') return Math.min(fp.hw, fp.hh);
  return 0;
}

export function UnitGlyph({
  fp,
  kind,
  hero,
  rot,
}: {
  fp: Footprint;
  kind: GlyphKind;
  hero: boolean;
  rot: Rot;
}) {
  const size = Math.min(1.1, markRoom(fp) * 0.58);
  if (size <= 0) return null;
  return (
    <path
      d={PATHS[kind]}
      transform={`translate(${fp.cx} ${fp.cy}) rotate(${-rot}) scale(${size})`}
      className={`glyph${hero ? ' hero' : ''}`}
      data-glyph={kind}
    />
  );
}
