import type { Project, Vec } from "./types";
export const faces = [
  "Parede esquerda",
  "Parede direita",
  "Piso",
  "Teto",
  "Parede da moldura",
  "Parede da janela",
];
export type Spectrum = {
  face: number;
  center: Vec;
  span: number;
  strength: number;
};
export type Sample = {
  minute: number;
  sun: boolean;
  spots: Spectrum[];
  skipped?: boolean;
};
export function timeLabel(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
export function scanKey(p: Project) {
  const { time, beams, spots, exposure, ...light } = p.light;
  return JSON.stringify([p.width, p.height, p.frame, p.mount, p.pieces, light]);
}
// Compare the strongest blue, green and red arrivals of ONE launch sample
// on ONE face. Never infer colour separation from unrelated white rays.
export function spectra(data: Float32Array, radius: number, unit: number) {
  const best = new Map<number, Spectrum>();
  const groups = new Map<number, number[]>();
  for (let i = 0; i < data.length; i += 10) {
    const nm = data[i + 8],
      band = nm === 450 ? 0 : nm === 530 ? 1 : nm === 620 ? 2 : -1;
    if (band < 0 || data[i + 6] < unit * 0.001) continue;
    const key = data[i + 9] * 6 + data[i + 7];
    let group = groups.get(key);
    if (!group) {
      group = [-1, -1, -1];
      groups.set(key, group);
    }
    if (group[band] < 0 || data[group[band] + 6] < data[i + 6]) group[band] = i;
  }
  const distance = (a: number, b: number) =>
    Math.hypot(
      data[a] - data[b],
      data[a + 1] - data[b + 1],
      data[a + 2] - data[b + 2],
    );
  for (const [blue, green, red] of groups.values()) {
    if (blue < 0 || green < 0 || red < 0) continue;
    const span = distance(blue, red),
      left = distance(blue, green),
      right = distance(green, red);
    if (
      span < radius ||
      Math.min(left, right) < 0.08 * span ||
      left + right > span * 1.08
    )
      continue;
    const face = data[green + 7],
      strength = Math.min(data[blue + 6], data[green + 6], data[red + 6]);
    const previous = best.get(face);
    if (!previous || strength * span > previous.strength * previous.span)
      best.set(face, {
        face,
        span,
        strength,
        center: [data[green], data[green + 1], data[green + 2]],
      });
  }
  return [...best.values()];
}
export function periods(samples: Sample[]) {
  const periods: {
    from: number;
    to: number;
    minute: number;
    spot: Spectrum;
  }[] = [];
  for (let face = 0; face < 6; face++) {
    let last: (typeof periods)[number] | undefined;
    for (const sample of samples) {
      const spot = sample.spots.find((s) => s.face === face);
      if (!spot) continue;
      if (!last || sample.minute - last.to !== 5) {
        last = {
          from: sample.minute,
          to: sample.minute,
          minute: sample.minute,
          spot,
        };
        periods.push(last);
      } else {
        last.to = sample.minute;
        if (spot.span * spot.strength > last.spot.span * last.spot.strength) {
          last.spot = spot;
          last.minute = sample.minute;
        }
      }
    }
  }
  return periods.sort((a, b) => a.from - b.from);
}
export function location(s: Spectrum) {
  const [x, y, z] = s.center,
    m = (n: number) => n.toFixed(2).replace(".", ",") + " m";
  return s.face < 2
    ? `${m(z + 0.1)} da parede traseira · ${m(y + 2)} do piso`
    : s.face < 4
      ? `${m(x + 3)} da esquerda · ${m(z + 0.1)} do fundo`
      : `${m(x + 3)} da esquerda · ${m(y + 2)} do piso`;
}
