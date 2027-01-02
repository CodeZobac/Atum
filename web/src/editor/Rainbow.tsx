import { useState, useEffect, useRef } from "react";
import { modules } from "./led";
import { targetGeometry, type Aim } from "./rainbow";
import type { Project } from "./types";
import type { Result } from "../render/studio";
import { faces } from "./daylight";
import { resolved, type Measurement } from "./spectrum";
const mm = (x: number) => (x * 1000).toFixed(1).replace(".", ",");
export function Rainbow({
  p,
  lamp,
  result,
  blocked,
  apply,
  look,
}: {
  p: Project;
  lamp: number;
  result: Result;
  blocked: boolean;
  apply: (a?: Aim) => void;
  look: () => void;
}) {
  const path = targetGeometry(p, modules(p)[lamp]);
  const d = result.diagnostics,
    m = result.spectrum;
  const [progress, set] = useState<number | null>(null),
    [msg, note] = useState("");
  const worker = useRef<Worker | null>(null);
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    set(null);
  }
  useEffect(() => {
    stop();
    note("");
    return () => worker.current?.terminate();
  }, [p, lamp]);
  function scan() {
    stop();
    note("");
    set(0);
    const w = new Worker(new URL("./rainbow.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.current = w;
    w.onmessage = ({
      data,
    }: {
      data: {
        progress?: number;
        choice?: Aim;
        error?: string;
        best?: Measurement;
        tried: number;
      };
    }) => {
      if (worker.current !== w) return;
      if (data.progress !== undefined) {
        set(data.progress);
        return;
      }
      stop();
      if (data.error) {
        note(data.error);
        return;
      }
      if (data.choice) {
        apply(data.choice);
      } else
        note(
          `Sem melhoria válida nas ${data.tried} orientações testadas. Mantivemos as peças.`,
        );
    };
    w.onerror = () => {
      stop();
      note("Não foi possível testar os ângulos.");
    };
    w.postMessage({ p, lamp });
  }
  return (
    <div className="rainbowTool">
      <strong>Dispersão · cena</strong>
      <p role="status">
        {!result.sources
          ? "Sem raios ativos."
          : !d[7]
            ? "O feixe não entrou no vidro."
            : !d[8]
              ? "Sem saída do vidro."
              : !m
                ? "Sem separação RGB mensurável na mesma superfície."
                : `${resolved(m) ? "Bandas separadas" : "Bandas sobrepostas"} · ${m.face === 6 ? "Painel branco" : faces[m.face]} · azul a vermelho: ${mm(m.span)} mm · largura estimada: ${mm(m.width)} mm.`}
      </p>
      <small>
        {d[9]} reflexões internas totais
        {d[10] > 0 ? " · limite de raios atingido" : ""}
      </small>
      {modules(p)[lamp].sweet && <p>✓ Mira otimizada · prisma fixo</p>}
      {path ? (
        <p>
          LED {lamp + 1} · Prisma #{path.at(-1)!.id} fixo. Só os espelhos rodam.
        </p>
      ) : (
        <p>Em Criar percurso, escolhe os espelhos e termina num prisma.</p>
      )}
      {progress === null ? (
        <button disabled={blocked || !path} onClick={scan}>
          Maximizar arco-íris
        </button>
      ) : (
        <button onClick={stop}>Cancelar · {Math.round(progress * 100)}%</button>
      )}
      {modules(p)[lamp].sweet && (
        <button disabled={blocked || progress !== null} onClick={() => apply()}>
          Voltar ao centro
        </button>
      )}
      {m && m.face !== 6 && <button onClick={look}>Ver projeção</button>}
      {msg && <p>{msg}</p>}
    </div>
  );
}
