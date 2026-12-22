/**
 * The mark of a realm objective type, drawn around (0, 0) one unit across from the middle, so the
 * board can draw it in inches and the legend in pixels: a crown for the Golden Lions, a sun for
 * the Sun Seekers, a comet for the Scions of the Comet and a tree for Heldenhain.
 */
const GLYPHS: Record<string, string> = {
  'golden-lions': 'M-.72 .5L-.8 -.42L-.36 -.04L0 -.62L.36 -.04L.8 -.42L.72 .5Z',
  'sun-seekers':
    'M0 -.92L.2 -.48L.65 -.65L.48 -.2L.92 0L.48 .2L.65 .65L.2 .48L0 .92L-.2 .48L-.65 .65L-.48 .2L-.92 0L-.48 -.2L-.65 -.65L-.2 -.48Z',
  'scions-of-the-comet': 'M.78 -.78L.16 .62A.52 .52 0 1 1 -.62 -.16Z',
  heldenhain: 'M0 -.9L.62 .02H.3L.72 .52H.13V.88H-.13V.52H-.72L-.3 .02H-.62Z',
};

export function ObjectiveGlyph({ kind }: { kind: string }) {
  return <path d={GLYPHS[kind] ?? 'M0 -.6L.6 0L0 .6L-.6 0Z'} className="objective-glyph" />;
}
