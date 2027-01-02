import { clampMount, validDesign } from "./roomModel";
import { validAim } from "./rainbow";
import { follow, box, modules, fitLED, pack } from "./led";
import { section, profiles } from "./profiles";
import { Euler, Quaternion, Vector3 } from "three";
import { solar } from "../engine/solar";
import type { Light, Piece, Project, Vec } from "./types";

const rad = Math.PI / 180;
const tolerance = 1e-9; // metres: board contact and mirror/mirror numerical noise
const clearance = 1e-5; // v4 prism margin in metres

export function mm(project: Project, p: Piece): Vec {
  const [x, y, z] = p.position;
  return [
    (x + project.width / 2) * 1000,
    (y + project.height / 2) * 1000,
    z * 1000,
  ];
}
export function metres(project: Project, [x, y, z]: Vec): Vec {
  return [
    x / 1000 - project.width / 2,
    y / 1000 - project.height / 2,
    z / 1000,
  ];
}
export function quaternion([x, y, z]: Vec): Piece["q"] {
  return new Quaternion()
    .setFromEuler(new Euler(x * rad, y * rad, z * rad, "XYZ"))
    .normalize()
    .toArray();
}
function rotation(p: Piece) {
  return new Quaternion(...p.q).normalize();
}
export function angles(p: Piece): Vec {
  // Intrinsic XYZ: retain roll closer to the singularity than Three's Euler cutoff.
  const q = rotation(p);
  const u = new Vector3(1, 0, 0).applyQuaternion(q);
  const v = new Vector3(0, 1, 0).applyQuaternion(q);
  const n = new Vector3(0, 0, 1).applyQuaternion(q);
  const cy = Math.hypot(n.y, n.z);
  const x = cy > 1e-12 ? Math.atan2(-n.y, n.z) : Math.atan2(v.z, v.y);
  const z = cy > 1e-12 ? Math.atan2(-v.x, u.x) : 0;
  return [x / rad, Math.atan2(n.x, cy) / rad, z / rad];
}
export function vertices(p: Piece): Vector3[] {
  const x = p.width / 2,
    y = p.height / 2;
  const q = rotation(p),
    c = new Vector3(...p.position);
  const point = (a: number, b: number, d: number) =>
    new Vector3(a, b, d).applyQuaternion(q).add(c);
  if (p.type === "mirror")
    return [point(-x, -y, 0), point(x, -y, 0), point(x, y, 0), point(-x, y, 0)];
  return [-y, y].flatMap((h) => section(p).map(([x, z]) => point(x, h, z)));
}

function shape(p: Piece) {
  const q = rotation(p);
  const x = new Vector3(1, 0, 0).applyQuaternion(q);
  const y = new Vector3(0, 1, 0).applyQuaternion(q);
  const z = new Vector3(0, 0, 1).applyQuaternion(q);
  const edges = [x, y],
    normals = [z];
  if (p.type === "prism") {
    normals.push(y);
    const [left, right, tip] = section(p);
    for (const end of [left, right]) {
      const side = new Vector3(tip[0] - end[0], 0, tip[1] - end[1])
        .normalize()
        .applyQuaternion(q);
      edges.push(side);
      normals.push(side.clone().cross(y));
    }
  } else {
    // In-plane separating axes for two coplanar, zero-thickness rectangles.
    normals.push(x, y);
  }
  // Also test along each projected edge for two collinear edge-on mirrors.
  const front = edges.flatMap((e) => [
    new Vector3(-e.y, e.x, 0),
    new Vector3(e.x, e.y, 0),
  ]);
  return { p, points: vertices(p), edges, normals, front };
}
type Shape = ReturnType<typeof shape>;
function compare(a: Shape, b: Shape, warnings: string[]) {
  const margin =
    a.p.type === "prism" || b.p.type === "prism" ? clearance : tolerance;
  function separated(axis: Vector3, gap: number) {
    const length = axis.length();
    if (length < 1e-14) return false;
    let lo = Infinity,
      hi = -Infinity,
      otherLo = Infinity,
      otherHi = -Infinity;
    for (const p of a.points) {
      const d = p.dot(axis);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    for (const p of b.points) {
      const d = p.dot(axis);
      otherLo = Math.min(otherLo, d);
      otherHi = Math.max(otherHi, d);
    }
    return lo > otherHi + gap * length || otherLo > hi + gap * length;
  }
  const apart = (n: Vector3) => separated(n, margin);
  const ids = `Peças #${a.p.id} e #${b.p.id}`;
  if (
    !a.normals.some(apart) &&
    !b.normals.some(apart) &&
    !a.edges.some((e) => b.edges.some((f) => apart(e.clone().cross(f))))
  ) {
    throw Error(`${ids}: colisão ou folga insuficiente.`);
  }
  const distinct = (n: Vector3) => separated(n, tolerance);
  if (!a.front.some(distinct) && !b.front.some(distinct))
    warnings.push(
      `${ids}: sobreposição na projeção frontal. Verifique a profundidade e os suportes.`,
    );
}

function requireValid(ok: boolean, message: string) {
  if (!ok) throw Error(message);
}
function fields(value: object, keys: string, label: string) {
  const expected = keys.split(" ");
  requireValid(
    value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === expected.length &&
      expected.every((k) => Object.hasOwn(value, k)),
    `${label}: estrutura inválida ou campos desconhecidos.`,
  );
}
function named(s: string) {
  return typeof s === "string" && !!s.trim();
}
function tuple(v: number[], size: number) {
  return (
    Array.isArray(v) &&
    v.length === size &&
    Array.from(v).every(Number.isFinite)
  );
}
function integer(n: number, max: number) {
  return Number.isSafeInteger(n) && n >= 0 && n <= max;
}
function positive(n: number) {
  return (
    Number.isFinite(n) &&
    n > 0 &&
    Math.fround(n) > 0 &&
    Number.isFinite(Math.fround(n))
  );
}
function checkLight(l: Light) {
  fields(
    l,
    "date time zone latitude longitude bearing solar wx wy width apertureHeight dx dy dz count limit beams spots radius exposure",
    "Iluminação",
  );
  requireValid(
    [l.solar, l.beams, l.spots].every((v) => typeof v === "boolean"),
    "Opções de iluminação inválidas.",
  );
  requireValid(
    integer(l.count, 2000) && integer(l.limit, 16),
    "Indique 0–2000 raios e um limite de 0–16 interações.",
  );
  requireValid(
    positive(l.exposure) && positive(l.radius),
    "Exposição e raio das manchas devem ser positivos.",
  );
  requireValid(
    [l.dx, l.dy, l.dz].every(Number.isFinite) && !!(l.dx || l.dy || l.dz),
    "Direção manual inválida ou nula.",
  );
  requireValid(
    positive(l.width) &&
      positive(l.apertureHeight) &&
      [l.wx, l.wy].every(Number.isFinite) &&
      Math.abs(l.wx) + l.width / 2 < 3 - 4e-5 &&
      Math.abs(l.wy) + l.apertureHeight / 2 < 2 - 4e-5,
    "Janela inválida ou demasiado próxima do limite da sala.",
  );
  requireValid(
    [l.date, l.time, l.zone, l.latitude, l.longitude, l.bearing].every(named),
    "Dados solares incompletos.",
  );
  try {
    solar(l, l.count);
  } catch {
    throw Error(
      "Dados solares inválidos. Verifique localização, orientação, fuso, data e hora local (inexistente ou ambígua).",
    );
  }
}
function checkProject(p: Project, legacy = false): string[] {
  fields(
    p,
    "version units name revision width height pieces light grid" +
      (p?.mount !== undefined ? " mount" : "") +
      (p?.design !== undefined ? " design" : "") +
      (p?.frame !== undefined ? " frame" : "") +
      (p?.led !== undefined ? " led" : "") +
      (p?.extraLEDs !== undefined ? " extraLEDs" : ""),
    "Projeto",
  );
  requireValid(
    p.version === "atum.project.v1" && p.units === "m",
    "Versão ou unidade do projeto incompatível.",
  );
  requireValid(
    named(p.name) &&
      integer(p.revision, Number.MAX_SAFE_INTEGER) &&
      typeof p.grid === "boolean",
    "Nome, revisão ou grelha inválidos.",
  );
  requireValid(
    positive(p.width) && positive(p.height) && p.width <= 6 && p.height <= 4,
    "Dimensões do quadro inválidas para a sala.",
  );
  if (p.frame !== undefined) {
    fields(p.frame, "rim depth", "Moldura");
    const { rim, depth } = p.frame;
    requireValid(
      positive(rim) &&
        positive(depth) &&
        rim >= 0.001 &&
        depth >= 0.001 &&
        depth <= 1 &&
        p.width + 2 * rim < 5.99999 &&
        p.height + 2 * rim < 3.99999,
      "Verifica o perfil: mínimo 1 mm, profundidade até 1 m e exterior inferior a 6 × 4 m.",
    );
  }
  if (p.mount !== undefined) {
    fields(p.mount, "x height", "Parede");
    const { x, height } = p.mount,
      active = clampMount(p, x, height);
    requireValid(
      Number.isFinite(x) &&
        Number.isFinite(height) &&
        Math.abs(active.x - x) < 1e-7 &&
        Math.abs(active.height - height) < 1e-7,
      "A moldura deve caber na parede.",
    );
  }
  if (p.design !== undefined)
    requireValid(validDesign(p.design), "Objetivo ótico inválido.");
  checkLight(p.light);
  requireValid(Array.isArray(p.pieces), "Lista de peças inválida.");
  const ids = new Set<number>(),
    shapes: Shape[] = [],
    warnings: string[] = [];
  requireValid(
    p.extraLEDs === undefined ||
      (!!p.led && Array.isArray(p.extraLEDs) && p.extraLEDs.length < 8),
    "Conjunto de LEDs inválido.",
  );
  const lamps = modules(p);
  requireValid(
    p.led !== null &&
      (!p.led?.enabled || p.light.count === 0 || p.light.count >= lamps.length),
    "Usa pelo menos um raio por LED.",
  );
  const boxes: number[][][] = [];
  for (const led of lamps) {
    fields(
      led,
      "enabled axis y z diameter focal gap emitter" +
        (led?.sweet !== undefined ? " sweet" : "") +
        (led?.inset !== undefined ? " inset" : "") +
        (led?.horizontal !== undefined ? " horizontal" : "") +
        (led?.pan !== undefined ? " pan" : "") +
        (led?.tilt !== undefined ? " tilt" : "") +
        (led?.targetId !== undefined ? " targetId" : "") +
        (led?.via !== undefined ? " via" : ""),
      "LED",
    );
    const { enabled, axis, y, z, diameter, focal, gap, emitter } = led;
    requireValid(
      typeof enabled === "boolean" &&
        enabled === p.led?.enabled &&
        (led.sweet === undefined ||
          (validAim(led.sweet) && !!led.via?.length)) &&
        (led.horizontal === undefined || typeof led.horizontal === "boolean") &&
        (led.via === undefined ||
          (led.targetId !== undefined &&
            Array.isArray(led.via) &&
            led.via.length <= 16 &&
            led.via.every((id) => integer(id, 2 ** 24)) &&
            new Set([led.targetId, ...led.via]).size === led.via.length + 1)) &&
        (led.targetId === undefined || integer(led.targetId, 2 ** 24)) &&
        (led.pan === undefined ||
          (Number.isFinite(led.pan) && Math.abs(led.pan) <= 180)) &&
        (led.tilt === undefined ||
          (Number.isFinite(led.tilt) && Math.abs(led.tilt) <= 90)) &&
        Number.isFinite(led.inset ?? 0.002) &&
        (led.inset === undefined ||
          (led.inset !== null && led.inset >= (led.horizontal ? 0 : 0.002))) &&
        !(enabled && p.light.solar) &&
        (axis === 1 || axis === -1) &&
        [y, z, diameter, focal, gap, emitter].every(Number.isFinite),
      "Configuração do LED inválida.",
    );
    requireValid(
      diameter >= 0.001 &&
        diameter <= Math.min(focal, gap) &&
        focal <= 1 &&
        gap <= 1 &&
        emitter >= 0 &&
        emitter <= diameter,
      "Lente convexa: a focal e a distância devem ser positivas e pelo menos iguais ao diâmetro (mín. 1 mm). Emissor entre 0 e o diâmetro da lente.",
    );
    if (enabled) {
      const bounds = box(p.width, led);
      const depth =
        legacy && led.pan === undefined && led.tilt === undefined
          ? 4
          : (p.frame?.depth ?? 4);
      requireValid(
        bounds[0][0] >= -p.width / 2 - tolerance &&
          bounds[0][1] <= p.width / 2 + tolerance &&
          bounds[1][0] >= -p.height / 2 - tolerance &&
          bounds[1][1] <= p.height / 2 + tolerance &&
          bounds[2][0] >= -tolerance &&
          bounds[2][1] <= depth + tolerance,
        "Sem espaço para esta orientação. Ajusta o ângulo ou a profundidade.",
      );
      for (const other of boxes)
        requireValid(
          bounds.some(
            ([lo, hi], k) =>
              hi < other[k][0] - clearance || lo > other[k][1] + clearance,
          ),
          "Mantém os módulos LED separados.",
        );
      boxes.push(bounds);
    }
  }
  let prismCount = 0;
  for (const part of p.pieces) {
    fields(
      part,
      "id name type position q width height material rho" +
        (part?.profile !== undefined ? " profile" : ""),
      `Peça na posição ${shapes.length + 1}`,
    );
    requireValid(
      integer(part.id, 2 ** 24),
      `Peça na posição ${shapes.length + 1}: ID inválido.`,
    );
    const label = `Peça #${part.id}: `;
    requireValid(!ids.has(part.id), label + "ID duplicado.");
    ids.add(part.id);
    requireValid(named(part.name), label + "nome inválido.");
    requireValid(tuple(part.position, 3), label + "posição inválida.");
    requireValid(
      tuple(part.q, 4) && Math.abs(Math.hypot(...part.q) - 1) <= 1e-5,
      label + "quaternion não normalizado.",
    );
    requireValid(
      positive(part.width) && positive(part.height),
      label + "dimensões inválidas.",
    );
    requireValid(
      Number.isFinite(part.rho) && part.rho >= 0 && part.rho <= 1,
      label + "refletividade inválida.",
    );
    if (part.type === "prism") {
      requireValid(++prismCount <= 16, label + "máximo de 16 prismas.");
      requireValid(
        part.material === "H-K9L" || part.material === "F2",
        label + "material incompatível com prisma.",
      );
      requireValid(
        Math.fround(Math.min(part.width, part.height)) > 2 * clearance,
        label + "lado e extrusão devem exceder 0,02 mm.",
      );
    } else {
      requireValid(part.type === "mirror", label + "tipo inválido.");
      requireValid(
        ["silver", "acrylic", "custom"].includes(part.material),
        label + "material incompatível com espelho.",
      );
    }
    requireValid(
      part.profile === undefined ||
        (part.type === "prism" && integer(part.profile, profiles.length - 1)),
      label + "secção inválida.",
    );
    const s = shape(part),
      margin = part.type === "prism" ? clearance : 0;
    for (const v of s.points) {
      requireValid(
        Math.abs(v.x) <= p.width / 2 + tolerance &&
          Math.abs(v.y) <= p.height / 2 + tolerance,
        label + "fora do quadro.",
      );
      requireValid(
        v.z >= -tolerance,
        label + "atravessa a frente do quadro (Z < 0).",
      );
      requireValid(
        Math.abs(v.x) < 3 - margin &&
          Math.abs(v.y) < 2 - margin &&
          v.z < 4 - margin,
        label + "fora da margem da sala.",
      );
    }
    if (p.frame) {
      const beyond = Math.max(...s.points.map((v) => v.z)) - p.frame.depth;
      requireValid(
        legacy || beyond <= tolerance,
        label + "fora da profundidade útil.",
      );
      if (margin)
        requireValid(
          s.points.every(
            (v) =>
              Math.abs(v.x) < p.width / 2 - margin &&
              Math.abs(v.y) < p.height / 2 - margin,
          ),
          label + "deixa folga entre o vidro e o aro.",
        );
    }
    for (const bounds of boxes) {
      const outside = bounds.some(
        ([lo, hi], k) =>
          s.points.every((v) => v.getComponent(k) > hi + clearance) ||
          s.points.every((v) => v.getComponent(k) < lo - clearance),
      );
      requireValid(outside, label + "deixa livre o espaço do LED e da lente.");
    }
    for (const previous of shapes) compare(previous, s, warnings);
    shapes.push(s);
  }
  return warnings;
}
export function validate(p: Project) {
  return checkProject(p);
}
export function parse(text: string): Project {
  let project: Project;
  try {
    project = JSON.parse(text);
  } catch {
    throw Error("Ficheiro JSON inválido.");
  }
  try {
    validate(project);
    const tracked = follow(
      project.led
        ? {
            ...project,
            ...pack(modules(project).map((l) => fitLED(project, l))),
          }
        : project,
    );
    validate(tracked);
    return tracked;
  } catch (error) {
    // v7 accepted protruding parts. Only migrate previously valid geometry.
    if (!project?.frame) throw error;
    checkProject(project, true);
    const adjusted = follow(resizeProject(project, {}));
    validate(adjusted);
    return adjusted;
  }
}

// Exact extrema of the rotated convex solid, relative to its mounting centre.
// Scale uniformly only when the full span cannot fit. Translation never shrinks a part.
export function fitPiece(project: Project, part: Piece): Piece {
  const dims = [project.width, project.height, project.frame?.depth ?? 3.999];
  const low = [-dims[0] / 2, -dims[1] / 2, 0];
  const points = vertices({ ...part, position: [0, 0, 0] });
  const extents = dims.map((_, i) => {
    const a = points.map((v) => v.getComponent(i));
    return [Math.min(...a), Math.max(...a)];
  });
  const pad = 0.00005;
  const scale = Math.min(
    1,
    ...extents.map(([a, b], i) => (dims[i] - 2 * pad) / Math.max(b - a, 1e-12)),
  );
  const position = part.position.map((x, i) =>
    Math.max(
      low[i] + pad - scale * extents[i][0],
      Math.min(x, low[i] + dims[i] - pad - scale * extents[i][1]),
    ),
  ) as Vec;
  return {
    ...part,
    position,
    width: part.width * scale,
    height: part.height * scale,
  };
}
export function resizeProject(p: Project, changes: Partial<Project>): Project {
  const next = { ...p, ...changes };
  if (p.mount) next.mount = clampMount(next, p.mount.x, p.mount.height);
  const sx = next.width / p.width,
    sy = next.height / p.height,
    sz = next.frame && p.frame ? next.frame.depth / p.frame.depth : 1;
  next.pieces = p.pieces.map((part) => {
    const [x, y, z] = part.position;
    return fitPiece(next, { ...part, position: [x * sx, y * sy, z * sz] });
  });
  if (p.led)
    Object.assign(
      next,
      pack(
        modules(p).map((l) =>
          fitLED(next, {
            ...l,
            y: l.y * sy,
            z: l.z * sz,
            inset: l.inset === undefined ? undefined : l.inset * sx,
          }),
        ),
      ),
    );
  return next;
}
