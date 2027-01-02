import { useState, useEffect, useRef } from "react";
import { modules } from "./led";
import { searchPath, type Choice } from "./prismSearch";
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
  apply: (a?: Choice) => void;
  look: () => void;
}) {
  const path = searchPath(p, modules(p)[lamp]);
  const [move, allow] = useState(true);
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
        choice?: Choice;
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
    w.postMessage({ p, lamp, move });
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
      {modules(p)[lamp].sweet && <p>✓ Mira otimizada</p>}
      {path ? (
        <p>
          LED {lamp + 1} · Prisma #{path.at(-1)!.id}
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input
              style={{ width: "auto" }}
              type="checkbox"
              checked={move}
              disabled={progress !== null}
              onChange={(e) => allow(e.target.checked)}
            />
            Permitir mover o prisma
          </label>
          {move
            ? "Rotação e deslocação até 1 cm, sem alterar dimensões."
            : path.length > 1
              ? "Prisma fixo. Só os espelhos rodam."
              : "Sem espelhos para ajustar."}
        </p>
      ) : (
        <p>
          Fixa o LED num prisma ou termina o percurso de espelhos num prisma.
        </p>
      )}
      {progress === null ? (
        <button
          disabled={blocked || !path || (!move && path.length === 1)}
          onClick={scan}
        >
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
