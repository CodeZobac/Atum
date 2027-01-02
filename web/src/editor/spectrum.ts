// Measure strongest RGB arrivals from the same launch on the same surface.
// Panel and rear wall share a ledger entry, but are distinct image planes.
export type Measurement = {
  center: [number, number, number];
  face: number;
  span: number;
  width: number;
  power: number;
  score: number;
  count: number;
};
export function measure(a: Float32Array, unit: number) {
  const surfaces = new Map<number, Map<number, number[]>>();
  for (let i = 0; i < a.length; i += 10) {
    const nm = a[i + 8],
      k = nm === 450 ? 0 : nm === 530 ? 1 : nm === 620 ? 2 : -1;
    if (k < 0 || a[i + 6] < unit * 0.002) continue;
    const face = a[i + 7] === 4 && Math.abs(a[i + 2]) < 1e-5 ? 6 : a[i + 7];
    let groups = surfaces.get(face);
    if (!groups) {
      groups = new Map();
      surfaces.set(face, groups);
    }
    const id = a[i + 9];
    let g = groups.get(id);
    if (!g) {
      g = [-1, -1, -1];
      groups.set(id, g);
    }
    if (g[k] < 0 || a[i + 6] > a[g[k] + 6]) g[k] = i;
  }
  let best: Measurement | undefined;
  for (const [face, groups] of surfaces) {
    const rows: { b: number; r: number; g: number; w: number }[] = [];
    let power = 0;
    const axis = [0, 0, 0];
    for (const [b, g, r] of groups.values()) {
      if (b < 0 || g < 0 || r < 0) continue;
      const dist = (i: number, j: number) =>
        Math.hypot(a[i] - a[j], a[i + 1] - a[j + 1], a[i + 2] - a[j + 2]);
      const span = dist(b, r),
        left = dist(b, g),
        right = dist(g, r);
      if (
        span < 0.0001 ||
        Math.min(left, right) < 0.08 * span ||
        left + right > span * 1.08
      )
        continue;
      const w = Math.min(a[b + 6], a[g + 6], a[r + 6]);
      power += w;
      rows.push({ b, r, w, g });
      for (let k = 0; k < 3; k++) axis[k] += w * (a[r + k] - a[b + k]);
    }
    if (!power) continue;
    const span = Math.hypot(...axis) / power;
    if (span < 1e-6) continue;
    const project = (i: number) =>
      (axis[0] * a[i] + axis[1] * a[i + 1] + axis[2] * a[i + 2]) /
      (span * power);
    const sigma = (key: "b" | "r") => {
      const mean =
        rows.reduce((s, row) => s + project(row[key]) * row.w, 0) / power;
      return Math.sqrt(
        rows.reduce(
          (s, row) => s + (project(row[key]) - mean) ** 2 * row.w,
          0,
        ) / power,
      );
    };
    const width = 2 * (sigma("b") + sigma("r"));
    const score =
      ((power * span) / (0.002 + width)) * Math.min(1, rows.length / 8);
    if (!best || score > best.score)
      best = {
        center: [0, 1, 2].map(
          (k) => rows.reduce((s, row) => s + a[row.g + k] * row.w, 0) / power,
        ) as [number, number, number],
        face,
        span,
        width,
        power,
        score,
        count: rows.length,
      };
  }
  return best;
}
export function resolved(m?: Measurement) {
  return !!m && m.count >= 3 && m.span > Math.max(0.001, m.width);
}
// Reconstruction kernel, not the diameter of a simulated spot. Each traced hit
// keeps its own position. Estimate spacing from the observed transverse spread.
export function spacing(a: Float32Array, n: number) {
  const bins = new Map<number, number[]>();
  for (let i = 0; i < a.length; i += 10) {
    const f = a[i + 7],
      u = (Math.floor(f / 2) + 1) % 3,
      v = (u + 1) % 3,
      key = (f === 4 && Math.abs(a[i + 2]) < 1e-5 ? 6 : f) * 1000 + a[i + 8];
    const t = bins.get(key) ?? [0, 0, 0, 0, 0, 0];
    const x = a[i + u],
      y = a[i + v],
      w = a[i + 6];
    t[0] += w;
    t[1] += w * x;
    t[2] += w * y;
    t[3] += w * x * x;
    t[4] += w * y * y;
    t[5] += w * w;
    bins.set(key, t);
  }
  let sum = 0,
    total = 0;
  for (const [w, x, y, xx, yy, ww] of bins.values()) {
    if (!w) continue;
    const variance = Math.max(0, (xx + yy) / w - (x * x + y * y) / (w * w));
    sum +=
      w *
      Math.min(
        0.018,
        6 * Math.sqrt(variance / Math.max(1, Math.min(n, (w * w) / ww))),
      );
    total += w;
  }
  return total ? Math.max(0.00065, sum / total) : 0.001;
}
