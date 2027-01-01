import { Workshop } from "./editor/Workshop";
import { example, fromLab, type History } from "./editor/scene";
import { validate } from "./editor/model";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { load } from "./engine/load";
import {
  initial,
  studio,
  presets,
  solarPresets,
  type Result,
} from "./render/studio";
import "./style.css";
function Spectrum({ result: r }: { result: Result }) {
  const d = r.diagnostics;
  const lost = d[3] + d[4] + d[5] + d[6];
  return (
    <>
      <div className="font-mono text-xs leading-5 text-slate-300">
        Entry {d[7]} · Exit {d[8]} · TIR {d[9]}
        <br />
        Budget {d[10]} · Edge {d[11]} · Abs. {d[2].toFixed(4)}
        <div className={lost ? "text-amber-200" : ""}>
          Truncated {r.energy[0] ? ((100 * lost) / r.energy[0]).toFixed(4) : 0}%
          · {r.cutoffs + r.limits + d[10] + d[11]} paths
        </div>
      </div>
      {r.sources === 1 ? (
        <>
          <h3>Strongest exit · {r.grade === 1 ? "H-K9L" : "F2"}</h3>
          <table className="w-full text-right text-xs font-mono leading-5">
            <thead>
              <tr>
                <th className="text-left">Band</th>
                <th>Deviation</th>
                <th>Power</th>
              </tr>
            </thead>
            <tbody>
              {[380, 450, 490, 530, 580, 620, 700].map((nm, i) => (
                <tr key={nm}>
                  <td className="text-left">
                    <span
                      style={{
                        color: [
                          "#c18aff",
                          "#669aff",
                          "#61efef",
                          "#79e481",
                          "#ffed64",
                          "#ff9741",
                          "#ff6464",
                        ][i],
                      }}
                    >
                      ●{" "}
                    </span>
                    {nm} nm
                  </td>
                  <td>
                    {d[14 + i * 2] ? d[13 + i * 2].toFixed(3) + "°" : "—"}
                  </td>
                  <td>{d[14 + i * 2] ? d[14 + i * 2].toPrecision(4) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="text-xs text-slate-400">
          Select one ray for spectral diagnostics.
        </p>
      )}
    </>
  );
}
function App() {
  const [p, set] = useState(initial),
    [editing, edit] = useState(false),
    [history, save] = useState<History>({ past: [], now: example, future: [] });
  const [copy, message] = useState("");
  if (editing)
    return (
      <Workshop
        start={history}
        leave={(h) => {
          save(h);
          edit(false);
        }}
      />
    );
  return (
    <Lab
      p={p}
      set={set}
      open={() => edit(true)}
      copy={copy}
      transfer={() => {
        try {
          const now = fromLab(p);
          validate(now);
          save({ past: [...history.past, history.now], now, future: [] });
          message("");
          edit(true);
        } catch (e) {
          message(String(e));
        }
      }}
    />
  );
}
function Lab({
  p,
  set,
  open,
  copy,
  transfer,
}: {
  p: typeof initial;
  set: (value: typeof initial) => void;
  open: () => void;
  copy: string;
  transfer: () => void;
}) {
  const [result, report] = useState<Result | null>(null);
  const [error, fail] = useState(""),
    [ready, loaded] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    app = useRef<ReturnType<typeof studio> | null>(null);
  useEffect(() => {
    let live = true;
    load()
      .then((m) => {
        if (live) {
          app.current = studio(canvas.current!, m, fail, report);
          loaded(true);
        }
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
      app.current?.dispose();
      app.current = null;
    };
  }, []);
  useEffect(() => {
    app.current?.change(p);
  }, [p, ready]);
  function slider(
    k: {
      [K in keyof typeof p]: (typeof p)[K] extends number ? K : never;
    }[keyof typeof p],
    label: string,
    max: number,
    step: number,
    min = -max,
  ) {
    return (
      <label key={k}>
        <span>{label}</span>
        <input
          id={k}
          type="range"
          min={min}
          max={max}
          step={step}
          value={p[k]}
          onChange={(e) => set({ ...p, [k]: e.target.valueAsNumber })}
        />
        <output>{p[k].toFixed(step < 0.01 ? 3 : step < 1 ? 2 : 0)}</output>
      </label>
    );
  }
  return (
    <main className="grid md:grid-cols-[1fr_320px] min-h-screen">
      <section className="relative min-h-[52vh]">
        <canvas
          aria-label="3D beam viewport"
          className="absolute w-full h-full"
          ref={canvas}
        />
        <header className="absolute top-6 left-7 pointer-events-none">
          <h1 className="text-2xl tracking-[.22em] font-semibold">ATUM</h1>
          <small>
            Beam studio &nbsp; / &nbsp;{" "}
            {result?.sun
              ? result.sun.state
              : result?.grade
                ? "Dispersion"
                : "Reflection"}
          </small>
        </header>
        <div className="absolute right-5 bottom-4 text-right pointer-events-none px-2 bg-[#09131bcc] rounded">
          {result && (
            <div
              className="mb-3 max-w-[min(440px,72vw)] text-sm font-mono"
              aria-live="polite"
            >
              <div>
                Sources {result.sources} · Segments {result.count} · Reflections{" "}
                {result.reflections}
              </div>
              <small>
                Wall {result.walls} · Back {result.backs} · Cutoff{" "}
                {result.cutoffs} · Limit {result.limits}
              </small>
              {result.intensities.length > 0 && (
                <p className="text-sky-200">
                  Intensity ·{" "}
                  {result.intensities.map((x) => x.toFixed(5)).join(" → ")}
                </p>
              )}
            </div>
          )}
          <small>
            {ready ? "Drag to orbit · Scroll to zoom" : "Loading optics…"}
          </small>
          {error && (
            <p role="alert" className="text-rose-300">
              {error} · Showing last valid trace.
            </p>
          )}
        </div>
      </section>
      <aside className="md:h-screen overflow-y-auto bg-[#111921] border-l border-slate-700/50 px-7 py-5">
        <div className="flex justify-between items-center">
          <h2 className="text-xl">Scene</h2>
          <button className="text-amber-200" onClick={open}>
            Quadro
          </button>
          <button
            onClick={() => {
              set({ ...(p.solar ? solarPresets["Window only"] : initial) });
              app.current?.reset();
            }}
          >
            ↺ Reset
          </button>
        </div>
        <fieldset disabled={!ready}>
          <div className="flex gap-2 mt-3">
            {["Manual", "Solar"].map((name, i) => (
              <button
                key={name}
                aria-pressed={p.solar === !!i}
                className="flex-1"
                onClick={() => {
                  app.current?.reset();
                  set({ ...(i ? solarPresets["Window only"] : initial) });
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <h3>Load scene</h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(p.solar ? solarPresets : presets).map(
              ([name, value]) => (
                <button
                  key={name}
                  onClick={() => {
                    app.current?.reset();
                    set({ ...value });
                  }}
                >
                  {name}
                </button>
              ),
            )}
          </div>
          <h3>Display · illustrative</h3>
          <div className="flex gap-2 display-controls">
            {(["beams", "spots"] as const).map((k) => (
              <button
                key={k}
                id={k}
                aria-pressed={p[k]}
                onClick={() => set({ ...p, [k]: !p[k] })}
              >
                {p[k] ? "✓ " : ""}
                {k === "beams" ? "Beams" : "Projections"}
              </button>
            ))}
            {p.solar && (
              <button onClick={() => app.current?.focus()}>Inspect</button>
            )}
          </div>
          {slider("exposure", "Exposure", 10, 0.05, 0.05)}
          {slider("radius", "Spot m", 0.25, 0.001, 0.005)}
          {p.solar && (
            <>
              <h3>Local sunlight</h3>
              {(
                [
                  "date",
                  "time",
                  "zone",
                  "latitude",
                  "longitude",
                  "bearing",
                ] as const
              ).map((k, i) => (
                <label key={k} className="field">
                  {
                    [
                      "Date",
                      "Time",
                      "IANA zone",
                      "Latitude",
                      "Longitude E",
                      "B · degrees",
                    ][i]
                  }
                  <input
                    id={k}
                    type={i < 2 ? k : i === 2 ? "text" : "number"}
                    step={i > 2 ? "any" : undefined}
                    value={p[k]}
                    onChange={(e) => set({ ...p, [k]: e.target.value })}
                  />
                </label>
              ))}
              <div className="flex gap-2">
                {["N", "E", "S", "W"].map((name, i) => (
                  <button
                    key={name}
                    onClick={() => set({ ...p, bearing: String(i * 90) })}
                  >
                    {name}
                  </button>
                ))}
                <button
                  title="Convert opposite normal"
                  onClick={() =>
                    set({
                      ...p,
                      bearing: String((Number(p.bearing) + 180) % 360),
                    })
                  }
                >
                  +180°
                </button>
              </div>
              <p className="hint">
                B: board +Z / window outward, clockwise from true north. Use
                +180° for the opposite normal.
              </p>
              {result?.sun && (
                <div className="readout">
                  {result.sun.state} · UTC{result.sun.offset}
                  <br />
                  {result.sun.instant.replace(".000", "")}
                  <br />
                  Az {result.sun.azimuth.toFixed(3)}° · Alt{" "}
                  {result.sun.altitude.toFixed(3)}°
                </div>
              )}
              <h3>Window · m</h3>
              {slider("wx", "X", 2.99, 0.01)}
              {slider("wy", "Y", 1.99, 0.01)}
              {slider("width", "Width", 5.99, 0.001, 0.001)}
              {slider("apertureHeight", "Height", 3.99, 0.001, 0.001)}
              <p className="hint">
                Input only. Returning rays stop at the wall. Power is projected
                area, not lux.
              </p>
            </>
          )}
          {result && (
            <>
              <h3>Received · {result.hits} hits</h3>
              <div className="readout grid grid-cols-2">
                {["−X", "+X", "Floor", "Ceiling", "−Z", "+Z"].map((face, i) => (
                  <span key={face}>
                    {face} {result.energy[i + 1].toPrecision(3)}
                  </span>
                ))}
              </div>
              <p className="hint">
                Emitted {result.energy[0].toPrecision(4)} · Absorbed{" "}
                {result.diagnostics[2].toPrecision(3)} · Omitted{" "}
                {result.energy[0]
                  ? (
                      (100 *
                        result.diagnostics
                          .slice(3, 7)
                          .reduce((a, b) => a + b, 0)) /
                      result.energy[0]
                    ).toFixed(4)
                  : 0}
                % (threshold, depth, budget, edges)
              </p>
            </>
          )}
          {p.grade > 0 && (
            <>
              <h3>Glass · illustrative spectrum</h3>
              <select
                id="grade"
                aria-label="Material"
                className="w-full bg-slate-800 p-2 mb-2"
                value={p.grade}
                onChange={(e) => set({ ...p, grade: Number(e.target.value) })}
              >
                <option value={1}>CDGM H-K9L</option>
                <option value={2}>SCHOTT F2</option>
              </select>
              {result && !!result.grade && <Spectrum result={result} />}
              <h3>Prism · m / °</h3>
              {slider("yaw", "Yaw", 180, 1)}
              {slider("px", "X", 3, 0.01)}
              {slider("py", "Y", 2, 0.01)}
              {slider("pz", "Z", 4, 0.01, 0)}
              {slider("side", "Side", 3, 0.01, 0.05)}
              {slider("height", "Depth", 3, 0.01, 0.05)}
            </>
          )}
          {slider("limit", p.grade ? "Events" : "Bounces", 16, 1, 0)}
          {slider("count", "Rays", 2000, 1, 0)}
          {!!p.grade && (
            <p className="text-xs text-slate-400">
              Events include transmissions. Threshold 0.0001 · 64 legs per ray.
              Exposure affects display only.
            </p>
          )}
          {!p.windowOnly && (!p.grade || !!p.relay) && (
            <>
              <h3>Reflectivity {p.pair ? "· both mirrors" : ""}</h3>
              <select
                id="rho"
                aria-label="Reflectivity"
                className="w-full bg-slate-800 p-2 mb-2"
                value={p.rho}
                onChange={(e) => set({ ...p, rho: Number(e.target.value) })}
              >
                <option value={0.9}>Silvered glass · 90%</option>
                <option value={0.8}>Acrylic · 80%</option>
                <option value={1}>Perfect · 100%</option>
                <option value={0}>Absorber · 0%</option>
              </select>
            </>
          )}
          {!p.solar && (
            <>
              <h3>Propagation</h3>
              {slider("dx", "X", 2, 0.01)}
              {slider("dy", "Y", 2, 0.01)}
              {slider("dz", "Z", 2, 0.01)}
            </>
          )}
          {!p.windowOnly && (!p.grade || !!p.relay) && (
            <>
              <h3>Mirror 1 · m</h3>
              {slider("x", "X", 1, 0.01)}
              {slider("y", "Y", 1, 0.01)}
              {slider("z", "Z", 2, 0.01, 0)}
              <h3>Rotation · °</h3>
              {slider("rx", "X", 180, 1)}
              {slider("ry", "Y", 180, 1)}
              {slider("rz", "Z", 180, 1)}
            </>
          )}{" "}
          <button className="mt-4" onClick={transfer}>
            Copiar para quadro
          </button>
          {copy && <p className="hint">{copy}</p>}
        </fieldset>
      </aside>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
