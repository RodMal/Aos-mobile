/** Board labels: short codes for units, and where each label goes so that none overlap. Pure. */

export interface Box {
  /** Centre of the box in screen pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelRequest<P> {
  key: string;
  /** Higher is placed first. */
  priority: number;
  /** The ways it may be drawn, best first; the first that is free is used. */
  options: readonly (Box & { as: P })[];
}

function overlaps(a: Box, b: Box, gap: number): boolean {
  return (
    Math.abs(a.x - b.x) * 2 < a.w + b.w + gap * 2 && Math.abs(a.y - b.y) * 2 < a.h + b.h + gap * 2
  );
}

/**
 * How each label is drawn, by key: placed one by one by priority, each in its first option that is
 * clear of `taken` and of the labels already placed. One with no room is left out.
 */
export function placeLabels<P>(
  labels: readonly LabelRequest<P>[],
  taken: readonly Box[] = [],
  gap = 2,
): Map<string, P> {
  const boxes: Box[] = [...taken];
  const out = new Map<string, P>();
  for (const l of [...labels].sort((a, b) => b.priority - a.priority)) {
    const free = l.options.find((o) => !boxes.some((b) => overlaps(o, b, gap)));
    if (!free) continue;
    boxes.push(free);
    out.set(l.key, free.as);
  }
  return out;
}

/** Rough width of a label in pixels at the given font size. */
export function estimateTextWidth(text: string, fontPx: number): number {
  return text.length * fontPx * 0.56;
}

/** The zoom rounded down to a 1.25x step, so labels re-flow only now and then. */
export function zoomBucket(scale: number): number {
  const step = Math.log(1.25);
  return Math.exp(Math.floor(Math.log(scale) / step) * step);
}

const SMALL_WORDS = new Set(['of', 'the', 'on', 'and', 'in', 'to', 'a', 'an', 'for']);

/** The codes a name could have, best first: its initials, then letters of its first word. */
function codesFor(name: string): string[] {
  // "Valayan Guardians with Rune Axes": the equipment says nothing about who it is.
  const words = name
    .replace(/ (with|on) .*$/i, '')
    .split(/[\s-]+/)
    .map((w) => w.replace(/[^\p{L}]/gu, ''))
    .filter((w) => w && !SMALL_WORDS.has(w.toLowerCase()));
  const first = words[0] ?? '?';
  const start = first[0]!.toUpperCase();
  const rest = [...first.slice(1).toLowerCase()];
  return [
    ...words.slice(1).map((w) => start + w[0]!.toUpperCase()),
    ...rest.map((c) => start + c),
    start,
  ];
}

/**
 * A code of one or two letters for each unit, different for every name in the same army. Units
 * that share a name share the letters and are numbered: "SR1", "SR2". Give the units in a fixed
 * order (`unitOrder`) and the codes stay the same all game.
 */
export function unitCodes(
  units: readonly { id: string; name: string; owner: number }[],
): Map<string, string> {
  const out = new Map<string, string>();
  for (const owner of new Set(units.map((u) => u.owner))) {
    const army = units.filter((u) => u.owner === owner);
    const used = new Map<string, string>();
    for (const name of new Set(army.map((u) => u.name))) {
      const options = codesFor(name);
      const code = options.find((c) => ![...used.values()].includes(c)) ?? options[0]!;
      used.set(name, code);
      const same = army.filter((u) => u.name === name);
      same.forEach((u, i) => out.set(u.id, same.length > 1 ? `${code}${i + 1}` : code));
    }
  }
  return out;
}

/** Unit names, numbered like their codes where an army has several alike: "Stegadon 3" is SG3. */
export function unitNames(
  units: readonly { id: string; name: string; owner: number }[],
): Map<string, string> {
  const out = new Map<string, string>();
  for (const unit of units) {
    const same = units.filter((u) => u.owner === unit.owner && u.name === unit.name);
    out.set(unit.id, same.length > 1 ? `${unit.name} ${same.indexOf(unit) + 1}` : unit.name);
  }
  return out;
}
