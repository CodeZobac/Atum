import { load } from "../engine/load";
import { recordsFor } from "./scene";
import { measure, resolved, type Measurement } from "./spectrum";
import { directions, ledInput, modules, pack } from "./led";
import { candidates, type Aim } from "./rainbow";
import {
  inside,
  pose,
  refine,
  searchPath,
  sweep,
  type Choice,
} from "./prismSearch";
import type { Project } from "./types";
self.onmessage = async ({
  data: { p, lamp, move },
}: MessageEvent<{ p: Project; lamp: number; move: boolean }>) => {
  try {
    const { Engine, memory } = await load(),
      e = new Engine();
    try {
      const list = modules(p),
        l = list[lamp],
        path = searchPath(p, l);
      if (!path) throw Error("Termina o percurso num prisma.");
      const prism = path.at(-1)!,
        n = Math.floor(p.light.count / list.length);
      if (n < 8) throw Error("Usa pelo menos 8 raios por LED.");
      e.set_solar_mode(true);
      if (p.frame)
        e.set_frame(
          new Float32Array([p.width, p.height, p.frame.rim, p.frame.depth]),
        );
      const empty = new Float32Array();
      function evaluate(project: Project, count: number, omit = false) {
        const single = { ...project, ...pack([modules(project)[lamp]]) };
        const { input, shape } = recordsFor(
          omit
            ? project.pieces.filter((x) => x.id !== prism.id)
            : project.pieces,
        );
        e.set_prisms(empty);
        e.set_mirrors(input);
        e.set_prisms(shape);
        e.trace_aimed(
          ledInput(single)!,
          directions(single)!,
          count,
          p.light.limit,
        );
        return measure(
          new Float32Array(
            memory.buffer,
            e.hit_ptr_bytes(),
            e.hit_active_floats(),
          ),
          1 / count,
        );
      }
      const before = evaluate(p, n);
      let best = before,
        choice: Choice | undefined,
        tried = 0;
      const ranked: { candidate: Choice; m: Measurement }[] = [];
      const sort = () =>
        ranked.sort(
          (a, b) =>
            Number(resolved(b.m)) - Number(resolved(a.m)) ||
            b.m.score - a.m.score,
        );
      function scan(options: Choice[], start: number, end: number) {
        for (const [i, candidate] of options.entries()) {
          if (i % 12 === 0)
            self.postMessage({
              progress: start + ((end - start) * i) / options.length,
            });
          tried++;
          try {
            if (move) candidate.prism = inside(p, prism, candidate.prism);
            const next = pose(p, lamp, candidate);
            const m = evaluate(next, Math.min(48, n));
            if (m && m.count >= 3) ranked.push({ candidate, m });
          } catch {
            continue;
          }
        }
      }
      const aims: (Aim | undefined)[] =
        path.length > 1 ? candidates(path) : [undefined];
      scan(
        aims.map((aim) => ({ prism, aim })),
        0,
        move ? 0.2 : 0.9,
      );
      if (move) {
        const angles = sweep(p, l, path);
        scan(
          angles.flatMap((prism) =>
            [aims[0], aims[1], aims[2]]
              .slice(0, Math.min(3, aims.length))
              .map((aim) => ({ prism, aim })),
          ),
          0.2,
          0.65,
        );
        const seen = new Set<string>();
        const finalists = sort()
          .filter(({ candidate: c }) => {
            const key = c.prism.q.join();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .slice(0, 5);
        scan(
          finalists.flatMap(({ candidate: c }) => [
            ...refine(c.prism).map((prism) => ({ ...c, prism })),
            ...aims.filter((_, i) => i % 4 === 0).map((aim) => ({ ...c, aim })),
          ]),
          0.65,
          0.9,
        );
      }
      const finalists = sort().slice(0, 18);
      for (const [i, { candidate }] of finalists.entries()) {
        self.postMessage({ progress: 0.9 + (0.1 * i) / finalists.length });
        try {
          const next = pose(p, lamp, candidate),
            m = evaluate(next, n);
          if (
            !m ||
            !resolved(m) ||
            (resolved(best) && m.score <= (best?.score ?? 0) * 1.001)
          )
            continue;
          if (p.pieces.filter((x) => x.type === "prism").length > 1) {
            const control = evaluate(next, n, true);
            if (control && control.score >= m.score * 0.99) continue;
          }
          best = m;
          choice = candidate;
        } catch {
          continue;
        }
      }
      self.postMessage({ choice, before, best, tried });
    } finally {
      e.free();
    }
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
