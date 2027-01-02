import { DrawPanel } from "./DrawPanel";
import { Action } from "./Action";
import { InverseDialog } from "./InverseDialog";
import { roomBounds, mounting, clampMount, surfaceNames } from "./roomModel";
import study from "../../../docs/dispersion-study.json?raw";
import { extend, route, losses } from "./path";
import { Quaternion, Vector3 } from "three";
import {
  modules,
  rails,
  rail,
  railNames,
  along,
  mount,
  pack,
  fitLED,
  ledInput,
  aimed,
  follow,
  unlock,
  directions,
  standardLED,
  description,
} from "./led";
import triptych from "../../../docs/triptico.json?raw";
import { Day } from "./Day";
import { scanKey } from "./daylight";
import { useEffect, useRef, useState } from "react";
import { load } from "../engine/load";
import { studio, initial, type Result } from "../render/studio";
import type { Piece, Project, Light, LED } from "./types";
import {
  fitPiece,
  resizeProject,
  validate,
  parse,
  mm,
  angles,
  metres,
  quaternion,
} from "./model";
import { Palette } from "./Palette";
import { standardFrame, example, step, type History } from "./scene";
import { Sheet } from "./Sheet";
import "./workshop.css";
import "./daylight.css";

function Field<V extends string | number>({
  label,
  value,
  change,
  type = typeof value === "number" ? "number" : "text",
}: {
  label: string;
  value: V;
  change: (v: V) => void;
  type?: string;
}) {
  const shown = typeof value === "number" ? +value.toFixed(6) : value;
  return (
    <label>
      {label}
      <input
        key={String(shown)}
        type={type}
        step="any"
        defaultValue={shown}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.value = String(shown);
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const el = e.currentTarget;
          const v = type === "number" ? el.valueAsNumber : el.value;
          el.value = String(shown);
          if (v !== shown) change(v as V);
        }}
      />
    </label>
  );
}
function download(p: Project) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
  );
  a.download = `atum-r${p.revision}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function clock(n: number) {
  return [Math.floor(n / 60), n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export function Workshop({
  start,
  leave,
}: {
  start: History;
  leave: (history: History) => void;
}) {
  const [history, save] = useState(start),
    [id, select] = useState<number | null>(start.now.pieces[0]?.id ?? null),
    [aiming, setAiming] = useState<false | "once" | "lock" | "chain">(false),
    [lampIndex, focusLamp] = useState(0),
    [front, face] = useState(true),
    [clean, finish] = useState(false),
    [mode, tool] = useState<"translate" | "rotate">("translate"),
    [snap, snapping] = useState(false),
    [moving, preview] = useState<string | null>(null),
    [error, fail] = useState(""),
    [result, report] = useState<Result | null>(null),
    [busy, wait] = useState(true),
    [drawing, draw] = useState(false),
    [drawn, mark] = useState<[import("./types").Vec, import("./types").Vec]>(),
    [room, setRoom] = useState(false),
    [angle, setAngle] = useState(0),
    [solver, openSolver] = useState(false),
    [guide, setGuide] = useState(false),
    [sheet, show] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    app = useRef<ReturnType<typeof studio> | null>(null),
    pending = useRef<History | null>(start);
  const p = history.now,
    l = p.light,
    lamps = modules(p),
    lamp = Math.min(lampIndex, Math.max(0, lamps.length - 1)),
    led = lamps[lamp] ?? standardLED,
    isLED = !!p.led?.enabled,
    path = route(led),
    end = p.pieces.find((x) => x.id === path.at(-1)),
    routed = led.via !== undefined,
    a = p.pieces.find((x) => x.id === id),
    prism = a?.type === "prism",
    installed = prism ? a : undefined,
    prismCount = p.pieces.filter((x) => x.type === "prism").length;
  function accept(h: History) {
    save(h);
    pending.current = null;
    wait(false);
    fail("");
  }
  function reject(e: unknown) {
    pending.current = null;
    wait(false);
    fail(String(e));
  }
  useEffect(() => {
    let live = true;
    load()
      .then((m) => {
        if (!live) return;
        app.current = studio(
          canvas.current!,
          m,
          (msg) => {
            if (msg) reject(msg);
          },
          (r) => {
            if (r && pending.current) {
              report(r);
              accept(pending.current);
            }
          },
        );
        submit(start);
      })
      .catch((e) => {
        if (live) reject(e);
      });
    return () => {
      live = false;
      app.current?.dispose();
      app.current = null;
    };
  }, []);
  function submit(h: History, historyMove = false) {
    const next = h.now;
    try {
      validate(next);
    } catch (e) {
      fail(String(e));
      return;
    }
    if (
      historyMove &&
      result &&
      next.pieces === p.pieces &&
      next.mount === p.mount &&
      next.design === p.design &&
      next.frame === p.frame &&
      next.led === p.led &&
      next.extraLEDs === p.extraLEDs &&
      next.width === p.width &&
      next.height === p.height
    ) {
      const { beams, spots, radius, exposure, ...physics } = next.light;
      if (
        Object.entries(physics).every(
          ([k, v]) => p.light[k as keyof Light] === v,
        )
      ) {
        app.current?.display(next.light);
        accept(h);
        return;
      }
    }
    const grade = next.pieces.find((x) => x.type === "prism")?.material;
    pending.current = h;
    wait(true);
    fail("");
    app.current?.change({
      ...initial,
      ...next.light,
      space: roomBounds(next),
      fine: next.design?.goal.quality === "fine",
      wx: next.light.wx - mounting(next).x,
      wy: next.light.wy + 2 - mounting(next).height,
      grade: grade === "F2" ? 2 : grade ? 1 : 0,
      pieces: next.pieces,
      led: ledInput(next),
      directions: directions(next),
      sleeve: next.frame
        ? new Float32Array([
            next.width,
            next.height,
            next.frame.rim,
            next.frame.depth,
          ])
        : undefined,
    });
  }
  function edit(changes: Partial<Project>, display = false) {
    const adjusted =
      changes.width !== undefined ||
      changes.height !== undefined ||
      changes.frame !== undefined
        ? resizeProject(p, changes)
        : { ...p, ...changes };
    let next: Project;
    try {
      next = follow({ ...adjusted, revision: p.revision + 1 });
    } catch (err) {
      fail((err as Error).message);
      return;
    }
    if (!display) delete next.design;
    if (!next.led) {
      delete next.led;
      delete next.extraLEDs;
    }
    const h = step(history, next);
    if (display && !pending.current) {
      try {
        validate(next);
        app.current?.display(next.light);
        accept(h);
      } catch (e) {
        reject(e);
      }
    } else submit(h);
  }
  function update(part: Partial<Piece>) {
    edit({
      pieces: p.pieces.map((x) =>
        x.id === (part.id ?? id) ? fitPiece(p, { ...x, ...part }) : x,
      ),
    });
  }
  function source(mode: string) {
    edit({
      ...pack(
        (lamps.length ? lamps : [standardLED]).map((item) =>
          fitLED(p, { ...item, enabled: mode === "LED" }),
        ),
      ),
      light: { ...l, solar: mode === "Solar", count: l.count || 512 },
    });
  }
  function chooseLamp(i: number, next?: LED) {
    focusLamp(i);
    select(null);
    if (next)
      edit(pack(lamps.map((item, j) => (i === j ? fitLED(p, next) : item))));
  }
  function toggleLock() {
    setAiming(false);
    if (led.targetId !== undefined) {
      chooseLamp(lamp, unlock(led));
      return;
    }
    if (a) {
      chooseLamp(lamp, { ...led, targetId: a.id });
      return;
    }
    setAiming("lock");
  }
  function target(part: Piece) {
    try {
      if (aiming === "chain") {
        if (blocked || pending.current) return;
        const next = extend(p, led, part);
        chooseLamp(lamp, next);
        if (part.type === "prism") setAiming(false);
        return;
      }
      const next = aimed(
        p,
        aiming === "lock" || led.targetId !== undefined
          ? { ...unlock(led), targetId: part.id }
          : led,
        part.position,
      );
      chooseLamp(lamp, next);
      setAiming(false);
    } catch (err) {
      fail((err as Error).message);
    }
  }
  useEffect(() => setAiming(false), [lamp, clean, sheet, isLED]);
  useEffect(() => {
    setAiming((mode) => (mode === "chain" ? mode : false));
  }, [p]);
  useEffect(() => {
    if (!aiming) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAiming(false);
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [aiming]);
  function addLamp() {
    const list = isLED ? lamps : [];
    for (const edge of rails)
      for (let i = 0; i < 41; i++) {
        const span = edge === "top" || edge === "bottom" ? p.width : p.height;
        const item = mount(
          p,
          { ...standardLED, z: (p.frame?.depth ?? 0.06) / 2 },
          edge,
          ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * span) / 42,
        );
        const change = {
          ...pack([...list, item]),
          light: {
            ...l,
            solar: false,
            count: l.count ? Math.max(l.count, list.length + 1) : 0,
          },
        };
        try {
          validate({ ...p, ...change });
        } catch {
          continue;
        }
        edit(change);
        chooseLamp(list.length);
        return;
      }
    fail("Sem espaço livre para outro módulo LED.");
  }
  function turn(axis: number, step: number) {
    if (!a) return;
    const delta = new Quaternion().setFromAxisAngle(
      new Vector3().setComponent(axis, 1),
      (step * Math.PI) / 180,
    );
    update({
      q: delta
        .multiply(new Quaternion(...a.q))
        .normalize()
        .toArray(),
    });
  }
  function light(change: Partial<Light>, display = false) {
    edit({ light: { ...l, ...change } }, display);
  }
  useEffect(() => {
    if (!result) return;
    app.current?.configure({
      project: p,
      room,
      angle,
      hang: (mount) => edit({ mount }),
      id,
      front: front && !room,
      clean: clean || room,
      mode,
      snap,
      select,
      lamp: id === null ? lamp : -1,
      chooseLamp,
      aim: aiming && isLED ? target : undefined,
      preview,
      commit: (part) => update(part),
    });
  }, [
    p,
    id,
    lamp,
    front,
    clean,
    mode,
    snap,
    result,
    error,
    aiming,
    room,
    angle,
  ]);
  function add(template: Piece, cursor?: { x: number; y: number }) {
    finish(false);
    let key = 1;
    while (p.pieces.some((x) => x.id === key)) key++;
    const item = fitPiece(p, { ...template, id: key });
    if (cursor) {
      const position = app.current?.placement(
        cursor.x,
        cursor.y,
        item.position[2],
      );
      if (!position) {
        fail("Escolhe outra vista para inserir a peça.");
        return;
      }
      item.position = position;
    }
    // Check the pointer first, then the nearest free lattice positions.
    const [x, y, z] = item.position;
    const slots = Array.from({ length: 441 }, (_, i) => [
      (((i % 21) - 10) * p.width) / 20,
      ((Math.floor(i / 21) - 10) * p.height) / 20,
    ]);
    const cost = ([u, v]: number[]) => Math.hypot(x - u, y - v);
    slots.sort((a, b) => cost(a) - cost(b));
    for (const [u, v] of [[x, y], ...slots]) {
      const candidate = fitPiece(p, { ...item, position: [u, v, z] });
      const pieces = [...p.pieces, candidate];
      try {
        validate({ ...p, pieces });
      } catch {
        continue;
      }
      edit({ pieces });
      select(key);
      tool("translate");
      return;
    }
    fail(`Peça #${key}: sem posição livre na grelha de inserção.`);
  }
  const wall = mounting(p);
  function viewRoom(on: boolean) {
    draw(false);
    setRoom(on);
    setAiming(false);
    finish(false);
    face(true);
    setAngle(0);
  }
  function inspect() {
    if (!p.design) return;
    const { start, end, goal, span, power } = p.design;
    setRoom(false);
    face(goal.face === 6);
    finish(true);
    if (goal.face !== 6)
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          app.current?.inspectSpot({
            face: goal.face,
            span,
            center: start.map((v, i) => (v + end[i]) / 2) as [
              number,
              number,
              number,
            ],
            strength: power,
          }),
        ),
      );
  }
  useEffect(() => {
    if (!drawing) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") draw(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [drawing]);
  const minutes = +l.time.slice(0, 2) * 60 + +l.time.slice(3);
  const blocked = busy || moving !== null || !result;
  const warnings = result && !blocked ? validate(p) : [];
  const v = a ? mm(p, a) : null,
    r = a ? angles(a) : null;
  return (
    <>
      {solver && (
        <InverseDialog
          p={p}
          initial={lamp}
          drawn={drawn}
          close={() => openSolver(false)}
          apply={(s, goal, index) => {
            const {
              project,
              face: _,
              width,
              score,
              continuity,
              ...metrics
            } = s;
            const next = {
              ...project,
              revision: p.revision + 1,
              design: { ...metrics, goal, lamp: index },
              light: { ...project.light, spots: true },
            };
            submit(step(history, next));
            focusLamp(index);
            openSolver(false);
            viewRoom(false);
          }}
        />
      )}
      {guide && <Action p={p} close={() => setGuide(false)} />}
      <div className="workshop" hidden={sheet}>
        <section>
          <canvas aria-label="Quadro ótico" ref={canvas} />
          {drawing && (
            <DrawPanel
              p={p}
              place={(x, y) => app.current?.placement(x, y, 0)}
              cancel={() => draw(false)}
              done={(line) => {
                draw(false);
                mark(line);
                openSolver(true);
              }}
            />
          )}
          <div className="views">
            <button aria-pressed={room} onClick={() => viewRoom(true)}>
              Sala
            </button>
            <button aria-pressed={!room} onClick={() => viewRoom(false)}>
              Moldura
            </button>
          </div>
          {!room && !drawing && (
            <div className="tools">
              <button
                disabled={blocked}
                hidden={clean}
                aria-pressed={l.beams || l.spots}
                onClick={() => {
                  const on = !(l.beams || l.spots);
                  light({ beams: on, spots: on }, true);
                }}
              >
                Ver luz
              </button>
              {!clean && (
                <>
                  <button
                    aria-pressed={front}
                    onClick={() => {
                      face(true);
                      setAngle(0);
                    }}
                  >
                    Frente
                  </button>
                  <button
                    aria-pressed={!front}
                    onClick={() => {
                      face(false);
                      setAngle(angle === 20 ? -20 : 20);
                    }}
                  >
                    {!front && angle === 20 ? "Outro lado" : "Inclinar"}
                  </button>
                </>
              )}
              {!clean && (
                <button
                  disabled={blocked || lamps.length >= 8}
                  onClick={() => {
                    if (isLED) addLamp();
                    else source("LED");
                  }}
                >
                  + Módulo LED
                </button>
              )}
              {!clean && isLED && aiming !== "chain" && (
                <button
                  disabled={blocked || !p.pieces.length}
                  aria-pressed={!!aiming}
                  onClick={() => {
                    select(null);
                    setAiming(aiming ? false : "once");
                  }}
                >
                  {aiming ? "Cancelar (Esc)" : `Apontar LED ${lamp + 1}`}
                </button>
              )}
              {!clean &&
                isLED &&
                end?.type !== "prism" &&
                (!aiming || aiming === "chain") && (
                  <button
                    aria-pressed={aiming === "chain"}
                    disabled={
                      blocked ||
                      (!aiming && !p.pieces.some((x) => x.type === "mirror"))
                    }
                    onClick={() => {
                      select(null);
                      setAiming(aiming ? false : "chain");
                    }}
                  >
                    {aiming === "chain"
                      ? "Concluir percurso"
                      : end
                        ? `Refletir de #${end.id}`
                        : "Criar percurso"}
                  </button>
                )}
              {!clean && isLED && !aiming && (
                <button
                  disabled={blocked || !p.pieces.length}
                  aria-pressed={led.targetId !== undefined}
                  onClick={toggleLock}
                >
                  {led.targetId !== undefined
                    ? `Libertar #${led.targetId}`
                    : a
                      ? `Fixar em #${a.id}`
                      : "Fixar alvo"}
                </button>
              )}
              <button
                className="inspect"
                aria-pressed={clean}
                onClick={() => {
                  face(clean);
                  if (clean) app.current?.fit();
                  finish(!clean);
                }}
              >
                {clean ? "Voltar à edição" : "Resultado"}
              </button>
              {clean && (
                <button onClick={() => viewRoom(true)}>Ver sala</button>
              )}
              {!clean && (
                <>
                  <button
                    aria-pressed={mode === "translate"}
                    onClick={() => tool("translate")}
                  >
                    Mover
                  </button>
                  <button
                    aria-pressed={mode === "rotate"}
                    onClick={() => tool("rotate")}
                  >
                    Rodar
                  </button>
                  <button aria-pressed={snap} onClick={() => snapping(!snap)}>
                    1 mm / 1°
                  </button>
                  <button
                    hidden={!front}
                    aria-pressed={p.grid}
                    onClick={() => edit({ grid: !p.grid }, true)}
                  >
                    Grelha
                  </button>
                </>
              )}
            </div>
          )}
          {!room && !drawing && !clean && a && (
            <div className="fine" aria-label="Ajustar peça">
              <b>
                #{a.id} · {+(a.width * 1000).toFixed(2)} ×{" "}
                {+(a.height * 1000).toFixed(2)} mm
              </b>
              <div className="row">
                {[
                  "Esquerda",
                  "Direita",
                  "Cima",
                  "Baixo",
                  "Girar ↶",
                  "Girar ↷",
                ].map((name, i) => (
                  <button
                    key={name}
                    disabled={blocked}
                    onClick={() =>
                      turn(
                        [1, 1, 0, 0, 2, 2][i],
                        [-1, 1, -1, 1, 1, -1][i] * (snap ? 1 : 5),
                      )
                    }
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="depthAdjust">
                <button
                  aria-label="Recuar 1 mm"
                  disabled={blocked}
                  onClick={() =>
                    update({
                      position: [
                        a.position[0],
                        a.position[1],
                        a.position[2] - 0.001,
                      ],
                    })
                  }
                >
                  −
                </button>
                Z · {+(a.position[2] * 1000).toFixed(2)} mm
                <button
                  aria-label="Avançar 1 mm"
                  disabled={blocked}
                  onClick={() =>
                    update({
                      position: [
                        a.position[0],
                        a.position[1],
                        a.position[2] + 0.001,
                      ],
                    })
                  }
                >
                  +
                </button>
              </div>
              <span>
                {mode === "rotate"
                  ? "Arrasta a peça na horizontal ou vertical para rodar."
                  : "Arrasta a peça para mover. Usa Rodar para a inclinar."}{" "}
                · {snap ? 1 : 5}°
              </span>
            </div>
          )}
          {aiming && (
            <div className="aimPrompt" role="status">
              LED {lamp + 1} ·{" "}
              {aiming === "chain"
                ? end
                  ? `#${end.id} → toca no próximo espelho ou termina num prisma.`
                  : "Toca no primeiro espelho."
                : aiming === "lock" || led.targetId !== undefined
                  ? "Toca num espelho ou prisma para seguir o centro."
                  : "Toca num espelho ou prisma para apontar ao centro."}
            </div>
          )}
          <div className="status">
            {(error || moving) && (
              <div role="alert">
                {moving || error}{" "}
                {error && <button onClick={() => fail("")}>Repor</button>}
              </div>
            )}
            {room
              ? "Arrasta a moldura pela parede · 6 × 4 m"
              : blocked
                ? "A atualizar…"
                : clean
                  ? result.sources
                    ? `${l.solar ? l.time : isLED ? "LED · lente convexa" : "Manual"} · Projeção na sala`
                    : "Sem luz direta nesta hora"
                  : a
                    ? a.name
                    : `${p.pieces.length} ${p.pieces.length === 1 ? "peça" : "peças"}`}
          </div>
        </section>
        <aside>
          <header>
            <strong>Atum</strong>
            <button
              className="actionBtn"
              disabled={blocked}
              onClick={() => setGuide(true)}
            >
              Action
            </button>
          </header>
          <div className="row">
            <button
              disabled={blocked || !history.past.length}
              onClick={() => submit(step(history, "undo"), true)}
            >
              Desfazer
            </button>
            <button
              disabled={blocked || !history.future.length}
              onClick={() => submit(step(history, "redo"), true)}
            >
              Refazer
            </button>
            <button
              className="primary"
              disabled={blocked || !!error}
              onClick={() => show(true)}
            >
              Ficha
            </button>
          </div>
          {room && (
            <div className="roomCard">
              <h3>Posição na parede</h3>
              <p>
                Arrasta a moldura na sala ou indica o centro em centímetros.
              </p>
              <Field
                label="Da esquerda (cm)"
                value={(3 + wall.x) * 100}
                change={(n) =>
                  edit({ mount: clampMount(p, n / 100 - 3, wall.height) })
                }
              />
              <Field
                label="Do chão (cm)"
                value={wall.height * 100}
                change={(n) => edit({ mount: clampMount(p, wall.x, n / 100) })}
              />
              <button onClick={() => edit({ mount: { x: 0, height: 2 } })}>
                Centrar
              </button>
              <button onClick={() => viewRoom(false)}>Editar moldura</button>
              <p className="hint">
                Sala de 6 × 4,1 m · pé-direito de 4 m. Mobiliário ilustrativo,
                sem interações óticas.
              </p>
            </div>
          )}
          <div hidden={room}>
            <button
              className="solve"
              disabled={blocked || !isLED || !prismCount}
              onClick={() => {
                mark(undefined);
                setAiming(false);
                openSolver(true);
              }}
            >
              Maximizar arco-íris
            </button>
            {isLED && prismCount > 0 && p.frame && (
              <button
                className="sketchBtn"
                disabled={blocked}
                onClick={() => {
                  viewRoom(false);
                  draw(true);
                }}
              >
                Desenhar no painel
              </button>
            )}
            {!prismCount && (
              <p className="hint">
                Adiciona um prisma ou{" "}
                <button
                  className="sample"
                  onClick={() => {
                    viewRoom(false);
                    select(null);
                    submit(step(history, parse(study)));
                  }}
                >
                  abre o exemplo LED
                </button>
                .
              </p>
            )}
            {p.design && (
              <div className="designResult">
                <b>
                  {surfaceNames[p.design.goal.face]} ·{" "}
                  {(p.design.span * 100).toFixed(1)} cm
                </b>
                <button onClick={inspect}>Ver projeção</button>
              </div>
            )}
            <details className="fold">
              <summary>Dimensões da moldura</summary>
              <h3>Moldura</h3>
              <div className="dimensions pair">
                {(["width", "height"] as const).map((k) => (
                  <Field
                    key={k}
                    label={k === "width" ? "Largura (mm)" : "Altura (mm)"}
                    value={p[k] * 1000}
                    change={(n) => {
                      edit({ [k]: n / 1000 });
                    }}
                  />
                ))}
                {p.frame &&
                  (["rim", "depth"] as const).map((k) => (
                    <Field
                      key={k}
                      label={k === "rim" ? "Aro (mm)" : "Profundidade (mm)"}
                      value={p.frame![k] * 1000}
                      change={(n) =>
                        edit({ frame: { ...p.frame!, [k]: n / 1000 } })
                      }
                    />
                  ))}
              </div>
              {p.frame ? (
                <p className="hint">
                  Exterior · {+((p.width + 2 * p.frame.rim) * 1000).toFixed(2)}{" "}
                  × {+((p.height + 2 * p.frame.rim) * 1000).toFixed(2)} mm
                </p>
              ) : (
                <button
                  disabled={blocked}
                  onClick={() => {
                    face(false);
                    edit({ frame: standardFrame });
                  }}
                >
                  Adicionar aro 3D
                </button>
              )}
            </details>
            {warnings.map((w) => (
              <p className="clearance" key={w}>
                {w}
              </p>
            ))}
            {clean && (
              <p className="hint">
                Vista fixa da projeção. Volta à edição para alterar as peças.
              </p>
            )}
            <div hidden={clean}>
              <details className="fold" open>
                <summary>Adicionar peças</summary>
                <Palette
                  project={p}
                  changeProfile={(profile) =>
                    edit({
                      pieces: p.pieces.map((x) =>
                        x === installed ? fitPiece(p, { ...x, profile }) : x,
                      ),
                    })
                  }
                  installed={installed}
                  count={prismCount}
                  clear={() => select(null)}
                  blocked={blocked}
                  place={add}
                  material={(material) =>
                    edit({
                      pieces: p.pieces.map((x) =>
                        x === installed ? { ...x, material } : x,
                      ),
                    })
                  }
                />
              </details>
              <details className="fold" open={!!a || !!aiming}>
                <summary>Na moldura · {p.pieces.length}</summary>
                <div className="row parts">
                  {p.pieces.map((x) => (
                    <button
                      key={x.id}
                      aria-pressed={x.id === id}
                      onClick={() => (aiming ? target(x) : select(x.id))}
                    >
                      #{x.id} {x.name}
                    </button>
                  ))}
                </div>
                {a && v && r && (
                  <fieldset key={a.id}>
                    <details>
                      <summary>Medidas e posição</summary>
                      <Field
                        label={`#${id} Nome`}
                        value={a.name}
                        change={(name) =>
                          edit(
                            {
                              pieces: p.pieces.map((x) =>
                                x === a ? { ...a, name } : x,
                              ),
                            },
                            true,
                          )
                        }
                      />
                      <div className="pair">
                        {["X", "Y", "Z"].map((axis, i) => (
                          <div key={axis}>
                            <Field
                              label={axis + " mm"}
                              value={v[i]}
                              change={(n) => {
                                v[i] = snap ? Math.round(n) : n;
                                update({ position: metres(p, v) });
                              }}
                            />
                            <Field
                              label={["Pitch", "Yaw", "Roll"][i] + " °"}
                              value={r[i]}
                              change={(n) => {
                                r[i] = snap ? Math.round(n) : n;
                                update({ q: quaternion(r) });
                              }}
                            />
                          </div>
                        ))}
                        <div>
                          <Field
                            label={prism ? "Base mm" : "L mm"}
                            value={a.width * 1000}
                            change={(n) => update({ width: n / 1000 })}
                          />
                          <Field
                            label={prism ? "Extr. mm" : "A mm"}
                            value={a.height * 1000}
                            change={(n) => update({ height: n / 1000 })}
                          />
                        </div>
                      </div>
                      {Math.abs(r[1]) > 89.9 && (
                        <p className="hint">
                          XYZ não único perto de ±90°. Ver eixos na ficha.
                        </p>
                      )}
                      <label>
                        Material
                        <select
                          value={a.material}
                          onChange={(e) => {
                            const material = e.target
                              .value as Piece["material"];
                            update({
                              material,
                              rho:
                                material === "silver"
                                  ? 0.9
                                  : material === "acrylic"
                                    ? 0.8
                                    : a.rho,
                            });
                          }}
                        >
                          {(prism
                            ? ["H-K9L", "F2"]
                            : ["silver", "acrylic", "custom"]
                          ).map((m) => (
                            <option key={m}>{m}</option>
                          ))}
                        </select>
                      </label>
                      {!prism && (
                        <Field
                          label="Refletividade"
                          value={a.rho}
                          change={(rho) => update({ rho, material: "custom" })}
                        />
                      )}
                    </details>
                    <div className="row">
                      <button
                        disabled={blocked || (prism && prismCount >= 16)}
                        onClick={() => add({ ...a, name: a.name + " +" })}
                      >
                        Duplicar
                      </button>
                      <button
                        onClick={() =>
                          edit({ pieces: p.pieces.filter((x) => x !== a) })
                        }
                      >
                        Remover
                      </button>
                    </div>
                  </fieldset>
                )}
              </details>
            </div>
            {clean && result && (
              <div className="summaryLight">
                {prismCount > 0 && (
                  <p>
                    {result.diagnostics[7] > 0
                      ? "A luz entra no vidro."
                      : "Nenhum raio simulado entra nos prismas."}
                  </p>
                )}
                {result.energy[0] > 0 && (
                  <p>
                    Potência recebida na sala:{" "}
                    {((100 * result.diagnostics[0]) / result.energy[0]).toFixed(
                      1,
                    )}
                    %
                  </p>
                )}
              </div>
            )}
            <details className="fold" open={l.solar}>
              <summary>
                Luz · {isLED ? `LED ${lamp + 1}` : l.solar ? "Solar" : "Manual"}
              </summary>
              <h3 id="light-controls">Luz</h3>{" "}
              {!clean && (
                <button
                  disabled={blocked}
                  onClick={() => {
                    face(false);
                    finish(true);
                    if (!l.solar) source("Solar");
                    requestAnimationFrame(() =>
                      document
                        .querySelector(".workshop .day")
                        ?.scrollIntoView({ block: "nearest" }),
                    );
                  }}
                >
                  Dia solar
                </button>
              )}
              <div className="row">
                {["LED", "Solar", "Manual"].map((name) => (
                  <button
                    key={name}
                    aria-pressed={
                      name === (isLED ? "LED" : l.solar ? "Solar" : "Manual")
                    }
                    onClick={() => source(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {isLED && (
                <>
                  <strong>Módulos LED · {lamps.length}/8</strong>
                  <div className="row">
                    {lamps.map((_, i) => (
                      <button
                        key={i}
                        aria-pressed={i === lamp}
                        onClick={() => chooseLamp(i)}
                      >
                        LED {i + 1}
                      </button>
                    ))}
                  </div>
                  <div className="row">
                    <button
                      disabled={blocked || lamps.length >= 8}
                      onClick={addLamp}
                    >
                      + LED
                    </button>
                    <button
                      disabled={blocked}
                      onClick={() => {
                        if (lamps.length === 1) {
                          edit({
                            led: undefined,
                            extraLEDs: undefined,
                            light: { ...l, solar: false, count: 0 },
                          });
                        } else edit(pack(lamps.filter((_, i) => i !== lamp)));
                        focusLamp(0);
                      }}
                    >
                      Remover LED
                    </button>
                  </div>
                  <p className="hint">
                    Desliza o LED pela madeira. Para mudar de lado, arrasta-o
                    até à outra régua.
                  </p>
                  {routed && (
                    <div className="pathSummary">
                      <strong>Percurso · LED {lamp + 1}</strong>
                      <p>
                        {losses(p, led)
                          .map(({ id, power, glass }) =>
                            glass
                              ? `Prisma #${id}`
                              : `#${id} · ${+(100 * power).toFixed(2)}%`,
                          )
                          .join(" → ")}
                      </p>
                      <small>
                        Potência teórica após cada espelho, sem obstruções.{" "}
                        {end?.type === "mirror"
                          ? "Saída final para a sala (+Z)."
                          : "O prisma dispersa a luz."}
                      </small>
                      <div className="row">
                        <button
                          disabled={blocked}
                          onClick={() => {
                            setAiming(false);
                            chooseLamp(
                              lamp,
                              led.via?.length
                                ? { ...led, via: led.via.slice(0, -1) }
                                : unlock(led),
                            );
                          }}
                        >
                          Retirar último
                        </button>
                        <button
                          disabled={blocked}
                          onClick={() => {
                            setAiming(false);
                            chooseLamp(lamp, unlock(led));
                          }}
                        >
                          Libertar percurso
                        </button>
                      </div>
                    </div>
                  )}
                  <strong>Orientação · LED {lamp + 1}</strong>
                  <label>
                    Seguir alvo
                    <select
                      aria-label="Seguir alvo"
                      disabled={blocked}
                      value={led.targetId ?? ""}
                      onChange={(e) => {
                        setAiming(false);
                        chooseLamp(
                          lamp,
                          e.target.value === ""
                            ? unlock(led)
                            : {
                                ...unlock(led),
                                targetId: Number(e.target.value),
                              },
                        );
                      }}
                    >
                      <option value="">Livre</option>
                      {p.pieces.map((part) => (
                        <option key={part.id} value={part.id}>
                          #{part.id}{" "}
                          {part.type === "mirror" ? "Espelho" : "Prisma"}
                        </option>
                      ))}
                    </select>
                  </label>
                  {led.targetId !== undefined ? (
                    <p className="hint">
                      A seguir #{led.targetId} · plano{" "}
                      {+(led.pan ?? 0).toFixed(2)}° · inclinação{" "}
                      {+(led.tilt ?? 0).toFixed(2)}°. Escolhe Livre para ajustar
                      manualmente.
                    </p>
                  ) : (
                    <>
                      <div className="dimensions pair">
                        {(
                          [
                            ["pan", "No plano °", 90],
                            ["tilt", "Inclinação °", 90],
                          ] as const
                        ).map(([key, label, limit]) => (
                          <Field
                            key={key}
                            label={label}
                            value={led[key] ?? 0}
                            change={(n) =>
                              chooseLamp(lamp, {
                                ...led,
                                [key]: Math.max(-limit, Math.min(limit, n)),
                              })
                            }
                          />
                        ))}
                      </div>
                      <p className="hint">
                        No plano: +{" "}
                        {led.horizontal ? "para a direita" : "para cima"}.
                        Inclinação: + para a sala, − para o painel.
                      </p>
                    </>
                  )}
                  <div className="row">
                    <button
                      disabled={blocked || !p.pieces.length}
                      aria-pressed={!!aiming}
                      onClick={() => {
                        select(null);
                        setAiming(aiming ? false : "once");
                      }}
                    >
                      {aiming ? "Cancelar alvo" : "Escolher alvo"}
                    </button>
                    <button
                      disabled={led.targetId !== undefined}
                      onClick={() =>
                        chooseLamp(lamp, { ...led, pan: 0, tilt: 0 })
                      }
                    >
                      Repor ângulos
                    </button>
                  </div>
                  <strong>Montagem no aro</strong>
                  <div className="row">
                    {rails.map((edge) => (
                      <button
                        key={edge}
                        aria-pressed={rail(led) === edge}
                        onClick={() =>
                          chooseLamp(lamp, mount(p, led, edge, along(p, led)))
                        }
                      >
                        {edge === "left"
                          ? "Esquerda →"
                          : edge === "right"
                            ? "← Direita"
                            : railNames[edge]}
                      </button>
                    ))}
                  </div>
                  <Field
                    label={
                      led.horizontal ? "X do centro (mm)" : "Y do centro (mm)"
                    }
                    value={along(p, led) * 1000}
                    change={(n) =>
                      chooseLamp(lamp, mount(p, led, rail(led), n / 1000))
                    }
                  />
                  <strong>Lente convexa</strong>
                  <div className="dimensions pair">
                    {(
                      [
                        ["focal", "Focal + (mm)"],
                        ["gap", "LED–lente (mm)"],
                        ["diameter", "Lente Ø (mm)"],
                        ["emitter", "Emissor Ø (mm)"],

                        ["z", "Z da traseira (mm)"],
                      ] as const
                    ).map(([key, label]) => (
                      <Field
                        key={key}
                        label={label}
                        value={(led[key] ?? 0.002) * 1000}
                        change={(n) =>
                          chooseLamp(lamp, { ...led, [key]: n / 1000 })
                        }
                      />
                    ))}
                  </div>
                  <p className="hint">{description(led)}</p>
                  <button
                    disabled={blocked || led.gap === led.focal}
                    onClick={() => chooseLamp(lamp, { ...led, gap: led.focal })}
                  >
                    Colimar
                  </button>
                </>
              )}
              {l.solar && (
                <>
                  <Field
                    label="Data"
                    type="date"
                    value={l.date}
                    change={(date) => light({ date })}
                  />
                  <Field
                    label="Hora local"
                    value={l.time}
                    type="time"
                    change={(time) => light({ time })}
                  />
                  <input
                    aria-label="Minutos"
                    type="range"
                    min={0}
                    max={1439}
                    value={minutes}
                    onChange={(e) =>
                      light({ time: clock(e.target.valueAsNumber) })
                    }
                  />
                </>
              )}
              {clean && l.solar && !sheet && (
                <Day
                  key={scanKey(p)}
                  project={p}
                  blocked={blocked}
                  error={error}
                  seek={(minute, continuing, spot) => {
                    const next = {
                      ...p,
                      revision: p.revision + 1,
                      light: { ...l, time: clock(minute) },
                    };
                    submit(
                      continuing
                        ? { ...history, now: next, future: [] }
                        : step(history, next),
                    );
                    if (spot) app.current?.inspectSpot(spot);
                  }}
                />
              )}
              <div hidden={clean}>
                <div className="row">
                  <button
                    aria-pressed={l.beams}
                    onClick={() => light({ beams: !l.beams }, true)}
                  >
                    Feixes
                  </button>
                  <button
                    aria-pressed={l.spots}
                    onClick={() => light({ spots: !l.spots }, true)}
                  >
                    Manchas
                  </button>
                </div>
              </div>
            </details>
            <details className="fold">
              <summary>Simulação avançada</summary>{" "}
              {result && prismCount > 0 && (
                <p className="hint">
                  Entradas no vidro: {result.diagnostics[7]} · Saídas:{" "}
                  {result.diagnostics[8]} · Reflexões internas totais:{" "}
                  {result.diagnostics[9]} · {result.sources} raios ·{" "}
                  {p.design?.goal.quality === "fine" ? 31 : 7} bandas.
                </p>
              )}
              {Object.entries({
                ...{ count: "Raios", limit: "Interações" },
                ...(l.solar
                  ? {
                      zone: "Fuso",
                      latitude: "Latitude",
                      longitude: "Longitude",
                      bearing: "B °",
                      wx: "Janela X m",
                      wy: "Janela Y m",
                      width: "L janela m",
                      apertureHeight: "A janela m",
                    }
                  : isLED
                    ? {}
                    : { dx: "Direção X", dy: "Direção Y", dz: "Direção Z" }),
                exposure: "Exposição",
                radius: isLED ? "Raio máximo m" : "Mancha m",
              }).map(([k, label]) => (
                <Field
                  key={k}
                  label={label}
                  type={k === "date" ? "date" : undefined}
                  value={l[k as keyof Light] as string | number}
                  change={(n) =>
                    light({ [k]: n }, ["radius", "exposure"].includes(k))
                  }
                />
              ))}
              <p className="hint">
                Parede traseira Z = −100 mm. O aro bloqueia a luz. Escape
                cancela o gesto. Use 3D para ajustar Z.
              </p>
            </details>
            <details className="fold">
              <summary>Projeto e ficheiros</summary>
              <button onClick={() => leave(history)} disabled={blocked}>
                ← Laboratório
              </button>
              <button
                onClick={() => {
                  viewRoom(false);
                  select(null);
                  submit(step(history, parse(study)));
                }}
              >
                Estudo LED · 2 espelhos
              </button>{" "}
              <label>
                Abrir JSON
                <input
                  disabled={blocked}
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) {
                      wait(true);
                      try {
                        const project = parse(await file.text());
                        finish(false);
                        select(project.pieces[0]?.id ?? null);
                        submit(step(history, project));
                      } catch (e) {
                        reject(e);
                      }
                    }
                  }}
                />
              </label>
              <Field
                label="Projeto"
                value={p.name}
                change={(name) => edit({ name }, true)}
              />
              <button
                disabled={blocked}
                onClick={() => {
                  finish(false);
                  face(true);
                  select(null);
                  submit(step(history, example));
                }}
              >
                Abrir exemplo
              </button>
              <button
                disabled={blocked}
                onClick={() => {
                  face(false);
                  finish(false);
                  select(null);
                  submit(step(history, parse(triptych)));
                }}
              >
                Tríptico · Lisboa
              </button>
            </details>
          </div>
        </aside>
      </div>
      {sheet && !blocked && !error && (
        <div className="preview">
          <nav>
            <button onClick={() => show(false)}>← Editar</button>
            <button onClick={() => download(p)}>Guardar JSON</button>
            <button onClick={() => window.print()}>Imprimir / PDF</button>
          </nav>
          <Sheet project={p} result={result} warnings={validate(p)} />
        </div>
      )}
    </>
  );
}
