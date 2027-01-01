import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { load } from "../engine/load";
import { SegmentView, stride } from "../engine/view";
const bounds = new Float32Array([-3, -2, -0.1, 3, 2, 4]);
const mirror = {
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
export type Result = {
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
type Settings = typeof initial;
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
  scene.add(room, grid, frame, second, emitter, prism);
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
  const stats = {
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
  let pending: Settings | undefined,
    raf = 0;
  let last: Settings | undefined,
    resetCamera = true,
    rejected = false;
  const empty = new Float32Array();
  function records(p: Settings) {
    const rad = T.MathUtils.degToRad;
    const q = new T.Quaternion().setFromEuler(
      new T.Euler(rad(p.rx), rad(p.ry), rad(p.rz)),
    );
    const records =
      p.grade && !p.relay
        ? []
        : [1, p.x, p.y, p.z, ...q.toArray(), 1, 1, p.rho];
    if (p.pair) records.push(2, 0, 0, 3, 0, 1, 0, 0, 1, 1, p.rho);
    const half = rad(p.yaw) / 2;
    return {
      input: new Float32Array(records),
      shape: p.grade
        ? new Float32Array([
            3,
            p.px,
            p.py,
            p.pz,
            0,
            Math.sin(half),
            0,
            Math.cos(half),
            p.side,
            p.height,
            p.grade,
          ])
        : empty,
    };
  }
  let active = { input: empty, shape: empty };
  function apply(next: typeof active) {
    const differs = (a: Float32Array, b: Float32Array) =>
      a.length !== b.length || a.some((v, i) => v !== b[i]);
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
    engine.set_direction(p.dx, p.dy, p.dz);
    apply(next);
    const start = performance.now();
    engine.trace(p.count, p.limit);
    const elapsed = performance.now() - start;
    stats.diagnostics = Array.from(engine.diagnostics());
    stats.grade = p.grade;
    stats.memoryBytes = module.memory.buffer.byteLength;
    if (resetCamera || !!last?.grade !== !!p.grade || p.relay !== last?.relay) {
      controls.reset();
      if (p.grade) {
        const x = p.relay ? 1.25 : -1.25,
          z = p.relay ? 1.65 : 2.72;
        controls.target.set(x, 0, z);
        camera.position.set(x, Math.max(5, 4.7 / camera.aspect), z + 0.00001);
        controls.update();
      }
      resetCamera = false;
    }
    last = p;
    material.uniforms.exposure.value = p.exposure;
    prism.visible = !!p.grade;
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
      mesh.visible = input.length > i * 11;
      if (mesh.visible) {
        mesh.position.fromArray(input, i * 11 + 1);
        mesh.quaternion.fromArray(input, i * 11 + 4).normalize();
        mesh.scale.set(input[i * 11 + 8], input[i * 11 + 9], 1);
      }
    }
    stats.intensities =
      !p.grade && p.count === 1
        ? Array.from({ length: count }, (_, i) => view[i * stride + 9])
        : [];
    stats.endpoint =
      !p.grade && p.count === 1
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
        rejected = false;
      } catch (e) {
        rejected = true;
        // Setters are atomic individually; restore all prior inputs on a failed composite edit.
        if (last) {
          apply(records(last));
          engine.set_direction(last.dx, last.dy, last.dz);
          bind();
          stats.views = cache.revisions;
        }
        error(String(e));
      }
      pending = undefined;
    }
    stats.draws = 0;
    renderer.render(scene, camera);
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
      schedule();
    }
  });
  observer.observe(canvas);
  return {
    change(p: Settings) {
      if (
        last &&
        !resetCamera &&
        !pending &&
        !rejected &&
        (Object.keys(p) as (keyof Settings)[]).every(
          (k) => k === "exposure" || p[k] === last![k],
        )
      ) {
        material.uniforms.exposure.value = p.exposure;
        last = p;
      } else pending = p;
      schedule();
    },
    reset() {
      resetCamera = true;
    },
    dispose() {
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
      renderer.dispose();
      scene.clear();
      beams.geometry = new T.InstancedBufferGeometry();
      data = undefined;
      cache.invalidate();
      engine.free();
    },
  };
}
