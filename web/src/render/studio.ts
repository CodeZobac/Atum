import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { load } from "../engine/load";
import { SegmentView, stride } from "../engine/view";
export const initial = {
  type: 2,
  count: 400,
  dx: 0.4,
  dy: -0.2,
  dz: 1,
  x: 0,
  y: 0,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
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
  camera.position.set(4, 2.4, 4.6);
  controls.target.set(0, 0, 0.8);
  controls.minDistance = 1;
  controls.maxDistance = 18;
  controls.update();
  controls.saveState();
  const grid = new T.GridHelper(12, 24, 0x516071, 0x283541);
  grid.position.y = -1.5;
  scene.add(grid);
  const plane = new T.PlaneGeometry(1, 1);
  const frame = new T.LineSegments(
    new T.EdgesGeometry(plane),
    new T.LineBasicMaterial({ color: 0xffe1ab }),
  );
  plane.dispose();
  scene.add(frame);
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
  const stats = { calculations: 0, draws: 0, views: 0, count: 0, frames: 0 };
  let before = 0;
  beams.onBeforeRender = () => {
    before = renderer.info.render.calls;
  };
  beams.onAfterRender = () => {
    stats.draws = renderer.info.render.calls - before;
  };
  let pending: Settings | undefined,
    raf = 0;
  function update(p: Settings) {
    const rad = T.MathUtils.degToRad;
    const q = new T.Quaternion().setFromEuler(
      new T.Euler(rad(p.rx), rad(p.ry), rad(p.rz)),
    );
    engine.set_direction(p.dx, p.dy, p.dz);
    engine.set_objects(
      new Float32Array([p.type, p.x, p.y, p.z, q.x, q.y, q.z, q.w]),
    );
    engine.generate(p.count);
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
    frame.position.set(p.x, p.y, p.z);
    frame.quaternion.copy(q);
    stats.calculations++;
    stats.views = cache.revisions;
    stats.count = count;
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
        stats.count = 0;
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
