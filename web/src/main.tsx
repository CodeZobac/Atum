import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { load } from "./engine/load";
import { initial, studio, presets, type Result } from "./render/studio";
import "./style.css";
function App() {
  const [result, report] = useState<Result | null>(null);
  const [p, set] = useState(initial),
    [error, fail] = useState(""),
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
    k: keyof typeof p,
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
        <output>{p[k].toFixed(step < 1 ? 2 : 0)}</output>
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
          <small>Beam studio &nbsp; / &nbsp; Reflection</small>
        </header>
        <div className="absolute left-7 bottom-6 pointer-events-none">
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
              {error}
            </p>
          )}
        </div>
      </section>
      <aside className="bg-[#111921] border-l border-slate-700/50 px-7 py-5">
        <div className="flex justify-between items-center">
          <h2 className="text-xl">Scene</h2>
          <button
            onClick={() => {
              set({ ...initial });
              app.current?.reset();
            }}
          >
            ↺ Reset
          </button>
        </div>
        <fieldset disabled={!ready}>
          <h3>Load scene</h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(presets).map(([name, value]) => (
              <button key={name} onClick={() => set({ ...value })}>
                {name}
              </button>
            ))}
          </div>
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
          {slider("limit", "Bounces", 16, 1, 0)}
          {slider("count", "Rays", 2000, 1, 0)}
          <h3>Propagation</h3>
          {slider("dx", "X", 2, 0.01)}
          {slider("dy", "Y", 2, 0.01)}
          {slider("dz", "Z", 2, 0.01)}
          <h3>Mirror 1 · m</h3>
          {slider("x", "X", 1, 0.01)}
          {slider("y", "Y", 1, 0.01)}
          {slider("z", "Z", 2, 0.01, 0)}
          <h3>Rotation · °</h3>
          {slider("rx", "X", 180, 1)}
          {slider("ry", "Y", 180, 1)}
          {slider("rz", "Z", 180, 1)}
        </fieldset>
      </aside>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
