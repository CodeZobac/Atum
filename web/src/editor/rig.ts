import { interior } from "./interior";
import { mounting, clampMount } from "./roomModel";
import { frontOrbit } from "./frontOrbit";
import { ledMesh } from "./ledMesh";
import type { Spectrum } from "../editor/daylight";
import { finish as surfaceFinish } from "./finishes";
import { frameMesh } from "./frame";
import { section } from "./profiles";
import * as T from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { follow, slide, rail, origin, modules, pack } from "./led";
import { validate, fitPiece } from "./model";
import type { Piece, Project, LED } from "./types";

export type RigState = {
  project: Project;
  room: boolean;
  angle: number;
  hang: (m: { x: number; height: number }) => void;
  id: number | null;
  front: boolean;
  clean: boolean;
  mode: "translate" | "rotate";
  snap: boolean;
  select: (id: number | null) => void;
  preview: (message: string | null) => void;
  commit: (p: Piece) => void;
  lamp: number;
  aim?: (part: Piece) => void;
  chooseLamp: (i: number, l?: LED) => void;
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
  function draw({ width, height, grid, frame }: Project, pixels: number) {
    const key = `${width}/${height}/${grid}/${pixels}/${frame?.rim}`;
    if (key === last) return;
    last = key;
    const w = width * pixels,
      h = height * pixels,
      offset = (frame?.rim ?? 0) * pixels,
      margin = 45 + offset;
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
    c.fillStyle = frame ? "transparent" : "rgba(70, 122, 143, .21)";
    c.fillRect(0, 0, w, h);
    const step =
      [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(
        (mm) => (mm * pixels) / 1000 >= 10,
      ) ?? 1000;
    if (grid) {
      const spacing = (step * pixels) / 1000;
      for (let i = 1; i * spacing < Math.max(w, h); i++) {
        c.fillStyle = i % 5 ? "#92a4ae66" : "#64788788";
        if (i * spacing < w) c.fillRect(i * spacing, 0, 0.8, h);
        if (i * spacing < h) c.fillRect(0, h - i * spacing, w, 0.8);
      }
    }
    if (!frame) {
      c.strokeStyle = "#ffe2b2";
      c.strokeRect(0, 0, w, h);
    }
    c.font = "600 13px system-ui";
    c.textAlign = "center";
    c.fillStyle = "#46635f";
    const mm = (v: number) => `${Number((1000 * v).toFixed(1))} mm`;
    c.fillText(mm(width), w / 2, h + 24 + offset);
    c.save();
    c.translate(-24 - offset, h / 2);
    c.rotate(-Math.PI / 2);
    c.fillText(mm(height), 0, 0);
    c.restore();
    if (grid) c.fillText(`Grelha · ${step} mm`, w / 2, -18 - offset);

    map.needsUpdate = true;
  }
  return { mesh, draw };
}

function pieceMesh(p: Piece) {
  const glass = p.type === "prism";
  const cross = section(p),
    r = -cross[0][1],
    tipX = cross[2][0];
  const geometry = glass
    ? new T.BufferGeometry().setFromPoints(
        [-p.height / 2, p.height / 2].flatMap((y) =>
          cross.map(([x, z]) => new T.Vector3(x, y, z)),
        ),
      )
    : new T.PlaneGeometry(p.width, p.height);
  if (glass)
    geometry.setIndex([
      0, 1, 2, 3, 5, 4, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 2, 3, 0,
    ]);
  const color = glass ? (p.material === "F2" ? 0xc9acff : 0x81f3cb) : 0x71d7ef;
  const mesh = new T.Mesh(geometry, surfaceFinish(p));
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
  const apex = new T.Vector3(tipX, p.height / 2, 2 * r);
  const normal = new T.Vector3(0, 0, tip);
  const marks = [new T.Vector3(0, 0, z), normal];
  if (glass) marks.push(new T.Vector3(tipX, -p.height / 2, 2 * r), apex);
  for (const x of [-a / 5, a / 5]) {
    marks.push(new T.Vector3(x, 0, 0.75 * tip + 0.25 * z), normal);
    if (glass)
      marks.push(new T.Vector3(tipX + x, apex.y - a / 4, apex.z), apex);
  }
  const guide = new T.BufferGeometry().setFromPoints(marks);
  const marksMesh = new T.LineSegments(
    guide,
    new T.LineBasicMaterial({ color: 0xfdf5d8 }),
  );
  mesh.add(marksMesh);
  return {
    mesh,
    outline,
    marksMesh,
    color,
    shape: `${p.type}/${p.profile}/${p.rho}/${p.material}/${p.width}/${p.height}`,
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
  const decor = interior();
  scene.add(decor.root);
  let hanging:
    | {
        id: number;
        start: T.Vector3;
        candidate?: { x: number; height: number };
      }
    | undefined;
  const ghost = new T.LineSegments(
    new T.EdgesGeometry(new T.PlaneGeometry()),
    new T.LineBasicMaterial({
      color: 0x148d7f,
      depthTest: false,
      transparent: true,
    }),
  );
  ghost.renderOrder = 100;
  ghost.visible = false;
  scene.add(ghost);
  const front = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
  front.position.z = 8;
  const panel = new T.Mesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ color: 0xfaf9f5, side: T.DoubleSide }),
  );
  panel.position.z = -0.00002;
  scene.add(panel);
  const emitter = ledMesh();
  scene.add(emitter.group);
  const board = boardSheet(),
    trim = frameMesh();
  const keyLight = new T.DirectionalLight(0xfff1dc, 2.15),
    fill = new T.HemisphereLight(0xfff6ed, 0x9eb9db, 1.2);
  keyLight.position.set(-2, 3, 4);
  scene.add(trim.group, keyLight, fill);
  controls.minDistance = 0.05;
  const orbit = frontOrbit(camera, controls);
  const { frameOrbit } = orbit;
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
  type Direct = {
    start: T.Vector3;
    z: number;
    part?: Piece;
    lamp?: number;
    candidate?: Piece;
    module?: LED;
  };
  let direct: Direct | undefined;
  let fitted = "";
  const view = () => (state?.front === false ? camera : front);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableRotate = false;
  function resize() {
    if (!state) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const { width: opening, height: rise, frame } = state.project;
    const rim = frame?.rim ?? 0,
      depth = frame?.depth ?? 0,
      width = opening + 2 * rim,
      height = rise + 2 * rim;
    const pixels = Math.min(
      Math.max(1, w - 100) / width,
      Math.max(1, h - 100) / height,
    );
    front.right = w / (2 * pixels);
    front.left = -front.right;
    front.top = h / (2 * pixels);
    front.bottom = -front.top;
    front.updateProjectionMatrix();
    board.mesh.visible = state.front;
    if (state.front) board.draw(state.project, pixels);
    gizmo.size = 480 / h;
    const unit = state.front
      ? 1 / pixels
      : (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) / h;
    if (tag.material.sizeAttenuation !== state.front) {
      tag.material.sizeAttenuation = state.front;
      tag.material.needsUpdate = true;
    }
    tag.scale.set((map.image.width * unit) / 2, 23 * unit, 1);
    const { x: mx, height: my } = mounting(state.project);
    decor.root.position.set(-mx, -my, 0);
    decor.root.visible = state.room;
    const fitKey = [
      width,
      height,
      depth,
      w,
      h,
      state.room,
      mx,
      my,
      state.angle,
    ].join("/");
    if (state.room) {
      frameOrbit(true);
      const d = Math.max(
        6.8,
        3.55 / (camera.aspect * Math.tan((camera.fov * Math.PI) / 360)),
      );
      controls.maxDistance = Math.max(18, d + 1);
      controls.target.set(-mx, 2 - my, 0);
      camera.position.set(-mx, 2.12 - my, d);
      controls.update();
      fitted = fitKey;
      return;
    }
    if (!state.front && fitKey !== fitted) {
      frameOrbit(true);
      fitted = fitKey;
      controls.target.set(0, 0, depth / 2);
      const direction = new T.Vector3(
        Math.tan((state.angle * Math.PI) / 180),
        0.14,
        1,
      ).normalize();
      const right = new T.Vector3()
        .crossVectors(camera.up, direction)
        .normalize();
      const up = new T.Vector3().crossVectors(direction, right);
      const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      let distance = 0.06;
      // Fit all eight outer corners, leaving space for the toolbar on small screens.
      for (const x of [-width / 2, width / 2])
        for (const y of [-height / 2, height / 2])
          for (const z of [-depth / 2, depth / 2]) {
            const v = new T.Vector3(x, y, z);
            distance = Math.max(
              distance,
              v.dot(direction) +
                Math.max(
                  (Math.abs(v.dot(right)) * h) / Math.max(0.65 * w, w - 110),
                  (Math.abs(v.dot(up)) * h) / Math.max(0.55 * h, h - 150),
                ) /
                  tan +
                0.025,
            );
          }
      controls.maxDistance = Math.max(18, distance * 1.2);
      camera.position
        .copy(direction)
        .multiplyScalar(distance)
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
    obj.scale.setScalar(1);
    obj.position.fromArray(piece.position);
    obj.quaternion.fromArray(piece.q).normalize();
  }
  function update(next: RigState) {
    const { project, id, front: flat, mode, snap } = next;
    if (
      direct &&
      (state?.project !== project ||
        state.front !== flat ||
        state.mode !== mode ||
        next.clean)
    )
      cancel();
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
    if (state?.room !== next.room && hanging) cancel();
    if (id !== null && state?.id !== id) label(id);
    if (state?.clean && !next.clean) {
      frameOrbit(true);
      fitted = "";
    }
    state = next;
    trim.update(project);
    panel.visible = !!project.frame;
    panel.scale.set(project.width, project.height, 1);
    // Leave headroom for additive spots on the matte back in the light preview.
    panel.material.color.set(next.clean ? 0xd9d9d6 : 0xfaf9f5);
    emitter.update(project, next.clean ? -1 : next.lamp);
    controls.enabled = false;
    const ids = new Set(project.pieces.map((p) => p.id));
    for (const [key, item] of pieces)
      if (!ids.has(key)) {
        release(item.mesh);
        pieces.delete(key);
      }
    for (const p of project.pieces) {
      let item = pieces.get(p.id);
      if (
        item?.shape !==
        `${p.type}/${p.profile}/${p.rho}/${p.material}/${p.width}/${p.height}`
      ) {
        if (item) release(item.mesh);
        item = pieceMesh(p);
        pieces.set(p.id, item);
        scene.add(item.mesh);
      }
      restore(p);
      item.outline.material.opacity = next.clean ? 0.36 : 0.85;
      item.marksMesh.visible = !next.clean;
      item.outline.material.color.set(
        !next.clean && p.id === id ? 0xffca73 : item.color,
      );
    }
    active = next.clean || id === null ? undefined : pieces.get(id);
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
    if (state?.room && e.isPrimary && e.button === 0) {
      view().updateMatrixWorld();
      ray.setFromCamera(point(e), view());
      const pos = ray.ray.intersectPlane(
        new T.Plane(new T.Vector3(0, 0, 1), 0),
        new T.Vector3(),
      );
      if (!pos) return;
      const p = state.project,
        r = p.frame?.rim ?? 0;
      if (
        Math.abs(pos.x) > p.width / 2 + r ||
        Math.abs(pos.y) > p.height / 2 + r
      )
        return;
      hanging = { id: e.pointerId, start: pos };
      ghost.scale.set(p.width + 2 * r, p.height + 2 * r, 1);
      ghost.position.set(0, 0, 0.01);
      ghost.visible = true;
      canvas.setPointerCapture(e.pointerId);
      schedule();
      return;
    }
    if (!state || state.clean) return;
    if (drag || direct) {
      e.stopImmediatePropagation();
      return;
    }
    if (!e.isPrimary || e.button !== 0) {
      press = undefined;
      return;
    }
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    view().updateMatrixWorld();
    ray.setFromCamera(point(e), view());
    const objects = [
      ...Array.from(pieces.values(), (v) => v.mesh),
      ...emitter.targets(),
    ];
    objects.forEach((o) => o.updateWorldMatrix(true, true));
    const hit = ray
      .intersectObjects(objects, true)
      .find((h) => h.object instanceof T.Mesh);
    if (state.aim) {
      press = undefined;
      e.stopImmediatePropagation();
      const target = state.project.pieces.find(
        (p) => p.id === hit?.object.userData.id,
      );
      if (target) state.aim(target);
      return;
    }
    if (hit) {
      const lamp = hit.object.userData.module as number | undefined;
      const part = state.project.pieces.find(
        (p) => p.id === hit.object.userData.id,
      );
      const z =
        part?.position[2] ??
        (lamp !== undefined ? modules(state.project)[lamp].z : undefined);
      if (z !== undefined) {
        const start = ray.ray.intersectPlane(
          new T.Plane(new T.Vector3(0, 0, 1), -z),
          new T.Vector3(),
        );
        if (start) {
          direct = { part, lamp, z, start };
          controls.enabled = false;
          e.stopImmediatePropagation();
          canvas.setPointerCapture(e.pointerId);
          return;
        }
      }
    }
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
  function showPart(part: Piece, original: Piece) {
    const mesh = pieces.get(part.id)!.mesh;
    mesh.position.fromArray(part.position);
    mesh.quaternion.fromArray(part.q);
    mesh.scale.setScalar(part.width / original.width);
    if (mesh === active?.mesh) tag.position.copy(mesh.position);
    schedule();
  }
  function previewPart(project: Project, part: Piece) {
    const next = follow({
      ...project,
      pieces: project.pieces.map((x) => (x.id === part.id ? part : x)),
    });
    validate(next);
    if (modules(project).some((l) => l.targetId === part.id))
      emitter.update(next, state?.lamp);
  }
  function move(e: PointerEvent) {
    if (hanging && state?.room && e.pointerId === hanging.id) {
      ray.setFromCamera(point(e), view());
      const pos = ray.ray.intersectPlane(
        new T.Plane(new T.Vector3(0, 0, 1), 0),
        new T.Vector3(),
      );
      if (!pos) return;
      const m = mounting(state.project),
        delta = pos.sub(hanging.start);
      const next = clampMount(
        state.project,
        Math.round((m.x + delta.x) * 100) / 100,
        Math.round((m.height + delta.y) * 100) / 100,
      );
      hanging.candidate = next;
      ghost.position.set(next.x - m.x, next.height - m.height, 0.01);
      schedule();
      return;
    }

    if (direct && state && press) {
      if (e.pointerId !== press.id) return;
      const dx = e.clientX - press.x,
        dy = e.clientY - press.y;
      if (!direct.candidate && !direct.module && Math.hypot(dx, dy) < 3) return;
      const { project, snap } = state,
        { part, lamp, z, start } = direct;
      ray.setFromCamera(point(e), view());
      const current = ray.ray.intersectPlane(
        new T.Plane(new T.Vector3(0, 0, 1), -z),
        new T.Vector3(),
      );
      if (!current) return;
      const delta = current.sub(start),
        round = (v: number) => (snap ? Math.round(v * 1000) / 1000 : v);
      try {
        if (part) {
          const next = { ...part };
          if (state.mode === "rotate") {
            const rad = (n: number) =>
              T.MathUtils.degToRad(snap ? Math.round(n * 0.5) : n * 0.5);
            const rotation = new T.Quaternion().setFromEuler(
              new T.Euler(rad(dy), rad(dx), 0, "YXZ"),
            );
            next.q = rotation
              .multiply(new T.Quaternion(...part.q))
              .normalize()
              .toArray();
          } else
            next.position = [
              round(part.position[0] + delta.x),
              round(part.position[1] + delta.y),
              z,
            ];
          const candidate = fitPiece(project, next);
          previewPart(project, candidate);
          direct.candidate = candidate;
          showPart(candidate, part);
        } else if (lamp !== undefined) {
          const list = modules(project),
            l = list[lamp];
          const pivot = origin(project.width, l).add(delta);
          list[lamp] = slide(
            project,
            l,
            pivot.x,
            pivot.y,
            rail(direct.module ?? l),
            state.snap,
            start.x + delta.x,
            start.y + delta.y,
          );
          const next = follow({ ...project, ...pack(list) });
          validate(next);
          direct.module = list[lamp];
          emitter.update(next, lamp);
          schedule();
        }
        state.preview("");
      } catch {
        state.preview("Sem espaço · última posição válida");
      }
      return;
    }
    if (!drag) {
      if (active && !press && e.pointerType !== "touch")
        gizmo.pointerHover(pointer(e));
      return;
    }
    if (e.pointerId !== press?.id || !active || !state) return;
    gizmo.pointerMove(pointer(e));
    const { mesh, outline } = active;
    tag.position.copy(mesh.position);
    const raw: Piece = {
      ...drag.original,
      position: mesh.position.toArray(),
      q:
        state.mode === "translate"
          ? drag.original.q
          : mesh.quaternion.clone().normalize().toArray(),
    };
    const { project } = state;
    const p = fitPiece(project, raw);
    let message = "";
    try {
      previewPart(project, p);
      drag.candidate = p;
    } catch (err) {
      message = "Sem espaço · última posição válida";
    }
    showPart(drag.candidate ?? drag.original, drag.original);
    outline.material.color.set(message ? 0xff635b : 0xffca73);
    state.preview(message);
  }
  function finish(commit: boolean) {
    const id = press?.id;
    press = undefined;
    if (direct && state) {
      const { part, candidate, lamp, module } = direct;
      direct = undefined;
      controls.enabled = false;
      if (id !== undefined && canvas.hasPointerCapture(id))
        canvas.releasePointerCapture(id);
      state.preview(null);
      if (part) {
        if (!commit) emitter.update(state.project, state.lamp);
        showPart(commit && candidate ? candidate : part, part);
        if (commit) {
          state.select(part.id);
          if (candidate) state.commit(candidate);
        }
      }
      if (lamp !== undefined) {
        emitter.update(state.project, state.lamp);
        if (commit) state.chooseLamp(lamp, module);
      }
      schedule();
      return;
    }
    if (!drag || !active || !state) return;
    const { original, candidate } = drag;
    drag = undefined;
    gizmo.pointerUp(null);
    controls.enabled = false;
    if (id !== undefined && canvas.hasPointerCapture(id))
      canvas.releasePointerCapture(id);
    const valid = commit && candidate;
    if (!valid) {
      restore(original);
      emitter.update(state.project, state.lamp);
    }
    tag.position.copy(active.mesh.position);
    active.outline.material.color.set(0xffca73);
    state.preview(null);
    if (valid && JSON.stringify(original) !== JSON.stringify(valid))
      state.commit(valid);
    schedule();
  }
  function up(e: PointerEvent) {
    if (hanging?.id === e.pointerId) {
      const m = hanging.candidate;
      hanging = undefined;
      ghost.visible = false;
      schedule();
      if (m && state?.room) state.hang(m);
      return;
    }
    if (!press || e.pointerId !== press.id || !state) return;
    if (drag || direct) {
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
    if (hanging) {
      hanging = undefined;
      ghost.visible = false;
      schedule();
    }
    finish(false);
  }
  function lost(e: PointerEvent) {
    if (e.pointerId === press?.id || e.pointerId === hanging?.id) cancel();
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Escape" && (drag || direct || hanging)) {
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
    clean: () => state?.clean ?? false,
    inspectSpot({ center, face, span }: Spectrum) {
      frameOrbit(false);
      const inward = new T.Vector3().setComponent(
        Math.floor(face / 2),
        face % 2 ? -1 : 1,
      );
      controls.target.fromArray(center);
      camera.position
        .copy(controls.target)
        .addScaledVector(
          inward,
          Math.max(0.55, (span * 2.6) / Math.min(1, camera.aspect)),
        );
      if (Math.abs(inward.y) === 1) camera.position.z += 0.001;
      controls.update();
      schedule();
    },
    roomView() {
      frameOrbit(true);
      // Keep the whole 6 × 4 × 4.1 m room visible even on a narrow phone.
      const d =
        4.3 /
        Math.sin(
          Math.atan(
            Math.tan(T.MathUtils.degToRad(camera.fov / 2)) *
              Math.min(camera.aspect, 1),
          ),
        );
      controls.target.set(0, 0, 1.95);
      controls.maxDistance = Math.max(d * 1.2, 18);
      camera.position
        .set(0.4, 0.38, 1)
        .normalize()
        .multiplyScalar(d)
        .add(controls.target);
      controls.update();
      schedule();
    },
    fit() {
      fitted = "";
      resize();
      schedule();
    },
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
      orbit.dispose();
      events.abort();
      gizmo.removeEventListener("change", schedule);
      cancel();
      gizmo.detach();
      helper.removeFromParent();
      gizmo.dispose();
      decor.dispose();
      release(ghost);
      trim.dispose();
      release(panel);
      release(emitter.group);
      scene.remove(keyLight, fill);
      release(board.mesh);
      release(tag);
      for (const item of pieces.values()) release(item.mesh);
      pieces.clear();
    },
  };
}
