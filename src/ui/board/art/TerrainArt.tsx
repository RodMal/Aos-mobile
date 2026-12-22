/**
 * The look of the battlefield's terrain (GH225): stone walls and rubble on a ruin, a faceted
 * boulder for an outcrop, a crystal for a spire. Drawn once per game, in table inches, inside the
 * feature's true outline, which `TableLayer` still draws on top: the art never says where a
 * feature ends. The scatter comes from the feature's id, so a map always looks the same.
 */
import type { TerrainFeature } from '../../../data/battlefield.js';

type Pt = readonly [number, number];

/** A small repeatable generator (0..1) seeded by a string. Looks only, never game dice. */
export function scatter(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (v: number): string => v.toFixed(2);
const pts = (ps: readonly Pt[]): string => ps.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
const mix = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** How lit a face is that looks along (`dx`, `dy`): light comes from the table's top left. */
function lit(dx: number, dy: number): 'lit' | 'mid' | 'dark' {
  const d = (-dx - dy) / (Math.hypot(dx, dy) || 1);
  return d > 0.5 ? 'lit' : d < -0.5 ? 'dark' : 'mid';
}

function Shadow({ polygon, height }: { polygon: readonly Pt[]; height: number }) {
  return (
    <polygon
      points={pts(polygon.map(([x, y]) => [x + height, y + height] as const))}
      className="art-shadow"
    />
  );
}

/** Rises from its outline to a flat top: one lit face per side. */
function Block({
  outline,
  inset,
  name,
  random,
}: {
  outline: readonly Pt[];
  inset: number;
  name: string;
  random: () => number;
}) {
  const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
  const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  const top = outline.map((p) => mix(p, [cx, cy], inset * (0.8 + 0.4 * random())));
  return (
    <>
      {outline.map((a, i) => {
        const j = (i + 1) % outline.length;
        const b = outline[j]!;
        const mid = mix(a, b, 0.5);
        return (
          <polygon
            key={i}
            points={pts([a, b, top[j]!, top[i]!])}
            className={`${name}-${lit(mid[0] - cx, mid[1] - cy)}`}
          />
        );
      })}
      <polygon points={pts(top)} className={`${name}-top`} />
    </>
  );
}

/** The outline with each side broken into `per` points pushed in a little: a natural edge. */
function rough(polygon: readonly Pt[], per: number, depth: number, random: () => number): Pt[] {
  const cx = polygon.reduce((s, p) => s + p[0], 0) / polygon.length;
  const cy = polygon.reduce((s, p) => s + p[1], 0) / polygon.length;
  return polygon.flatMap((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    return Array.from({ length: per }, (_, k) =>
      mix(mix(a, b, k / per), [cx, cy], (k === 0 ? 0.12 : 0.02) + depth * random()),
    );
  });
}

function Ruin({ t }: { t: TerrainFeature }) {
  const random = scatter(t.id);
  const c: Pt = t.centre;
  const inner = t.polygon.map((p) => mix(p, c, 0.05));
  const stones: { x: number; y: number; r: number }[] = [];
  const [a, b, , d] = t.polygon as unknown as [Pt, Pt, Pt, Pt];
  for (let i = 0; i < 9; i++) {
    const u = 0.12 + 0.76 * random();
    const v = 0.12 + 0.76 * random();
    stones.push({
      x: a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v,
      y: a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v,
      r: 0.09 + 0.16 * random(),
    });
  }
  // Broken walls: stretches of each side, with a gap somewhere along it.
  const walls = inner.flatMap((p, i) => {
    const q = inner[(i + 1) % inner.length]!;
    const gap = 0.3 + 0.35 * random();
    const width = 0.12 + 0.14 * random();
    return [
      [p, mix(p, q, gap)] as const,
      [mix(p, q, gap + width), mix(p, q, 0.86 + 0.14 * random())] as const,
    ];
  });
  return (
    <>
      <Shadow polygon={t.polygon} height={0.16} />
      <polygon points={pts(t.polygon)} className="ruin-floor" />
      {stones.map((s, i) => (
        <g key={i}>
          <circle cx={n(s.x + 0.06)} cy={n(s.y + 0.06)} r={n(s.r)} className="art-shadow" />
          <circle cx={n(s.x)} cy={n(s.y)} r={n(s.r)} className="ruin-stone" />
        </g>
      ))}
      {(['shade', 'side', 'top'] as const).map((layer, k) => (
        <g key={layer} className={`ruin-wall-${layer}`}>
          {walls.map(([p, q], i) => {
            const o = [0.16, 0, -0.06][k]!;
            return (
              <line key={i} x1={n(p[0] + o)} y1={n(p[1] + o)} x2={n(q[0] + o)} y2={n(q[1] + o)} />
            );
          })}
        </g>
      ))}
    </>
  );
}

function Outcrop({ t }: { t: TerrainFeature }) {
  const random = scatter(t.id);
  const edge = rough(t.polygon, 3, 0.1, random);
  const ledge = rough(
    edge.map((p) => mix(p, t.centre, 0.42)),
    1,
    0.1,
    random,
  );
  return (
    <>
      <polygon points={pts(t.polygon)} className="outcrop-ground" />
      <Shadow polygon={edge} height={0.3} />
      <Block outline={edge} inset={0.32} name="rock" random={random} />
      <Block outline={ledge} inset={0.45} name="rock" random={random} />
    </>
  );
}

function Spire({ t }: { t: TerrainFeature }) {
  const random = scatter(t.id);
  const edge = rough(t.polygon, 2, 0.08, random);
  return (
    <>
      <circle cx={t.centre[0]} cy={t.centre[1]} r={4} className="spire-aura" />
      <Shadow polygon={edge} height={0.5} />
      <Block outline={edge} inset={0.55} name="crystal" random={random} />
      <circle cx={t.centre[0]} cy={t.centre[1]} r={0.9} className="spire-heart" />
    </>
  );
}

export function TerrainArt({ t }: { t: TerrainFeature }) {
  if (t.kind === 'ruin') return <Ruin t={t} />;
  if (t.kind === 'outcrop') return <Outcrop t={t} />;
  return <Spire t={t} />;
}
