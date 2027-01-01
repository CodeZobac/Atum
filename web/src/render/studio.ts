import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { load } from "../engine/load";
import { SegmentView, stride } from "../engine/view";
const bounds = new Float32Array([-3, -2, -0.1, 3, 2, 4]);
export const initial = {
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
export const presets = {
  "Single mirror": initial,
  "Clear miss": { ...initial, x: 1, z: 0, ry: 0 },
  "Opposing mirrors": { ...initial, pair: 1, z: 0, ry: 0, rho: 0.8 },
};
export type Result = {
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
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(39, 1, 0.02, 100);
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
  scene.add(room, grid, frame, second, emitter);
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `attribute vec3 aStart, aEnd; attribute vec4 tint; varying vec3 light;
void main(){ light=tint.rgb*tint.a; gl_Position=projectionMatrix*modelViewMatrix*vec4(mix(aStart,aEnd,position.x),1.); }`,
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
  let lastMirrors = new Float32Array(0);
  function update(p: Settings) {
    const rad = T.MathUtils.degToRad;
    const q = new T.Quaternion().setFromEuler(
      new T.Euler(rad(p.rx), rad(p.ry), rad(p.rz)),
    );
    engine.set_direction(p.dx, p.dy, p.dz);
    const records = [1, p.x, p.y, p.z, ...q.toArray(), 1, 1, p.rho];
    if (p.pair) records.push(2, 0, 0, 3, 0, 1, 0, 0, 1, 1, p.rho);
    const input = new Float32Array(records);
    if (
      input.length !== lastMirrors.length ||
      input.some((v, i) => v !== lastMirrors[i])
    ) {
      engine.set_mirrors(input);
      lastMirrors = input;
    }
    const start = performance.now();
    engine.trace(p.count, p.limit);
    stats.traceMs = performance.now() - start;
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
    for (const [i, mesh] of [frame, second].entries()) {
      mesh.visible = i === 0 || !!p.pair;
      if (mesh.visible) {
        mesh.position.fromArray(input, i * 11 + 1);
        mesh.quaternion.fromArray(input, i * 11 + 4).normalize();
        mesh.scale.set(input[i * 11 + 8], input[i * 11 + 9], 1);
      }
    }
    stats.intensities =
      p.count === 1
        ? Array.from({ length: count }, (_, i) => view[i * stride + 9])
        : [];
    stats.endpoint =
      p.count === 1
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
  function draw() {
    raf = 0;
    if (pending) {
      try {
        update(pending);
      } catch (e) {
        beams.visible = false;
        beams.geometry.instanceCount = 0;
        frame.visible = second.visible = false;
        stats.sources =
          stats.count =
          stats.reflections =
          stats.walls =
          stats.backs =
          stats.cutoffs =
          stats.limits =
          stats.traceMs =
            0;
        stats.intensities = [];
        stats.endpoint = [];
        report(null);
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
      pending = p;
      schedule();
    },
    reset() {
      controls.reset();
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(raf);
      grid.dispose();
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
