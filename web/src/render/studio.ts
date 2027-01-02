import { measure, spacing, type Measurement } from "../editor/spectrum";
import { opticalLayer } from "./opticalLayer";
import type { Spectrum } from "../editor/daylight";
import { rig, type RigState } from "../editor/rig";
import { fromLab, recordsFor } from "../editor/scene";
import type { Piece } from "../editor/types";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { load } from "../engine/load";
import { SegmentView, stride } from "../engine/view";
import { lisbon, solar } from "../engine/solar";
import { projections } from "./projections";
const bounds = new Float32Array([-3, -2, -0.1, 3, 2, 4]);
const mirror = {
  ...lisbon,
  solar: false,
  windowOnly: false,
  wx: 0,
  wy: 1,
  width: 0.8,
  apertureHeight: 0.6,
  pitch: 0,
  beams: true,
  spots: true,
  radius: 0.08,
  grade: 0,
  px: 0,
  py: 0,
  pz: 0,
  yaw: 0,
  side: 1,
  height: 1,
  exposure: 1,
  relay: 0,
  pair: 0,
  rho: 0.9,
  count: 1,
  limit: 16,
  dx: 0,
  dy: 0,
  dz: -1,
  x: 0,
  y: 0,
  z: 0.5,
  rx: 0,
  ry: 45,
  rz: 0,
};
function glassScene(yaw: number, x: number, z: number) {
  const angle = T.MathUtils.degToRad(yaw);
  return {
    ...mirror,
    grade: 1,
    dx: -1,
    dz: 0,
    px: x + Math.sin(angle) / Math.sqrt(12),
    pz: z + Math.cos(angle) / Math.sqrt(12),
    yaw,
    exposure: 7,
  };
}
export const initial = glassScene(-38, -0.6, 2);
export const presets = {
  "White-light dispersion": initial,
  "Internal reflection": glassScene(-65, -0.6, 2),
  "Mirror → prism": {
    ...glassScene(142, 1, 1.7),
    relay: 1,
    dx: 0,
    dz: -1,
    z: 1.7,
  },
  "Single mirror": mirror,
  "Clear miss": { ...mirror, x: 1, z: 0, ry: 0 },
  "Opposing mirrors": { ...mirror, pair: 1, z: 0, ry: 0, rho: 0.8 },
};
const windowScene = {
  ...mirror,
  solar: true,
  windowOnly: true,
  count: 200,
  ry: 0,
  z: 2,
  y: -0.058,
  exposure: 0.65,
};
// Fixed 52° setup: -90° about Y then -h about X, never recomputed on time edits.
export const solarPresets = {
  "Window only": windowScene,
  "Sun → mirror": { ...windowScene, windowOnly: false },
  "Sun → prism": {
    ...windowScene,
    windowOnly: false,
    grade: 1,
    yaw: -128,
    pitch: -27.8646813566,
    wx: 1.15,
    px: 0.92252088964,
    py: -0.01783642931,
    pz: 2.07477268151,
    width: 0.018,
    apertureHeight: 0.12,
    radius: 0.025,
    exposure: 9,
  },
};
export type Result = {
  spectrum?: Measurement;
  kernel?: number;
  sun: ReturnType<typeof solar> | null;
  energy: number[];
  hits: number;
  diagnostics: number[];
  grade: number;
  sources: number;
  count: number;
  reflections: number;
  intensities: number[];
  walls: number;
  backs: number;
  limits: number;
  cutoffs: number;
};
type Settings = typeof initial & {
  pieces?: Piece[];
  led?: Float32Array;
  directions?: Float32Array;
  sleeve?: Float32Array;
  space?: Float32Array;
  fine?: boolean;
};
function geometry(data: T.InstancedInterleavedBuffer) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3),
  );
  for (const [name, size, offset] of [
    ["aStart", 3, 0],
    ["aEnd", 3, 3],
    ["tint", 4, 6],
  ] as const)
    g.setAttribute(name, new T.InterleavedBufferAttribute(data, size, offset));
  return g;
}
export function studio(
  canvas: HTMLCanvasElement,
  module: Awaited<ReturnType<typeof load>>,
  error: (s: string) => void,
  report: (value: Result | null) => void,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(39, 1, 0.02, 100);
  scene.background = new T.Color(0x0c1720);
  const controls = new OrbitControls(camera, canvas);
  camera.position.set(5, 4, 9);
  controls.target.set(0, 0, 1.9);
  controls.minDistance = 1;
  controls.maxDistance = 18;
  controls.update();
  controls.saveState();
  const room = new T.Box3Helper(
    new T.Box3(
      new T.Vector3().fromArray(bounds),
      new T.Vector3().fromArray(bounds, 3),
    ),
    0x436078,
  );
  const grid = new T.GridHelper(6, 12, 0x435463, 0x293b48);
  grid.position.set(0, bounds[1], (bounds[2] + bounds[5]) / 2);
  grid.scale.z = (bounds[5] - bounds[2]) / 6;
  const plane = new T.PlaneGeometry(1, 1),
    glass = new T.MeshBasicMaterial({
      color: 0x6ad5ff,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      side: T.DoubleSide,
    });
  const frame = new T.Mesh(plane, glass);
  const rim = new T.LineSegments(
    new T.EdgesGeometry(plane),
    new T.LineBasicMaterial({ color: 0x90dbff }),
  );
  frame.add(rim);
  const second = frame.clone();
  const emitter = new T.Mesh(
    new T.SphereGeometry(0.042),
    new T.MeshBasicMaterial({ color: 0xffd190 }),
  );
  emitter.position.set(0, 0, 2);
  const r = 1 / Math.sqrt(12);
  const corners = [-0.5, 0.5].flatMap((y) => [
    new T.Vector3(-0.5, y, -r),
    new T.Vector3(0.5, y, -r),
    new T.Vector3(0, y, 2 * r),
  ]);
  const prism = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(
      [0, 1, 1, 2, 2, 0, 3, 4, 4, 5, 5, 3, 0, 3, 1, 4, 2, 5].map(
        (i) => corners[i],
      ),
    ),
    new T.LineBasicMaterial({
      color: 0x99cdde,
      transparent: true,
      opacity: 0.64,
    }),
  );
  const projection = projections(bounds),
    aperture = new T.LineSegments(
      rim.geometry,
      new T.LineBasicMaterial({ color: 0xffcd82 }),
    ),
    arrow = new T.ArrowHelper(
      new T.Vector3(0, 0, -1),
      new T.Vector3(),
      0.5,
      0xffcd82,
    );
  aperture.visible = arrow.visible = false;
  scene.add(
    room,
    grid,
    frame,
    second,
    emitter,
    prism,
    projection.shell,
    projection.spots,
    aperture,
    arrow,
  );
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { exposure: { value: 1 } },
    vertexShader: `uniform float exposure; attribute vec3 aStart, aEnd; attribute vec4 tint; varying vec3 light;
void main(){ light=tint.rgb*tint.a*exposure; gl_Position=projectionMatrix*modelViewMatrix*vec4(mix(aStart,aEnd,position.x),1.); }`,
    fragmentShader: `varying vec3 light; void main(){gl_FragColor=vec4(light,1.);
#include <colorspace_fragment>
}`,
  });
  const beams = new T.LineSegments(new T.InstancedBufferGeometry(), material);
  // Base vertices are selectors, not a world-space bounding volume.
  beams.frustumCulled = false;
  beams.visible = false;
  scene.add(beams);
  const engine = new module.Engine(),
    cache = new SegmentView();
  let data: T.InstancedInterleavedBuffer | undefined;
  engine.set_room(bounds);
  engine.set_source(...emitter.position.toArray());
  const layer = opticalLayer(renderer, scene, [beams, projection.spots]);
  const stats = {
    spectrum: undefined as Measurement | undefined,
    kernel: 0,
    sun: null as Result["sun"],
    energy: [] as number[],
    hits: 0,
    hitViews: 0,
    hitDraws: 0,
    renderMs: 0,
    diagnostics: [] as number[],
    grade: 0,
    memoryBytes: 0,
    sources: 0,
    reflections: 0,
    walls: 0,
    backs: 0,
    limits: 0,
    cutoffs: 0,
    traceMs: 0,
    totalTraceMs: 0,
    intensities: [] as number[],
    endpoint: [] as number[],
    calculations: 0,
    draws: 0,
    views: 0,
    count: 0,
    frames: 0,
  };
  let before = 0;
  beams.onBeforeRender = () => {
    before = renderer.info.render.calls;
  };
  beams.onAfterRender = () => {
    stats.draws = renderer.info.render.calls - before;
  };
  projection.spots.onBeforeRender = () => {
    before = renderer.info.render.calls;
  };
  projection.spots.onAfterRender = () => {
    stats.hitDraws = renderer.info.render.calls - before;
  };
  let pending: Settings | undefined,
    raf = 0;
  let last: Settings | undefined,
    resetCamera = true,
    rejected: Settings | undefined;
  const empty = new Float32Array();
  let editor: ReturnType<typeof rig> | undefined;
  function records(p: Settings) {
    return {
      ...recordsFor(p.pieces ?? fromLab(p).pieces),
      sleeve: p.sleeve ?? empty,
      space: p.space ?? bounds,
    };
  }
  let active: ReturnType<typeof records> = {
    input: empty,
    shape: empty,
    sleeve: empty,
    space: bounds,
  };
  function apply(next: typeof active) {
    const differs = (a: Float32Array, b: Float32Array) =>
      a.length !== b.length || a.some((v, i) => v !== b[i]);
    if (differs(active.space, next.space)) {
      engine.set_frame(empty);
      active.sleeve = empty;
      engine.set_prisms(empty);
      active.shape = empty;
      engine.set_mirrors(empty);
      active.input = empty;
      engine.set_room(next.space);
      active.space = next.space;
      projection.room(next.space);
    }
    if (differs(active.sleeve, next.sleeve)) {
      engine.set_frame(next.sleeve);
      active.sleeve = next.sleeve;
    }
    if (differs(active.input, next.input)) {
      if (active.shape.length) {
        engine.set_prisms(empty);
        active.shape = empty;
      }
      engine.set_mirrors(next.input);
      active.input = next.input;
    }
    if (differs(active.shape, next.shape)) {
      engine.set_prisms(next.shape);
      active.shape = next.shape;
    }
  }
  function update(p: Settings) {
    const next = records(p),
      { input, shape } = next;
    const sun = p.solar ? solar(p, p.count) : null;
    engine.set_solar_mode(p.solar || !!p.led);
    if (!sun) engine.set_direction(p.dx, p.dy, p.dz);
    apply(next);
    const start = performance.now();
    if (p.fine && p.led && p.directions)
      engine.trace_fine(p.led, p.directions, Math.min(p.count, 400), p.limit);
    else if (p.led && p.directions)
      engine.trace_aimed(p.led, p.directions, p.count, p.limit);
    else if (p.led) engine.trace_led(p.led, p.count, p.limit);
    else if (sun)
      engine.trace_solar(
        new Float32Array([p.wx, p.wy, p.width, p.apertureHeight]),
        ...sun.direction,
        sun.state === "Daylight" ? p.count : 0,
        p.limit,
      );
    else engine.trace(p.count, p.limit);
    const elapsed = performance.now() - start;
    stats.diagnostics = Array.from(engine.diagnostics());
    stats.energy = Array.from(engine.energy());
    const arrivals = new Float32Array(
      module.memory.buffer,
      engine.hit_ptr_bytes(),
      engine.hit_active_floats(),
    );
    stats.spectrum = p.grade
      ? measure(arrivals, stats.energy[0] / Math.max(1, engine.sources()))
      : undefined;
    stats.kernel = p.led ? spacing(arrivals, engine.sources()) : 0;
    stats.sun = sun;
    stats.grade = p.grade;
    emitter.visible = !sun;
    aperture.visible = !!sun;
    arrow.visible = sun?.state === "Daylight" && p.beams;
    if (sun) {
      aperture.position.set(p.wx, p.wy, 4);
      aperture.scale.set(p.width, p.apertureHeight, 1);
      arrow.position.copy(aperture.position);
      arrow.setDirection(new T.Vector3(...sun.direction));
    }
    if (
      !p.pieces &&
      (resetCamera || !!last?.grade !== !!p.grade || p.relay !== last?.relay)
    ) {
      controls.reset();
      if (sun) {
        controls.target.set(-0.5, 0, 1.9);
        camera.position.set(2.7, 1.6, 1.9 + Math.max(7, 8 / camera.aspect));
        controls.update();
      } else if (p.grade) {
        const x = p.relay ? 1.25 : -1.25,
          z = p.relay ? 1.65 : 2.72;
        controls.target.set(x, 0, z);
        camera.position.set(x, Math.max(5, 4.7 / camera.aspect), z + 0.00001);
        controls.update();
      }
      resetCamera = false;
    }
    last = p;

    prism.visible = !p.pieces && !!p.grade;
    if (p.grade) {
      prism.position.fromArray(shape, 1);
      prism.quaternion.fromArray(shape, 4).normalize();
      prism.scale.set(shape[8], shape[9], shape[8]);
    }
    stats.traceMs = elapsed;
    stats.totalTraceMs += stats.traceMs;
    for (const key of [
      "sources",
      "reflections",
      "walls",
      "backs",
      "limits",
      "cutoffs",
    ] as const)
      stats[key] = engine[key]();
    const { view, count } = bind();
    for (const [i, mesh] of [frame, second].entries()) {
      mesh.visible = !p.pieces && input.length > i * 11;
      if (mesh.visible) {
        mesh.position.fromArray(input, i * 11 + 1);
        mesh.quaternion.fromArray(input, i * 11 + 4).normalize();
        mesh.scale.set(input[i * 11 + 8], input[i * 11 + 9], 1);
      }
    }
    stats.intensities =
      !p.grade && p.count === 1 && count > 0
        ? Array.from({ length: count }, (_, i) => view[i * stride + 9])
        : [];
    stats.endpoint =
      !p.grade && p.count === 1 && count > 0
        ? Array.from(
            view.subarray((count - 1) * stride + 3, (count - 1) * stride + 6),
          )
        : [];

    stats.calculations++;
    stats.views = cache.revisions;
    stats.count = count;
    report({ ...stats });
    error("");
  }
  function bind() {
    const { view, count } = cache.read(
      module.memory,
      engine.ptr_bytes(),
      engine.active_floats(),
      engine.capacity(),
    );
    const hitPtr = engine.hit_ptr_bytes();
    if (
      hitPtr < view.byteOffset + view.byteLength &&
      hitPtr + engine.hit_capacity() * stride * 4 > view.byteOffset
    )
      throw Error("Overlapping optics buffers");
    Object.assign(stats, projection.bind(module.memory, engine));
    stats.memoryBytes = module.memory.buffer.byteLength;
    if (!data || data.array !== view) {
      beams.geometry.dispose();
      data = new T.InstancedInterleavedBuffer(view, stride).setUsage(
        T.DynamicDrawUsage,
      );
      beams.geometry = geometry(data);
    }
    if (count) {
      data.clearUpdateRanges();
      data.addUpdateRange(0, count * stride);
      data.needsUpdate = true;
    }
    beams.geometry.instanceCount = count;
    beams.visible = count > 0;
    return { view, count };
  }
  function draw() {
    raf = 0;
    if (pending) {
      try {
        update(pending);
        rejected = undefined;
      } catch (e) {
        rejected = pending;
        // Setters are atomic individually; restore all prior inputs on a failed composite edit.
        if (last) {
          engine.set_solar_mode(last.solar || !!last.led);
          apply(records(last));
          engine.set_direction(last.dx, last.dy, last.dz);
          bind();
          stats.views = cache.revisions;
        }
        error(String(e));
      }
      pending = undefined;
    }
    if (data && data.array.buffer !== module.memory.buffer) {
      bind();
      stats.views = cache.revisions;
    }
    const clean = editor?.clean() ?? false;
    if (editor) {
      projection.shell.material.color.set(0xeeeae1);
      scene.background = new T.Color(0xe5e8e4);
    }
    grid.visible = !editor;
    room.visible = !editor;
    if (last) {
      emitter.visible = !editor && !last.solar;
      aperture.visible = !editor && last.solar;
      beams.visible = !clean && last.beams && stats.count > 0;
      projection.spots.visible = (clean || last.spots) && stats.hits > 0;
      arrow.visible = !editor && last.beams && stats.sun?.state === "Daylight";
      material.uniforms.exposure.value = last.exposure * (last.led ? 45 : 1);
      const u = projection.spots.material.uniforms;
      u.radius.value = last.led
        ? Math.min(last.radius, stats.kernel)
        : last.radius;
      u.exposure.value = last.exposure * (last.led ? 0.22 : 1);
    }
    stats.draws = stats.hitDraws = 0;
    const start = performance.now();
    layer.draw(
      editor?.camera() ?? camera,
      !!(editor && last?.led && (beams.visible || projection.spots.visible)),
    );
    stats.renderMs = performance.now() - start;
    stats.frames++;
    canvas.dataset.stats = JSON.stringify(stats);
  }
  function schedule() {
    if (!raf) raf = requestAnimationFrame(draw);
  }
  controls.addEventListener("change", schedule);
  const observer = new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w && h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      editor?.resize();
      schedule();
    }
  });
  observer.observe(canvas);
  return {
    placement(x: number, y: number, z: number) {
      return editor?.placement(x, y, z);
    },
    inspectSpot(spot: Spectrum) {
      editor?.inspectSpot(spot);
    },
    roomView() {
      editor?.roomView();
    },
    fit() {
      editor?.fit();
    },
    configure(state: RigState) {
      editor ??= rig(scene, camera, controls, canvas, schedule);
      editor.update(state);
      schedule();
    },
    display(light: Pick<Settings, "beams" | "spots" | "radius" | "exposure">) {
      if (last) {
        const { beams, spots, radius, exposure } = light;
        last = { ...last, beams, spots, radius, exposure };
        schedule();
      }
    },
    change(p: Settings) {
      if (
        !p.pieces &&
        last &&
        !resetCamera &&
        !pending &&
        (Object.keys(p) as (keyof Settings)[]).every(
          (k) =>
            ["exposure", "beams", "spots", "radius"].includes(k) ||
            p[k] === (rejected ?? last!)[k],
        )
      ) {
        const { exposure, beams, spots, radius } = p;
        last = { ...last, exposure, beams, spots, radius };
      } else pending = p;
      schedule();
    },
    focus() {
      const mirror = last && !last.grade && !last.windowOnly;
      const x = last?.grade ? -1.3 : 0;
      controls.target.set(x, mirror ? -1.12 : -1.16, mirror ? 4 : -0.1);
      camera.position.set(
        x,
        controls.target.y,
        controls.target.z +
          (mirror ? -1 : 1) * Math.max(1.3, 2.5 / camera.aspect),
      );
      controls.update();
      schedule();
    },
    reset() {
      resetCamera = true;
    },
    dispose() {
      editor?.dispose();
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(raf);
      grid.dispose();
      prism.geometry.dispose();
      prism.material.dispose();
      room.dispose();
      rim.geometry.dispose();
      rim.material.dispose();
      emitter.geometry.dispose();
      emitter.material.dispose();
      frame.geometry.dispose();
      frame.material.dispose();
      beams.geometry.dispose();
      material.dispose();
      layer.dispose();
      projection.dispose();
      aperture.material.dispose();
      arrow.dispose();
      renderer.dispose();
      scene.clear();
      beams.geometry = new T.InstancedBufferGeometry();
      data = undefined;
      cache.invalidate();
      engine.free();
    },
  };
}
