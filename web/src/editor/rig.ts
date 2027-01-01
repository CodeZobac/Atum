import * as T from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { validate } from "./model";
import type { Piece, Project } from "./types";

export type RigState = {
  project: Project;
  id: number | null;
  front: boolean;
  mode: "translate" | "rotate";
  snap: boolean;
  select: (id: number | null) => void;
  preview: (message: string | null) => void;
  commit: (p: Piece) => void;
};

function texture() {
  const map = new T.CanvasTexture(document.createElement("canvas"));
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// One transparent sheet at Z=0: it must not mask impacts on the wall behind it.
function boardSheet() {
  const map = texture();
  const mesh = new T.Mesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  mesh.renderOrder = -1;
  let last = "";
  function draw({ width, height, grid }: Project, pixels: number) {
    const key = `${width}/${height}/${grid}/${pixels}`;
    if (key === last) return;
    last = key;
    const w = width * pixels,
      h = height * pixels,
      margin = 45;
    const sheet: HTMLCanvasElement = map.image;
    const resolution = Math.min(2, 4096 / (Math.max(w, h) + 2 * margin));
    map.dispose(); // Reallocate GPU storage when the canvas dimensions change.
    sheet.width = Math.ceil((w + 2 * margin) * resolution);
    sheet.height = Math.ceil((h + 2 * margin) * resolution);
    mesh.scale.set(
      sheet.width / resolution / pixels,
      sheet.height / resolution / pixels,
      1,
    );
    const c = sheet.getContext("2d")!;
    c.translate(
      (sheet.width - w * resolution) / 2,
      (sheet.height - h * resolution) / 2,
    );
    c.scale(resolution, resolution);
    c.fillStyle = "rgba(70, 122, 143, .21)";
    c.fillRect(0, 0, w, h);
    const step =
      [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(
        (mm) => (mm * pixels) / 1000 >= 10,
      ) ?? 1000;
    if (grid) {
      const spacing = (step * pixels) / 1000;
      for (let i = 1; i * spacing < Math.max(w, h); i++) {
        c.fillStyle = i % 5 ? "#385161" : "#506f80";
        if (i * spacing < w) c.fillRect(i * spacing, 0, 0.8, h);
        if (i * spacing < h) c.fillRect(0, h - i * spacing, w, 0.8);
      }
    }
    // Draw the trim outside the usable opening, in screen pixels, not as an optical surface.
    const trim = c.createLinearGradient(0, 0, w, h);
    trim.addColorStop(0, "#ffe0ad");
    trim.addColorStop(0.48, "#bb8351");
    trim.addColorStop(1, "#805333");
    c.strokeStyle = trim;
    c.lineWidth = 10;
    c.strokeRect(-5, -5, w + 10, h + 10);
    c.lineWidth = 1;
    c.strokeStyle = "#ffe2b2";
    c.strokeRect(0, 0, w, h);
    c.font = "600 13px system-ui";
    c.textAlign = "center";
    c.fillStyle = "#c3e5f1";
    const mm = (v: number) => `${Number((1000 * v).toFixed(1))} mm`;
    c.fillText(mm(width), w / 2, h + 24);
    c.save();
    c.translate(-24, h / 2);
    c.rotate(-Math.PI / 2);
    c.fillText(mm(height), 0, 0);
    c.restore();
    if (grid) c.fillText(`Grelha · ${step} mm`, w / 2, -18);

    map.needsUpdate = true;
  }
  return { mesh, draw };
}

function pieceMesh(p: Piece) {
  const glass = p.type === "prism";
  const r = p.width / Math.sqrt(12);
  const geometry = glass
    ? new T.BufferGeometry().setFromPoints(
        [-p.height / 2, p.height / 2].flatMap((y) => [
          new T.Vector3(-p.width / 2, y, -r),
          new T.Vector3(p.width / 2, y, -r),
          new T.Vector3(0, y, 2 * r),
        ]),
      )
    : new T.PlaneGeometry(p.width, p.height);
  if (glass)
    geometry.setIndex([
      0, 1, 2, 3, 5, 4, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 2, 3, 0,
    ]);
  const color = glass ? (p.material === "F2" ? 0xc9acff : 0x81f3cb) : 0x71d7ef;
  const mesh = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      color,
      side: T.DoubleSide,
      transparent: true,
      opacity: glass ? 0.28 : 0.55,
      depthWrite: false,
    }),
  );
  mesh.userData.id = p.id;
  const outline = new T.LineSegments(
    new T.EdgesGeometry(geometry),
    new T.LineBasicMaterial({ color, transparent: true }),
  );
  outline.renderOrder = 2;
  mesh.add(outline);
  // Front normal; for glass indicate base normal, apex edge and extrusion.
  const a = Math.min(p.width, p.height) * 0.36;
  const z = glass ? -r : 0,
    tip = z + (glass ? -a : a);
  const apex = new T.Vector3(0, p.height / 2, 2 * r);
  const normal = new T.Vector3(0, 0, tip);
  const marks = [new T.Vector3(0, 0, z), normal];
  if (glass) marks.push(new T.Vector3(0, -p.height / 2, 2 * r), apex);
  for (const x of [-a / 5, a / 5]) {
    marks.push(new T.Vector3(x, 0, 0.75 * tip + 0.25 * z), normal);
    if (glass) marks.push(new T.Vector3(x, apex.y - a / 4, apex.z), apex);
  }
  const guide = new T.BufferGeometry().setFromPoints(marks);
  mesh.add(
    new T.LineSegments(guide, new T.LineBasicMaterial({ color: 0xfdf5d8 })),
  );
  return {
    mesh,
    outline,
    color,
    shape: `${p.type}/${p.material}/${p.width}/${p.height}`,
  };
}

function release(root: T.Object3D) {
  root.removeFromParent();
  root.traverse((o) => {
    if (o instanceof T.Sprite || o instanceof T.Mesh || o instanceof T.Line) {
      if (!(o instanceof T.Sprite)) o.geometry.dispose();
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
}

export function rig(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  controls: OrbitControls,
  canvas: HTMLCanvasElement,
  schedule: () => void,
) {
  const front = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
  front.position.z = 8;
  const board = boardSheet();
  const map = texture();
  const tag = new T.Sprite(
    new T.SpriteMaterial({ map, depthTest: false, depthWrite: false }),
  );
  tag.visible = false;
  tag.renderOrder = 3;
  tag.center.set(1.12, 1.55);
  const pieces = new Map<number, ReturnType<typeof pieceMesh>>();
  const gizmo = new TransformControls(front, canvas);
  // Route the public pointer methods ourselves so OrbitControls never receives
  // a gizmo pointerdown, including on first touch (no preceding pointermove).
  gizmo.disconnect();
  canvas.style.touchAction = "none";
  const helper = gizmo.getHelper();
  scene.add(board.mesh, tag, helper);
  gizmo.addEventListener("change", schedule);
  let state: RigState | undefined;
  let active: ReturnType<typeof pieceMesh> | undefined;
  let press: { id: number; x: number; y: number } | undefined;
  let drag: { original: Piece; candidate?: Piece } | undefined;
  let initialized3D = false;
  const view = () => (state?.front === false ? camera : front);
  function resize() {
    if (!state) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const { width, height } = state.project;
    const pixels = Math.min(
      Math.max(1, w - 100) / width,
      Math.max(1, h - 100) / height,
    );
    front.right = w / (2 * pixels);
    front.left = -front.right;
    front.top = h / (2 * pixels);
    front.bottom = -front.top;
    front.updateProjectionMatrix();
    board.draw(state.project, pixels);
    gizmo.size = 480 / h;
    const unit = state.front
      ? 1 / pixels
      : (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) / h;
    if (tag.material.sizeAttenuation !== state.front) {
      tag.material.sizeAttenuation = state.front;
      tag.material.needsUpdate = true;
    }
    tag.scale.set((map.image.width * unit) / 2, 23 * unit, 1);
    if (!state.front && !initialized3D) {
      initialized3D = true;
      controls.target.set(0, 0, 0.1);
      camera.position
        .set(0.62, 0.34, 1)
        .normalize()
        .multiplyScalar(Math.max(1.3, 2.1 * Math.max(height, (width * h) / w)))
        .add(controls.target);
      controls.update();
    }
  }
  function label(id: number) {
    const sheet: HTMLCanvasElement = map.image;
    const text = `#${id}`;
    map.dispose();
    sheet.width = 32 + 17 * text.length;
    sheet.height = 46;
    const c = sheet.getContext("2d")!;
    c.fillStyle = "#ffca73";
    c.fillRect(0, 0, sheet.width, 46);
    c.font = "bold 26px monospace";
    c.fillStyle = "#162536";
    c.fillText(text, 16, 32);
    map.needsUpdate = true;
  }
  function restore(piece: Piece) {
    const obj = pieces.get(piece.id)!.mesh;
    obj.position.fromArray(piece.position);
    obj.quaternion.fromArray(piece.q).normalize();
  }
  function update(next: RigState) {
    const { project, id, front: flat, mode, snap } = next;
    if (drag) {
      if (
        state?.id === id &&
        state.front === flat &&
        state.mode === mode &&
        state.snap === snap &&
        (state.project === project ||
          JSON.stringify(state.project) === JSON.stringify(project))
      ) {
        state = next;
        return;
      }
      cancel();
    }
    if (id !== null && state?.id !== id) label(id);
    state = next;
    controls.enabled = !flat;
    const ids = new Set(project.pieces.map((p) => p.id));
    for (const [key, item] of pieces)
      if (!ids.has(key)) {
        release(item.mesh);
        pieces.delete(key);
      }
    for (const p of project.pieces) {
      let item = pieces.get(p.id);
      if (item?.shape !== `${p.type}/${p.material}/${p.width}/${p.height}`) {
        if (item) release(item.mesh);
        item = pieceMesh(p);
        pieces.set(p.id, item);
        scene.add(item.mesh);
      }
      restore(p);
      item.outline.material.color.set(p.id === id ? 0xffca73 : item.color);
    }
    active = id === null ? undefined : pieces.get(id);
    tag.visible = !!active;
    if (active) {
      tag.position.copy(active.mesh.position);
      gizmo.attach(active.mesh);
    } else gizmo.detach();
    gizmo.camera = view();
    gizmo.mode = mode;
    gizmo.translationSnap = snap ? 0.001 : null;
    gizmo.rotationSnap = snap ? Math.PI / 180 : null;
    resize();
    schedule();
  }

  const ray = new T.Raycaster();
  function point(e: Pick<PointerEvent, "clientX" | "clientY">) {
    const b = canvas.getBoundingClientRect();
    return new T.Vector2(
      (2 * (e.clientX - b.left)) / b.width - 1,
      1 - (2 * (e.clientY - b.top)) / b.height,
    );
  }
  // Three r179 consumes normalized x/y plus button, despite the DOM event type.
  function pointer(e: PointerEvent) {
    return Object.assign(point(e), {
      button: e.button,
    }) as unknown as PointerEvent;
  }
  function down(e: PointerEvent) {
    if (!state) return;
    if (drag) {
      e.stopImmediatePropagation();
      return;
    }
    if (!e.isPrimary || e.button !== 0) {
      press = undefined;
      return;
    }
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (!active) return;
    helper.updateMatrixWorld(true);
    gizmo.pointerHover(pointer(e));
    if (!gizmo.axis) return;
    if (gizmo.axis === "XYZ") gizmo.axis = "XY";
    helper.updateMatrixWorld(true);
    e.stopImmediatePropagation();
    canvas.setPointerCapture(e.pointerId);
    controls.enabled = false;
    gizmo.pointerDown(pointer(e));
    drag = { original: state.project.pieces.find((p) => p.id === state!.id)! };
  }
  function move(e: PointerEvent) {
    if (!drag) {
      if (active && !press && e.pointerType !== "touch")
        gizmo.pointerHover(pointer(e));
      return;
    }
    if (e.pointerId !== press?.id || !active || !state) return;
    gizmo.pointerMove(pointer(e));
    const { mesh, outline } = active;
    tag.position.copy(mesh.position);
    const p: Piece = {
      ...drag.original,
      position: mesh.position.toArray(),
      q:
        state.mode === "translate"
          ? drag.original.q
          : mesh.quaternion.clone().normalize().toArray(),
    };
    const { project } = state;
    let message = "";
    try {
      validate({
        ...project,
        pieces: project.pieces.map((item) => (item.id === p.id ? p : item)),
      });
      drag.candidate = p;
    } catch (err) {
      drag.candidate = undefined;
      message = err instanceof Error ? err.message : String(err);
    }
    outline.material.color.set(message ? 0xff635b : 0xffca73);
    state.preview(message);
  }
  function finish(commit: boolean) {
    const id = press?.id;
    press = undefined;
    if (!drag || !active || !state) return;
    const { original, candidate } = drag;
    drag = undefined;
    gizmo.pointerUp(null);
    controls.enabled = !state.front;
    if (id !== undefined && canvas.hasPointerCapture(id))
      canvas.releasePointerCapture(id);
    const valid = commit && candidate;
    if (!valid) restore(original);
    tag.position.copy(active.mesh.position);
    active.outline.material.color.set(0xffca73);
    state.preview(null);
    if (valid && JSON.stringify(original) !== JSON.stringify(valid))
      state.commit(valid);
    schedule();
  }
  function up(e: PointerEvent) {
    if (!press || e.pointerId !== press.id || !state) return;
    if (drag) {
      finish(true);
      return;
    }
    const { x, y } = press;
    press = undefined;
    if (Math.hypot(e.clientX - x, e.clientY - y) > 5) return;
    view().updateMatrixWorld();
    const targets = Array.from(pieces.values(), (item) => item.mesh);
    targets.forEach((o) => o.updateMatrixWorld());
    ray.setFromCamera(point(e), view());
    state.select(
      ray.intersectObjects(targets, false)[0]?.object.userData.id ?? null,
    );
  }
  function cancel() {
    finish(false);
  }
  function lost(e: PointerEvent) {
    if (e.pointerId === press?.id) cancel();
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Escape" && drag) {
      e.preventDefault();
      cancel();
    }
  }
  const events = new AbortController();
  const options = { capture: true, signal: events.signal };
  canvas.addEventListener("pointerdown", down, options);
  canvas.addEventListener("pointermove", move, options);
  canvas.addEventListener("pointerup", up, options);
  canvas.addEventListener("pointercancel", lost, options);
  canvas.addEventListener("lostpointercapture", lost, options);
  window.addEventListener("keydown", key, options);
  window.addEventListener("blur", cancel, { signal: events.signal });
  return {
    update,
    resize,
    camera: view,
    placement(clientX: number, clientY: number, z: number) {
      const camera = view();
      camera.updateMatrixWorld();
      ray.setFromCamera(point({ clientX, clientY }), camera);
      const target = ray.ray.intersectPlane(
        new T.Plane(new T.Vector3(0, 0, 1), -z),
        new T.Vector3(),
      );
      if (!target) return;
      const round = (v: number) =>
        state?.snap ? Math.round(v * 1000) / 1000 : v;
      return [round(target.x), round(target.y), z] as Piece["position"];
    },
    dispose() {
      events.abort();
      gizmo.removeEventListener("change", schedule);
      cancel();
      gizmo.detach();
      helper.removeFromParent();
      gizmo.dispose();
      release(board.mesh);
      release(tag);
      for (const item of pieces.values()) release(item.mesh);
      pieces.clear();
    },
  };
}
