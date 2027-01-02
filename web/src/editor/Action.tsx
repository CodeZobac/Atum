import { useEffect, useRef, useState } from "react";
import type { Project } from "./types";
import { assembly } from "./assembly";
export function Action({ p, close }: { p: Project; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    [saving, set] = useState(false),
    [error, fail] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  async function save() {
    set(true);
    fail(false);
    try {
      const data = await new Promise<Uint8Array>((resolve, reject) => {
        const w = new Worker(new URL("./pdf.worker.ts", import.meta.url), {
          type: "module",
        });
        w.onmessage = (e) => {
          w.terminate();
          if (e.data.error) reject();
          else resolve(e.data.bytes);
        };
        w.onerror = () => {
          w.terminate();
          reject();
        };
        w.postMessage(p);
      });
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(data)], { type: "application/pdf" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `Atum-montagem-r${p.revision}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      fail(true);
    } finally {
      set(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="assembly"
      aria-labelledby="guideTitle"
      onCancel={close}
      onClick={(e) => {
        if (
          e.target === ref.current &&
          e.clientX < ref.current.getBoundingClientRect().left
        )
          close();
      }}
    >
      <header>
        <div>
          <small>ATUM · REV. {p.revision} · CM</small>
          <h2 id="guideTitle">Guia de montagem</h2>
        </div>
        <button onClick={close} aria-label="Fechar guia">
          ×
        </button>
      </header>
      <div className="guideBody">
        <h3>{p.name}</h3>
        {assembly(p).map((step, i) => (
          <article key={i}>
            <label>
              <input type="checkbox" /> {i + 1}. {step.title}
            </label>
            {step.lines.map((line, j) => (
              <p key={j}>{line}</p>
            ))}
          </article>
        ))}
      </div>
      <footer>
        {error && <p role="alert">Não foi possível gerar o PDF.</p>}
        <button disabled={saving} onClick={save}>
          {saving ? "A preparar…" : "Descarregar PDF"}
        </button>
      </footer>
    </dialog>
  );
}
