import { useEffect, useRef, useState } from "react";
import { load } from "../engine/load";
import { studio, initial, type Result } from "../render/studio";
import type { Piece, Project, Light } from "./types";
import { validate, parse, mm, angles, metres, quaternion } from "./model";
import { piece, step, type History } from "./scene";
import { Sheet } from "./Sheet";
import "./workshop.css";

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
    [front, face] = useState(true),
    [mode, tool] = useState<"translate" | "rotate">("translate"),
    [snap, snapping] = useState(false),
    [moving, preview] = useState<string | null>(null),
    [error, fail] = useState(""),
    [result, report] = useState<Result | null>(null),
    [busy, wait] = useState(true),
    [sheet, show] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    app = useRef<ReturnType<typeof studio> | null>(null),
    pending = useRef<History | null>(start);
  const p = history.now,
    l = p.light,
    a = p.pieces.find((x) => x.id === id),
    prism = a?.type === "prism",
    has = p.pieces.some((x) => x.type === "prism");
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
    if (historyMove && result && next.pieces === p.pieces) {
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
      grade: grade === "F2" ? 2 : grade ? 1 : 0,
      pieces: next.pieces,
    });
  }
  function edit(changes: Partial<Project>, display = false) {
    const next = { ...p, ...changes, revision: p.revision + 1 };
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
      pieces: p.pieces.map((x) => (x.id === id ? { ...x, ...part } : x)),
    });
  }
  function light(change: Partial<Light>, display = false) {
    edit({ light: { ...l, ...change } }, display);
  }
  useEffect(() => {
    if (!result) return;
    app.current?.configure({
      project: p,
      id,
      front,
      mode,
      snap,
      select,
      preview,
      commit: (part) => update(part),
    });
  }, [p, id, front, mode, snap, result, error]);
  function add(glass: boolean, copy?: Piece) {
    let key = 1;
    while (p.pieces.some((x) => x.id === key)) key++;
    const item = copy
      ? { ...copy, id: key, name: copy.name + " +" }
      : piece(key, glass);
    // Search the board on a coarse lattice; a duplicate keeps its mounting depth.
    for (let y = 0; y <= 20; y++)
      for (let x = 0; x <= 20; x++) {
        const candidate: Piece = {
          ...item,
          position: [
            ((((x + 10) % 21) - 10) * p.width) / 20,
            ((((y + 10) % 21) - 10) * p.height) / 20,
            item.position[2],
          ],
        };
        const pieces = [...p.pieces, candidate];
        try {
          validate({ ...p, pieces });
        } catch {
          continue;
        }
        edit({ pieces });
        select(key);
        return;
      }
    fail(`Peça #${key}: sem posição livre na grelha de inserção.`);
  }
  const minutes = +l.time.slice(0, 2) * 60 + +l.time.slice(3);
  const blocked = busy || moving !== null || !result;
  const v = a ? mm(p, a) : null,
    r = a ? angles(a) : null;
  return (
    <>
      <div className="workshop" hidden={sheet}>
        <section>
          <canvas aria-label="Quadro ótico" ref={canvas} />
          <div className="tools">
            <button onClick={() => leave(history)} disabled={blocked}>
              ← Laboratório
            </button>
            <button aria-pressed={front} onClick={() => face(true)}>
              Frente
            </button>
            <button aria-pressed={!front} onClick={() => face(false)}>
              3D
            </button>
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
              aria-pressed={p.grid}
              onClick={() => edit({ grid: !p.grid }, true)}
            >
              Grelha
            </button>
          </div>
          <div className="status">
            {(error || moving) && (
              <div role="alert">
                {moving || error}{" "}
                {error && <button onClick={() => fail("")}>Repor</button>}
              </div>
            )}
            {blocked
              ? "Projeção por atualizar"
              : `${result.sun?.state ?? "Manual"} · ${result.sources} raios · ${result.hits} impactos · potência ${result.energy[0].toPrecision(4)}`}
            <br />
            {Math.round(p.width * 1000)} × {Math.round(p.height * 1000)} mm ·
            origem inferior esquerda · +X → +Y ↑ +Z sala{" "}
            {a && ` · #${a.id} ${a.name}`}
          </div>
        </section>
        <aside>
          <small>ATUM / QUADRO · R{p.revision}</small>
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
          <div className="pair">
            {(["width", "height"] as const).map((k) => (
              <Field
                key={k}
                label={k === "width" ? "L mm" : "A mm"}
                value={p[k] * 1000}
                change={(n) => edit({ [k]: n / 1000 })}
              />
            ))}
          </div>
          <h3>Peças · {p.pieces.length}</h3>
          <div className="row">
            <button onClick={() => add(false)}>+ Espelho</button>
            <button
              disabled={has}
              title="Máximo de um prisma"
              onClick={() => add(true)}
            >
              + Prisma
            </button>
            {has && <small>1/1 prisma</small>}
          </div>
          <div className="row parts">
            {p.pieces.map((x) => (
              <button
                key={x.id}
                aria-pressed={x.id === id}
                onClick={() => select(x.id)}
              >
                #{x.id} {x.name}
              </button>
            ))}
          </div>
          {a && v && r && (
            <fieldset key={a.id}>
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
                    label={prism ? "Lado mm" : "L mm"}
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
                    const material = e.target.value as Piece["material"];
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
              <div className="row">
                <button disabled={prism} onClick={() => add(false, a)}>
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
          <h3>Iluminação</h3>
          <div className="row">
            {["Manual", "Solar"].map((name, i) => (
              <button
                key={name}
                aria-pressed={l.solar === !!i}
                onClick={() => light({ solar: !!i })}
              >
                {name}
              </button>
            ))}
          </div>
          {l.solar && (
            <>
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
                onChange={(e) => light({ time: clock(e.target.valueAsNumber) })}
              />
            </>
          )}
          {Object.entries({
            ...{ count: "Raios", limit: "Interações" },
            ...(l.solar
              ? {
                  date: "Data",
                  zone: "Fuso",
                  latitude: "Latitude",
                  longitude: "Longitude",
                  bearing: "B °",
                  wx: "Janela X m",
                  wy: "Janela Y m",
                  width: "L janela m",
                  apertureHeight: "A janela m",
                }
              : { dx: "Direção X", dy: "Direção Y", dz: "Direção Z" }),
            exposure: "Exposição",
            radius: "Mancha m",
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
          <p className="hint">
            Parede traseira Z = −100 mm. Quadro não ótico. Escape cancela o
            gesto. Use 3D para ajustar Z.
          </p>
          {result &&
            !blocked &&
            validate(p).map((w) => (
              <p className="hint" key={w}>
                {w}
              </p>
            ))}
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
