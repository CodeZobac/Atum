import { load } from "../engine/load";
import { recordsFor } from "./scene";
import { directions, ledInput, modules, pack } from "./led";
import { solve, readSpectrum } from "./inverse";
import { roomBounds, type Goal } from "./roomModel";
import type { Project } from "./types";

self.onmessage = async ({
  data: { p, lamp, goal },
}: MessageEvent<{ p: Project; lamp: number; goal: Goal }>) => {
  try {
    const { Engine, memory } = await load(),
      e = new Engine();
    try {
      e.set_solar_mode(true);
      e.set_room(roomBounds(p));
      if (p.frame)
        e.set_frame(
          new Float32Array([p.width, p.height, p.frame.rim, p.frame.depth]),
        );
      const empty = new Float32Array();
      if (goal.quality === "fine" && typeof e.trace_fine !== "function")
        throw Error("Motor sem espectro fino.");
      const result = solve(
        p,
        lamp,
        goal,
        (project, count, fine) => {
          const single = { ...project, ...pack([modules(project)[lamp]]) };
          const { input, shape } = recordsFor(project.pieces);
          e.set_prisms(empty);
          e.set_mirrors(input);
          e.set_prisms(shape);
          const args = [
            ledInput(single)!,
            directions(single)!,
            count,
            p.light.limit,
          ] as const;
          if (fine) e.trace_fine(...args);
          else e.trace_aimed(...args);
          return readSpectrum(
            new Float32Array(
              memory.buffer,
              e.hit_ptr_bytes(),
              e.hit_active_floats(),
            ),
            count,
            goal,
            fine,
          );
        },
        (progress) => self.postMessage({ progress }),
      );
      self.postMessage(result);
    } finally {
      e.free();
    }
  } catch (err) {
    self.postMessage({ error: String(err) });
  }
};
