/**
 * Deterministic L2-regularised logistic regression (M5h), fitted by Newton's method (IRLS)
 * for a fixed number of iterations: the same rows in the same order always give the same
 * weights. Columns are scaled by their root mean square before the fit and the weights scaled
 * back after, so the penalty treats every feature alike. The loss is the mean over rows, so
 * the penalty does not depend on how many rows there are.
 *
 * Pure: plain arrays, no I/O.
 */

export interface LogisticOptions {
  /** Penalty on the squared (scaled) weights; default 0.01. */
  l2?: number;
  /** Newton steps; default 30. */
  iterations?: number;
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

/** Solves `a x = b` by Gaussian elimination with partial pivoting (a is copied). */
export function solve(a: readonly (readonly number[])[], b: readonly number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    [m[c], m[p]] = [m[p]!, m[c]!];
    const piv = m[c]![c]!;
    if (Math.abs(piv) < 1e-12) throw new Error('singular system');
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / piv;
      if (f === 0) continue;
      for (let k = c; k <= n; k++) m[r]![k]! -= f * m[c]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/**
 * Weights `w` maximising mean(y log p + (1 - y) log(1 - p)) - l2/2 |w|^2 with p = sigmoid(w.x),
 * `y` in [0, 1]. Rows are `xs[i]`; all rows have the same length.
 */
export function fitLogistic(
  xs: readonly (readonly number[])[],
  ys: readonly number[],
  opts: LogisticOptions = {},
): number[] {
  const { l2 = 0.01, iterations = 30 } = opts;
  const n = xs.length;
  const d = xs[0]?.length ?? 0;
  if (d === 0 || xs.length !== ys.length) throw new Error('fitLogistic: no rows or bad labels');
  const scale = new Array<number>(d).fill(0);
  for (const x of xs) for (let j = 0; j < d; j++) scale[j]! += x[j]! * x[j]!;
  for (let j = 0; j < d; j++) {
    const rms = Math.sqrt(scale[j]! / xs.length);
    scale[j] = rms > 0 ? rms : 1;
  }
  const zs = xs.map((x) => x.map((v, j) => v / scale[j]!));
  let w = new Array<number>(d).fill(0);
  for (let it = 0; it < iterations; it++) {
    // Sums over rows; divided by n below, then the penalty is added.
    const g = new Array<number>(d).fill(0);
    const h = Array.from({ length: d }, () => new Array<number>(d).fill(0));
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i]!;
      let s = 0;
      for (let j = 0; j < d; j++) s += w[j]! * z[j]!;
      const p = sigmoid(s);
      const r = ys[i]! - p;
      const v = p * (1 - p);
      for (let j = 0; j < d; j++) {
        g[j]! += r * z[j]!;
        const vz = v * z[j]!;
        const row = h[j]!;
        for (let k = j; k < d; k++) row[k]! += vz * z[k]!;
      }
    }
    for (let j = 0; j < d; j++) {
      g[j] = g[j]! / n - l2 * w[j]!;
      for (let k = j; k < d; k++) h[j]![k] = h[j]![k]! / n;
      for (let k = 0; k < j; k++) h[j]![k] = h[k]![j]!;
      // A tiny ridge as well, so a column that never varies cannot make the system singular.
      h[j]![j]! += l2 + 1e-9;
    }
    const step = solve(h, g);
    w = w.map((wj, j) => wj + step[j]!);
  }
  return w.map((wj, j) => wj / scale[j]!);
}

/** Least-squares `c` minimising sum (y - c s)^2: the factor that turns scores `s` into `y`. */
export function scaleTo(scores: readonly number[], ys: readonly number[]): number {
  let num = 0;
  let den = 0;
  for (let i = 0; i < scores.length; i++) {
    num += scores[i]! * ys[i]!;
    den += scores[i]! * scores[i]!;
  }
  return den > 0 ? num / den : 0;
}
