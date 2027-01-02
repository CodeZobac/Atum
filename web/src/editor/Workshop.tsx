import { ledInput, standardLED, description } from "./led";
import triptych from "../../../docs/triptico.json?raw";
import { Day } from "./Day";
import { scanKey } from "./daylight";
import { useEffect, useRef, useState } from "react";
import { load } from "../engine/load";
import { studio, initial, type Result } from "../render/studio";
import type { Piece, Project, Light } from "./types";
import { validate, parse, mm, angles, metres, quaternion } from "./model";
import { Palette } from "./Palette";
import { standardFrame, example, step, type History } from "./scene";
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
    [front, face] = useState(!start.now.frame),
    [clean, finish] = useState(false),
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
    led = p.led ?? standardLED,
    isLED = !!p.led?.enabled,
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
      next.frame === p.frame &&
      next.led === p.led &&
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
      grade: grade === "F2" ? 2 : grade ? 1 : 0,
      pieces: next.pieces,
      led: ledInput(next),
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
  function source(mode: string) {
    edit({
      led: { ...led, enabled: mode === "LED" },
      light: { ...l, solar: mode === "Solar" },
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
      clean,
      mode,
      snap,
      select,
      preview,
      commit: (part) => update(part),
    });
  }, [p, id, front, clean, mode, snap, result, error]);
  function add(template: Piece, cursor?: { x: number; y: number }) {
    finish(false);
    let key = 1;
    while (p.pieces.some((x) => x.id === key)) key++;
    const item = { ...template, id: key };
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
      const pieces = [...p.pieces, { ...item, position }];
      try {
        validate({ ...p, pieces });
      } catch (e) {
        fail(String(e));
        return;
      }
      edit({ pieces });
      select(key);
      tool("translate");
      return;
    }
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
        tool("translate");
        return;
      }
    fail(`Peça #${key}: sem posição livre na grelha de inserção.`);
  }
  const minutes = +l.time.slice(0, 2) * 60 + +l.time.slice(3);
  const blocked = busy || moving !== null || !result;
  const warnings = result && !blocked ? validate(p) : [];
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
            <button
              aria-pressed={front}
              onClick={() => {
                finish(false);
                face(true);
              }}
            >
              Frente
            </button>
            <button
              aria-pressed={!front && !clean}
              onClick={() => {
                finish(false);
                face(false);
                app.current?.fit();
              }}
            >
              3D
            </button>
            <button
              className="inspect"
              aria-pressed={clean}
              onClick={() => {
                face(false);
                if (clean) app.current?.fit();
                finish(!clean);
              }}
            >
              {clean ? "Voltar à edição" : "Resultado"}
            </button>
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
            {clean && (
              <>
                <button onClick={() => app.current?.roomView()}>
                  Ver sala
                </button>
                <button onClick={() => app.current?.fit()}>
                  Enquadrar moldura
                </button>
              </>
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
          <div className="status">
            {(error || moving) && (
              <div role="alert">
                {moving || error}{" "}
                {error && <button onClick={() => fail("")}>Repor</button>}
              </div>
            )}
            {blocked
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
            <small>Oficina</small>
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
          {!p.pieces.length && !clean && (
            <button
              className="exampleDay"
              disabled={blocked}
              onClick={() => {
                face(false);
                select(null);
                submit(step(history, parse(triptych)));
              }}
            >
              Experimentar Tríptico · 3 prismas
            </button>
          )}
          <button
            className="hint"
            onClick={() =>
              document
                .getElementById("light-controls")
                ?.scrollIntoView({ block: "start" })
            }
          >
            {isLED
              ? `LED · lente convexa +${+(led.focal * 1000).toFixed(3)} mm`
              : "Configurar luz"}{" "}
            ↓
          </button>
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
              Exterior · {+((p.width + 2 * p.frame.rim) * 1000).toFixed(2)} ×{" "}
              {+((p.height + 2 * p.frame.rim) * 1000).toFixed(2)} mm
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
          {warnings.map((w) => (
            <p className="clearance" key={w}>
              {w}
            </p>
          ))}
          {clean && (
            <p className="hint">
              Arrasta para rodar a vista. Ajusta a hora para comparar a luz na
              sala.
            </p>
          )}
          <div hidden={clean}>
            <Palette
              changeProfile={(profile) =>
                edit({
                  pieces: p.pieces.map((x) =>
                    x === installed ? { ...x, profile } : x,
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
            {p.pieces.length > 0 && <h3>Na moldura</h3>}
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
          <h3 id="light-controls">Luz</h3>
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
              <strong>Lente convexa</strong>
              <div className="row">
                {([1, -1] as const).map((axis) => (
                  <button
                    key={axis}
                    aria-pressed={led.axis === axis}
                    onClick={() => edit({ led: { ...led, axis } })}
                  >
                    {axis === 1 ? "Esquerda →" : "← Direita"}
                  </button>
                ))}
              </div>
              <div className="dimensions pair">
                {(
                  [
                    ["focal", "Focal + (mm)"],
                    ["gap", "LED–lente (mm)"],
                    ["diameter", "Lente Ø (mm)"],
                    ["emitter", "Emissor Ø (mm)"],
                    ["y", "Y do centro (mm)"],
                    ["z", "Z da traseira (mm)"],
                  ] as const
                ).map(([key, label]) => (
                  <Field
                    key={key}
                    label={label}
                    value={led[key] * 1000}
                    change={(n) => edit({ led: { ...led, [key]: n / 1000 } })}
                  />
                ))}
              </div>
              <p className="hint">{description(led)}</p>
              <button
                disabled={blocked || led.gap === led.focal}
                onClick={() => edit({ led: { ...led, gap: led.focal } })}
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
                onChange={(e) => light({ time: clock(e.target.valueAsNumber) })}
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
          <details>
            <summary>Simulação avançada</summary>{" "}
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
            <p className="hint">
              Parede traseira Z = −100 mm. O aro bloqueia a luz. Escape cancela
              o gesto. Use 3D para ajustar Z.
            </p>
          </details>
          <details>
            <summary>Projeto e ficheiros</summary>{" "}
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
