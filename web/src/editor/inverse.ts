import { Vector3 } from "three";
import type { Goal } from "./roomModel";
import type { Piece, Project, Vec } from "./types";
import { along, modules, mount, pack, rail, unlock, follow } from "./led";
import { inside, rotated, searchPath, sweep, type Choice } from "./prismSearch";
import { candidates, validAim, type Aim } from "./rainbow";
import { validate } from "./model";

export type Solution = {
  project: Project;
  face: number;
  start: Vec;
  end: Vec;
  span: number;
  width: number;
  power: number;
  score: number;
  stability: number;
  error: number;
  continuity: number;
};
export type Reading = Omit<Solution, "project" | "stability">;
const fastBands = [380, 450, 490, 530, 580, 620, 700];
const fineBands = Array.from({ length: 31 }, (_, i) => 400 + 10 * i);
const dist = (a: Vec, b: Vec) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function lineError(a: Vec, b: Vec, [u, v]: [Vec, Vec]) {
  return (
    Math.min(
      Math.hypot(dist(a, u), dist(b, v)),
      Math.hypot(dist(a, v), dist(b, u)),
    ) / Math.SQRT2
  );
}

// One ordered spectrum per launch. Never assemble a rainbow from unrelated
// reflections or from different surfaces (the panel shares wall 4's bin).
export function readSpectrum(
  h: Float32Array,
  count: number,
  goal: Goal,
  fine = false,
): Reading | undefined {
  const bands = fine ? fineBands : fastBands,
    last = bands.length - 1;
  const groups = new Map<number, number[]>();
  for (let i = 0; i < h.length; i += 10) {
    const face = h[i + 7] === 4 && Math.abs(h[i + 2]) < 1e-5 ? 6 : h[i + 7];
    if (face !== goal.face || h[i + 6] < 0.01 / (count * bands.length))
      continue;
    const k = bands.indexOf(h[i + 8]);
    if (k < 0) continue;
    const id = h[i + 9];
    let row = groups.get(id);
    if (!row) groups.set(id, (row = Array(bands.length).fill(-1)));
    if (row[k] === -1 || h[row[k] + 6] < h[i + 6]) row[k] = i;
  }
  const point = (i: number) => new Vector3(h[i], h[i + 1], h[i + 2]);
  const rows: { indices: number[]; weight: number }[] = [];
  const centers = bands.map(() => new Vector3());
  let total = 0,
    power = 0;
  for (const indices of groups.values()) {
    if (indices.includes(-1)) continue;
    const a = point(indices[0]),
      d = point(indices[last]).sub(a),
      length = d.length();
    if (length < 0.0005) continue;
    d.normalize();
    let previous = 0,
      ordered = true;
    for (let k = 1; k <= last; k++) {
      const step = point(indices[k]).sub(a),
        t = step.dot(d);
      if (
        t <= previous ||
        step.addScaledVector(d, -t).length() > 0.1 * length
      ) {
        ordered = false;
        break;
      }
      previous = t;
    }
    if (!ordered) continue;
    const weight = Math.min(...indices.map((i) => h[i + 6]));
    indices.forEach((i, k) => {
      centers[k].addScaledVector(point(i), weight);
      power += h[i + 6];
    });
    rows.push({ indices, weight });
    total += weight;
  }
  if (rows.length < 3) return;
  centers.forEach((c) => c.divideScalar(total));
  const axis = centers[last].clone().sub(centers[0]),
    span = axis.length();
  if (span < 0.001) return;
  axis.normalize();
  // Longitudinal 4-sigma spot width measures overlap along the colour axis.
  let variance = 0,
    gaps = 0;
  for (const { indices, weight } of rows)
    indices.forEach((i, k) => {
      variance += weight * point(i).sub(centers[k]).dot(axis) ** 2;
    });
  const width = 4 * Math.sqrt(variance / (total * bands.length));
  for (let k = 1; k <= last; k++) {
    const delta = centers[k].clone().sub(centers[k - 1]);
    if (delta.dot(axis) <= 0) return;
    gaps += Math.max(0, delta.length() - width - 0.001);
  }
  const start = centers[0].toArray() as Vec,
    end = centers[last].toArray() as Vec;
  const continuity = Math.max(0, 1 - gaps / span);
  const error = goal.line
    ? lineError(start, end, goal.line)
    : Math.abs(goal.length - span);
  const contrast = span / (0.001 + width);
  const fit =
    1 /
    (1 +
      (error /
        Math.max(
          0.005,
          0.12 * (goal.line ? dist(...goal.line) : goal.length),
        )) **
        2);
  const [lengthWeight, contrastWeight, powerWeight, coverageWeight] = {
    balanced: [1, 1, 0.7, 1],
    long: [2, 0.6, 0.5, 0.6],
    colour: [0.5, 1.6, 0.5, 2],
    bright: [0.5, 0.6, 1.6, 0.6],
  }[goal.mode];
  power = Math.min(1, power);
  const score =
    fit *
    span ** lengthWeight *
    Math.min(contrast, 20) ** contrastWeight *
    power ** powerWeight *
    (0.15 + 0.85 * continuity) ** coverageWeight *
    Math.min(1, rows.length / 8);
  return {
    start,
    end,
    span,
    width,
    continuity,
    power,
    error,
    score,
    face: goal.face,
  };
}

const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
function translated(piece: Piece, axis: Vector3, step: number): Piece {
  return {
    ...piece,
    position: new Vector3(...piece.position)
      .addScaledVector(axis, step)
      .toArray(),
  };
}
function replace(p: Project, part: Piece): Project {
  return { ...p, pieces: p.pieces.map((x) => (x.id === part.id ? part : x)) };
}
type Trial = Choice & { slide: number };
type Trace = (
  project: Project,
  count: number,
  fine: boolean,
) => Reading | undefined;
const byScore = (a: { score: number }, b: { score: number }) =>
  b.score - a.score;
const distinct = (a: Reading, b: Reading) =>
  lineError(a.start, a.end, [b.start, b.end]) >
    Math.max(0.005, 0.02 * Math.min(a.span, b.span)) ||
  Math.abs(a.power - b.power) > 0.05;

// Use the inexpensive seven-band model for exploration, then resample each
// finalist and its physical tolerances with the requested spectral model.
export function solve(
  p: Project,
  lamp: number,
  goal: Goal,
  trace: Trace,
  progress: (n: number) => void,
) {
  const lamps = modules(p),
    l = lamps[lamp];
  if (!l?.enabled) throw Error("Seleciona um LED ativo.");
  const path = searchPath(p, l);
  if (!path) throw Error("Termina o percurso num prisma.");
  const prism = path.at(-1)!,
    fine = goal.quality === "fine";
  const budget = Math.min(
    fine ? 400 : Infinity,
    Math.floor(Math.min(p.light.count, fine ? 400 : Infinity) / lamps.length),
  );
  if (budget < 8) throw Error("Usa pelo menos 8 raios por LED.");
  const original: Trial = { prism, aim: l.sweet, slide: 0 };
  const mirrors = path.length > 1 && goal.mirrors;
  function project({ prism: part, aim, slide }: Trial) {
    if (goal.shift && part !== prism) part = inside(p, prism, part);
    const list = [...lamps];
    const light = slide ? mount(p, l, rail(l), along(p, l) + slide) : { ...l };
    if (aim) light.sweet = aim;
    else delete light.sweet;
    list[lamp] = light;
    const next = { ...replace(p, part), ...pack(list) };
    const tracked = follow(next);
    // A fixed optic must not silently move as a side effect of target tracking.
    const changed = tracked.pieces.some(
      (piece, i) =>
        piece.type === "mirror" &&
        piece.q.some((q, k) => Math.abs(q - p.pieces[i].q[k]) > 1e-8),
    );
    const led = modules(tracked)[lamp];
    const moved =
      Math.abs(along(p, led) - along(p, l)) + Math.abs(led.z - l.z) > 1e-8;
    if ((!mirrors && changed) || (!goal.led && moved)) {
      if (aim !== l.sweet) return;
      return;
    }
    if (
      tracked.pieces.some(
        (x, i) =>
          x.width !== p.pieces[i].width || x.height !== p.pieces[i].height,
      )
    )
      return;
    validate(tracked);
    return tracked;
  }
  let tried = 0;
  const ranked: (Reading & { trial: Trial; project: Project })[] = [];
  const seen = new Set<string>();
  function scan(options: Trial[], from: number, to: number) {
    for (const [i, trial] of options.entries()) {
      if (i % 24 === 0) progress(from + ((to - from) * i) / options.length);
      const key = [
        ...trial.prism.q,
        ...trial.prism.position,
        trial.slide,
        ...(trial.aim ?? []),
      ]
        .map((v) => v.toFixed(7))
        .join();
      if (seen.has(key)) continue;
      seen.add(key);
      tried++;
      try {
        const next = trial === original ? p : project(trial);
        if (!next) continue;
        const m = trace(next, Math.min(40, budget), false);
        if (m) ranked.push({ trial, project: next, ...m });
      } catch {
        /* An individual assembly can be out of bounds or intersect. */
      }
    }
    ranked.sort(byScore);
  }
  function leaders(n: number) {
    const keys = new Set<string>();
    return ranked
      .filter(({ trial: t }) => {
        const key = [
          ...t.prism.q,
          ...t.prism.position,
          t.slide,
          ...(t.aim ?? []),
        ]
          .map((v) => v.toFixed(3))
          .join();
        if (keys.has(key)) return false;
        keys.add(key);
        return true;
      })
      .slice(0, n);
  }
  const aims = mirrors ? candidates(path) : [];
  const initial = [original, ...aims.map((aim) => ({ ...original, aim }))];
  if (goal.move)
    for (const part of sweep(p, l, path)) {
      initial.push({ ...original, prism: part });
      for (const aim of aims.slice(1, 3))
        initial.push({ ...original, prism: part, aim });
    }
  scan(initial, 0, 0.35);
  // Always probe the nominal neighbourhood, even for a narrow lobe missed
  // by the coarse sweep or by the low sample count.
  for (const [stage, step] of [2, 0.5, 0.1, 0.01].entries()) {
    const options: Trial[] = [];
    for (const t of [original, ...leaders(6).map((x) => x.trial)]) {
      for (const sign of [-1, 1]) {
        for (const axis of axes) {
          if (goal.move)
            options.push({ ...t, prism: rotated(t.prism, axis, sign * step) });
          if (goal.shift)
            options.push({
              ...t,
              prism: translated(
                t.prism,
                axis,
                sign * [0.005, 0.002, 0.0005, 0.0001][stage],
              ),
            });
        }
        if (goal.led)
          options.push({
            ...t,
            slide: Math.max(
              -0.01,
              Math.min(
                0.01,
                t.slide + sign * [0.005, 0.002, 0.0005, 0.0001][stage],
              ),
            ),
          });
        if (mirrors)
          for (let k = 0; k < (path.length > 2 ? 5 : 3); k++) {
            const aim: Aim = [...(t.aim ?? aims[0])];
            aim[k] += sign * [0.1, 0.03, 0.008, 0.001][stage];
            if (validAim(aim)) options.push({ ...t, aim });
          }
      }
    }
    scan(options, 0.35 + stage * 0.1, 0.45 + stage * 0.1);
  }
  // Do not spend the whole verification budget on a single local maximum.
  const varied: typeof ranked = [];
  for (const r of ranked) {
    if (varied.every((x) => distinct(x, r))) varied.push(r);
    if (varied.length === 8) break;
  }
  const finalists = [
    ...new Set([p, ...[...leaders(8), ...varied].map((x) => x.project)]),
  ];
  const verified: Solution[] = [];
  for (const [i, next] of finalists.entries()) {
    progress(0.75 + (0.1 * i) / finalists.length);
    try {
      const m = trace(next, budget, fine);
      if (m && m.span > m.width)
        verified.push({ ...m, project: next, stability: 0 });
    } catch (err) {
      if (next === p) throw err;
    }
  }
  // Perturb each mounted optic, not the design parameters: holding the other
  // optics fixed avoids compensating the very errors we are testing.
  const shortlist: Solution[] = [];
  for (const m of verified.sort(byScore)) {
    if (
      m.project === p ||
      (shortlist.length < 7 && shortlist.every((other) => distinct(m, other)))
    )
      shortlist.push(m);
  }
  for (const [i, m] of shortlist.entries()) {
    const mounted = path.map(
      (item) => m.project.pieces.find((x) => x.id === item.id)!,
    );
    for (const part of mounted)
      for (const axis of axes)
        for (const sign of [-1, 1]) {
          for (const test of [
            rotated(part, axis, sign * 0.25),
            translated(part, axis, sign * 0.0005),
          ]) {
            try {
              const shifted = replace(m.project, test);
              validate(shifted);
              const probe = trace(shifted, Math.min(budget, 96), fine);
              if (!probe || probe.span <= probe.width) continue;
              const drift = lineError(m.start, m.end, [probe.start, probe.end]);
              m.stability +=
                Math.min(1, probe.score / m.score) /
                (1 + drift / Math.max(0.005, m.span * 0.1));
            } catch {
              /* A physically impossible offset has zero retention. */
            }
          }
        }
    m.stability /= 12 * mounted.length;
    m.score *= 0.4 + 0.6 * m.stability;
    progress(0.85 + (0.15 * (i + 1)) / shortlist.length);
  }
  const current = shortlist.find((x) => x.project === p);
  const solutions = current ? [current] : [];
  for (const m of shortlist.sort(byScore)) {
    if (solutions.length === 3) break;
    if (solutions.every((other) => distinct(m, other))) solutions.push(m);
  }
  return { solutions: solutions.sort(byScore), tried };
}
