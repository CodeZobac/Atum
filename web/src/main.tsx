import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { load } from "./engine/load";
import { initial, studio } from "./render/studio";
import "./style.css";
function App() {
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
          app.current = studio(canvas.current!, m, fail);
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
          <small>Beam studio &nbsp; / &nbsp; Synthetic</small>
        </header>
        <div className="absolute left-7 bottom-6 pointer-events-none">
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
      <aside className="bg-[#111921] border-l border-slate-700/50 px-7 py-8">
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
          <h3>Test object</h3>
          <div className="flex gap-2 mb-4">
            {[1, 2].map((type) => (
              <button
                key={type}
                className="flex-1"
                aria-pressed={type === p.type}
                onClick={() => set({ ...p, type })}
              >
                <span style={{ color: type === 1 ? "#ff5e59" : "#50caff" }}>
                  ●
                </span>{" "}
                Type {type}
              </button>
            ))}
          </div>
          {slider("count", "Rays", 2000, 1, 0)}
          <h3>Propagation</h3>
          {slider("dx", "X", 2, 0.01)}
          {slider("dy", "Y", 2, 0.01)}
          {slider("dz", "Z", 2, 0.01)}
          <h3>Position · m</h3>
          {slider("x", "X", 1, 0.01)}
          {slider("y", "Y", 1, 0.01)}
          {slider("z", "Z", 1, 0.01)}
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
