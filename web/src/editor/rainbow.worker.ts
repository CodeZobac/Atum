import { load } from "../engine/load";
import { recordsFor } from "./scene";
import { measure, resolved } from "./spectrum";
import { directions, follow, ledInput, modules, pack } from "./led";
import { targetGeometry, candidates, type Aim } from "./rainbow";
import { validate } from "./model";
import type { Project } from "./types";
self.onmessage = async ({
  data: { p, lamp },
}: MessageEvent<{ p: Project; lamp: number }>) => {
  try {
    const { Engine, memory } = await load(),
      e = new Engine();
    try {
      const list = modules(p),
        l = list[lamp],
        path = targetGeometry(p, l);
      if (!path) throw Error("Termina o percurso num prisma.");
      const n = Math.floor(p.light.count / list.length);
      if (n < 8) throw Error("Usa pelo menos 8 raios por LED.");
      e.set_solar_mode(true);
      if (p.frame)
        e.set_frame(
          new Float32Array([p.width, p.height, p.frame.rim, p.frame.depth]),
        );
      const glass = recordsFor(p.pieces).shape;
      e.set_prisms(glass);
      const evaluate = (project: Project, count: number) => {
        const single = { ...project, ...pack([modules(project)[lamp]]) };
        e.set_mirrors(
          recordsFor(project.pieces.filter((x) => x.type === "mirror")).input,
        );
        e.trace_aimed(
          ledInput(single)!,
          directions(single)!,
          count,
          p.light.limit,
        );
        const a = new Float32Array(
          memory.buffer,
          e.hit_ptr_bytes(),
          e.hit_active_floats(),
        );
        return measure(a, 1 / count);
      };
      const before = evaluate(p, n);
      const trial = (a: Aim) => {
        const next = follow({
          ...p,
          ...pack(list.map((x, i) => (lamp === i ? { ...x, sweet: a } : x))),
        });
        if (
          next.pieces.some(
            (x, i) =>
              x.height !== p.pieces[i].height ||
              x.width !== p.pieces[i].width ||
              x.position !== p.pieces[i].position ||
              (x.type === "prism" && x !== p.pieces[i]),
          )
        )
          throw Error("Geometria alterada");
        if (
          JSON.stringify(ledInput(next)) !== JSON.stringify(ledInput(p)) ||
          JSON.stringify(directions(next)) !== JSON.stringify(directions(p))
        )
          throw Error("A orientação do LED mudou.");
        validate(next);
        return next;
      };
      const options = candidates(path),
        ranked: { a: Aim; score: number }[] = [];
      for (const [i, a] of options.entries()) {
        if (i % 10 === 0)
          self.postMessage({ progress: (i / options.length) * 0.85 });
        try {
          const m = evaluate(trial(a), Math.min(n, 48));
          if (m) ranked.push({ a, score: m.score });
        } catch {
          continue;
        }
      }
      let best = before,
        choice: Aim | undefined;
      for (const { a } of ranked
        .sort((a, b) => b.score - a.score)
        .slice(0, 10)) {
        try {
          const next = trial(a),
            m = evaluate(next, n);
          if (
            !m ||
            m.count < 3 ||
            m.score <= (best?.score ?? 0) * 1.001 ||
            (resolved(best) && !resolved(m))
          )
            continue;
          // In multi-prism scenes discard improvements independent of the chosen glass.
          if (glass.length > 12) {
            e.set_prisms(
              recordsFor(p.pieces.filter((x) => x !== path.at(-1))).shape,
            );
            let control;
            try {
              control = evaluate(next, n);
            } finally {
              e.set_prisms(glass);
            }
            if (control && control.score >= m.score * 0.99) continue;
          }
          best = m;
          choice = a;
        } catch {
          continue;
        }
      }
      self.postMessage({ choice, before, best, tried: options.length });
    } finally {
      e.free();
    }
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
