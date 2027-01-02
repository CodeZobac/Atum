import { roomBounds, mounting } from "./roomModel";
import { load } from "../engine/load";
import { solar } from "../engine/solar";
import { recordsFor } from "./scene";
import { spectra, timeLabel, type Sample } from "./daylight";
import type { Project } from "./types";

// One private WASM engine per scan. Return summaries, never 10 MB of buffers.
self.onmessage = async ({ data: p }: MessageEvent<Project>) => {
  try {
    const { Engine, memory } = await load(),
      e = new Engine();
    try {
      const l = p.light,
        { input, shape } = recordsFor(p.pieces);
      e.set_solar_mode(true);
      e.set_room(roomBounds(p));
      if (p.frame)
        e.set_frame(
          new Float32Array([p.width, p.height, p.frame.rim, p.frame.depth]),
        );
      e.set_mirrors(input);
      e.set_prisms(shape);
      const aperture = new Float32Array([
        l.wx - mounting(p).x,
        l.wy + 2 - mounting(p).height,
        l.width,
        l.apertureHeight,
      ]);
      const samples: Sample[] = [];
      for (let minute = 0; minute < 1440; minute += 5) {
        if (minute % 60 === 0) self.postMessage({ progress: minute / 1440 });
        let ray;
        try {
          ray = solar({ ...l, time: timeLabel(minute) }, l.count);
        } catch (error) {
          if (!String(error).includes("skipped or repeated")) throw error;
          samples.push({ minute, sun: false, skipped: true, spots: [] });
          continue;
        }
        const sun = ray.state === "Daylight";
        if (!sun || !shape.length) {
          samples.push({ minute, sun, spots: [] });
          continue;
        }
        e.trace_solar(aperture, ...ray.direction, l.count, l.limit);
        const unit = e.energy()[0] / l.count;
        const hits = new Float32Array(
          memory.buffer,
          e.hit_ptr_bytes(),
          e.hit_active_floats(),
        );
        samples.push({ minute, sun, spots: spectra(hits, l.radius, unit) });
      }
      self.postMessage({ samples });
    } finally {
      e.free();
    }
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
