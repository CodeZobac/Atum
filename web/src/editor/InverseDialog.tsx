import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Solution } from "./inverse";
import { surface, surfaceNames, type Goal } from "./roomModel";
import { modules } from "./led";
import { searchPath } from "./prismSearch";
import type { Project, Vec } from "./types";
const cm = (v: number) => (100 * v).toFixed(1).replace(".", ",") + " cm";
const pct = (v: number) => Math.round(v * 100) + "%";
export const defaultGoal: Goal = {
  face: 6,
  length: 0.3,
  mode: "balanced",
  quality: "fast",
  move: true,
  shift: true,
  mirrors: true,
  led: false,
};
function Plan({
  p,
  goal,
  solution,
  draw,
}: {
  p: Project;
  goal: Goal;
  solution?: Solution;
  draw?: (line: [Vec, Vec]) => void;
}) {
  const { width: w, height: h, toWorld, toScreen } = surface(p, goal.face);
  const [draft, set] = useState<[Vec, Vec]>();
  const from = useRef<Vec | null>(null);
  const ends = solution
    ? [solution.start, solution.end, ...(goal.line ?? [])].map(toScreen)
    : [];
  const min = (i: number) => Math.min(...ends.map((a) => a[i])),
    max = (i: number) => Math.max(...ends.map((a) => a[i]));
  const span = solution
    ? Math.max(0.06, max(0) - min(0), max(1) - min(1)) * 1.45
    : Math.max(w, h);
  const zoom = solution && span < Math.min(w, h);
  const box = zoom
    ? `${(min(0) + max(0) - span) / 2} ${(min(1) + max(1) - span) / 2} ${span} ${span}`
    : `0 0 ${w} ${h}`;
  const unit = (zoom ? span : Math.max(w, h)) / 440;
  function coord(e: PointerEvent<SVGSVGElement>) {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      e.currentTarget.getScreenCTM()!.inverse(),
    );
    return toWorld(
      Math.min(w, Math.max(0, pt.x)),
      Math.min(h, Math.max(0, pt.y)),
    );
  }
  const target = draft ?? goal.line;
  function line([a, b]: [Vec, Vec], found = false) {
    const [x, y] = toScreen(a),
      [u, v] = toScreen(b);
    return (
      <g>
        <line
          x1={x}
          y1={y}
          x2={u}
          y2={v}
          stroke={found ? "url(#bands)" : "#174f54"}
          strokeWidth={unit * (found ? 8 : 2)}
          strokeDasharray={found ? undefined : `${5 * unit} ${3 * unit}`}
          strokeLinecap="round"
        />
        {!found &&
          [a, b].map((q, i) => (
            <circle
              key={i}
              cx={toScreen(q)[0]}
              cy={toScreen(q)[1]}
              r={unit * 4}
              fill="#165f62"
            />
          ))}
      </g>
    );
  }
  return (
    <div className="targetMap">
      <div>
        <b>{surfaceNames[goal.face]}</b>
        <span>
          {cm(w)} × {cm(h)}
        </span>
      </div>
      <svg
        aria-label="Desenhar segmento de luz"
        style={{ cursor: draw ? "crosshair" : "default" }}
        viewBox={box}
        onPointerDown={(e) => {
          if (!draw || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const q = coord(e);
          from.current = q;
          set([q, q]);
        }}
        onPointerMove={(e) => {
          if (from.current && e.isPrimary) set([from.current, coord(e)]);
        }}
        onPointerCancel={() => {
          set(undefined);
          from.current = null;
        }}
        onPointerUp={(e) => {
          if (!from.current || !e.isPrimary) return;
          const a = from.current,
            b = coord(e);
          set(undefined);
          from.current = null;
          if (Math.hypot(...a.map((x, i) => x - b[i])) > 0.003) draw?.([a, b]);
        }}
      >
        <defs>
          <pattern
            id="draftGrid"
            patternUnits="userSpaceOnUse"
            width={w / 16}
            height={h / 12}
          >
            <path
              d={`M0 ${h / 12}V0H${w / 16}`}
              fill="none"
              stroke="#ccd9d6"
              strokeWidth={unit}
            />
          </pattern>
          <linearGradient
            id="bands"
            gradientUnits="userSpaceOnUse"
            x1={solution ? toScreen(solution.start)[0] : 0}
            y1={solution ? toScreen(solution.start)[1] : 0}
            x2={solution ? toScreen(solution.end)[0] : w}
            y2={solution ? toScreen(solution.end)[1] : h}
          >
            {[
              "#824ecd",
              "#4186db",
              "#35bdb2",
              "#7db65d",
              "#f6c642",
              "#ef7e38",
              "#cb4338",
            ].map((c, i) => (
              <stop key={c} offset={i / 6} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
        <rect width={w} height={h} fill="#fdfdf9" />
        <rect
          width={w}
          height={h}
          fill="url(#draftGrid)"
          stroke="#809d9a"
          strokeWidth={unit * 1.5}
        />
        {goal.face === 4 && (
          <rect
            x={toScreen([0, 0, 0])[0] - p.width / 2}
            y={toScreen([0, 0, 0])[1] - p.height / 2}
            width={p.width}
            height={p.height}
            fill="#c79a64"
            opacity=".6"
          />
        )}
        {goal.face === 6 &&
          p.pieces.map((part) => {
            const [x, y] = toScreen(part.position);
            return (
              <g key={part.id}>
                <circle cx={x} cy={y} r={unit * 5} fill="#839e99" />
                <text
                  x={x + unit * 8}
                  y={y}
                  fontSize={unit * 10}
                  fill="#405c55"
                >
                  #{part.id}
                </text>
              </g>
            );
          })}
        {solution && line([solution.start, solution.end], true)}
        {target && line(target)}
        {!target && !solution && (
          <text
            x={w / 2}
            y={h / 2}
            textAnchor="middle"
            fill="#496765"
            fontSize={unit * 12}
          >
            Arrasta para desenhar o arco-íris
          </text>
        )}
      </svg>
      <small>
        {solution
          ? "Detalhe da previsão · alvo a tracejado"
          : goal.face === 6 || goal.face === 4
            ? "Vista frontal · origem em baixo à esquerda"
            : goal.face < 2
              ? "Da moldura (esquerda) à parede oposta (direita)"
              : goal.face < 4
                ? "Planta · parede da moldura em baixo"
                : "Vista da parede oposta · X cresce para a direita"}
      </small>
    </div>
  );
}
export function InverseDialog({
  p,
  initial,
  drawn,
  close,
  apply,
}: {
  p: Project;
  initial: number;
  drawn?: [Vec, Vec];
  close: () => void;
  apply: (s: Solution, g: Goal, lamp: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    worker = useRef<Worker | null>(null);
  const [lamp, focus] = useState(initial),
    [goal, set] = useState<Goal>(
      drawn
        ? {
            ...defaultGoal,
            line: drawn,
            length: Math.hypot(...drawn[0].map((x, i) => x - drawn[1][i])),
          }
        : (p.design?.goal ?? { ...defaultGoal, face: p.frame ? 6 : 1 }),
    ),
    [progress, report] = useState<number | null>(null),
    [msg, note] = useState(""),
    [results, show] = useState<Solution[]>([]),
    [index, select] = useState(0);
  const list = modules(p),
    path = searchPath(p, list[lamp]),
    s = results[index];
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    report(null);
  }
  useEffect(() => {
    dialog.current!.showModal();
    return () => worker.current?.terminate();
  }, []);
  function change(patch: Partial<Goal>) {
    set({ ...goal, ...patch });
    show([]);
    select(0);
    note("");
  }
  function run() {
    stop();
    report(0);
    note("");
    show([]);
    select(0);
    const w = new Worker(new URL("./inverse.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.current = w;
    w.onmessage = ({ data }) => {
      if (w !== worker.current) return;
      if (data.progress !== undefined) {
        report(data.progress);
        return;
      }
      stop();
      if (data.error) note(data.error);
      else if (!data.solutions?.length)
        note(
          `Nenhuma solução com bandas separadas nesta superfície (${data.tried} testes). Experimenta uma parede mais distante ou permite ajustar o prisma.`,
        );
      else show(data.solutions);
    };
    w.onerror = () => {
      stop();
      note("A pesquisa falhou. O projeto não foi alterado.");
    };
    w.postMessage({ p, lamp, goal });
  }
  const busy = progress !== null;
  return (
    <dialog
      className="inverse"
      ref={dialog}
      aria-labelledby="invTitle"
      onCancel={close}
    >
      <header>
        <div>
          <small>ATUM &nbsp; / &nbsp; DESENHO ÓTICO INVERSO</small>
          <h2 id="invTitle">
            {s ? "Comparar projeções" : "Maximizar arco-íris"}
          </h2>
        </div>
        <button aria-label="Fechar otimizador" onClick={close}>
          ×
        </button>
      </header>
      <div className="invBody">
        <div>
          <Plan
            key={goal.face}
            p={p}
            goal={goal}
            solution={s}
            draw={
              busy || s
                ? undefined
                : (line) =>
                    change({
                      line,
                      length: Math.hypot(
                        ...line[0].map((v, i) => v - line[1][i]),
                      ),
                    })
            }
          />
          {goal.line && (
            <p>
              Segmento pedido: {cm(goal.length)}{" "}
              {!s && !busy && (
                <button onClick={() => change({ line: undefined })}>
                  Limpar linha
                </button>
              )}
            </p>
          )}
          {s ? (
            <p>
              {goal.line ? "Erro nos extremos" : "Diferença de comprimento"}:{" "}
              <b>{cm(s.error)}</b> · largura estimada: {cm(s.width)}.{" "}
              {s.error > 0.02 ? "Aproximação, não coincidência exata." : ""}
            </p>
          ) : (
            <p>
              Desenha uma linha na superfície ou indica apenas o comprimento
              desejado. O resultado depende da luz que chega ao destino.
            </p>
          )}
          <small>
            Os móveis dão escala à sala. Não bloqueiam raios no modelo ótico.
          </small>
        </div>
        {s ? (
          <div>
            <h3>Escolhe uma solução</h3>
            {results.map((r, i) => (
              <button
                className="variant"
                key={i}
                aria-pressed={index === i}
                onClick={() => select(i)}
              >
                <b>
                  {i + 1} · {cm(r.span)}
                </b>{" "}
                · erro {cm(r.error)}
                <br />
                Potência útil {pct(r.power)} · estabilidade {pct(r.stability)}
                <br />
                Continuidade {pct(r.continuity)}
              </button>
            ))}
            <p>
              Estabilidade estimada com desvios de ±0,25° e ±0,5 mm em cada peça
              do percurso. A projeção da cena completa pode incluir outros LEDs.
            </p>
          </div>
        ) : (
          <fieldset disabled={busy}>
            <label>
              Fonte
              <select
                value={lamp}
                onChange={(e) => {
                  focus(+e.target.value);
                  change({});
                }}
              >
                {list.map((_, i) => (
                  <option key={i} value={i}>
                    LED {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Superfície
              <select
                aria-label="Superfície"
                value={goal.face}
                onChange={(e) =>
                  change({ face: +e.target.value, line: undefined })
                }
              >
                {[6, 0, 1, 4, 5, 3, 2].map((i) => (
                  <option key={i} disabled={i === 6 && !p.frame} value={i}>
                    {surfaceNames[i]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Objetivo
              <select
                value={goal.mode}
                onChange={(e) =>
                  change({ mode: e.target.value as Goal["mode"] })
                }
              >
                <option value="balanced">Equilibrado</option>
                <option value="long">Mais comprido</option>
                <option value="colour">Cores mais definidas</option>
                <option value="bright">Mais luminoso</option>
              </select>
            </label>
            <label>
              Comprimento (cm)
              <input
                type="number"
                min={0.3}
                max={800}
                step="any"
                disabled={!!goal.line}
                value={+(goal.length * 100).toFixed(2)}
                onChange={(e) =>
                  change({ length: Math.min(8, +e.target.value / 100) })
                }
              />
            </label>
            <label>
              Precisão
              <select
                aria-label="Precisão"
                value={goal.quality}
                onChange={(e) =>
                  change({ quality: e.target.value as Goal["quality"] })
                }
              >
                <option value="fast">Rápida · 7 bandas</option>
                <option value="fine">Fabrico · 31 bandas</option>
              </select>
            </label>
            <h3>Ajustes permitidos</h3>
            {(
              [
                ["move", "Rodar prisma"],
                ["shift", "Deslocar prisma"],
                ["mirrors", "Orientar espelhos"],
                ["led", "Mover LED no aro"],
              ] as const
            ).map(([k, label]) => (
              <label className="tick" key={k}>
                <input
                  type="checkbox"
                  checked={goal[k]}
                  onChange={() => change({ [k]: !goal[k] })}
                />
                {label}
              </label>
            ))}
            {!path && (
              <p role="alert">
                Fixa este LED num prisma ou termina o percurso num prisma antes
                de procurar.
              </p>
            )}
          </fieldset>
        )}
      </div>
      <footer>
        {msg && <p role="status">{msg}</p>}
        {busy ? (
          <>
            <progress value={progress} max={1} />
            <button onClick={stop}>
              Cancelar · {Math.round(progress * 100)}%
            </button>
          </>
        ) : s ? (
          <>
            <button
              onClick={() => {
                show([]);
                select(0);
              }}
            >
              Ajustar objetivo
            </button>
            <button className="go" onClick={() => apply(s, goal, lamp)}>
              Aplicar solução
            </button>
          </>
        ) : (
          <button
            disabled={!path || goal.length < 0.003 || !p.light.count}
            className="go"
            onClick={run}
          >
            Encontrar soluções
          </button>
        )}
      </footer>
    </dialog>
  );
}
