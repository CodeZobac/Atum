import { fitPiece } from "./model";
import { profiles, type Profile } from "./profiles";
import { useRef, useState } from "react";
import { piece } from "./scene";
import type { Piece, Project } from "./types";
const stock = [
  ["Mini", 25, 40],
  ["Clássico", 50, 100],
  ["Longo", 35, 160],
  ["Espelho", 80, 100],
] as const;
type Glass = "H-K9L" | "F2";
type Props = {
  project: Project;
  installed?: Piece;
  count: number;
  clear: () => void;
  blocked: boolean;
  changeProfile: (p: Profile) => void;
  material: (value: Glass) => void;
  place: (item: Piece, cursor?: { x: number; y: number }) => void;
};
function Icon({ index }: { index: number }) {
  const [_, side, length] = stock[index];
  const h = length / 4 + 8,
    w = side / 3 + 6;
  return (
    <svg
      viewBox="-28 -30 56 60"
      aria-hidden="true"
      width="52"
      height="58"
      fill="currentColor"
      fillOpacity=".16"
      stroke="currentColor"
      strokeLinejoin="round"
    >
      <g transform={`rotate(28) translate(${-w / 2} ${-h / 2})`}>
        <path d={`M0 0h${w}v${h}H0Z`} />
        {index === 3 ? (
          <path d="M8 15l9 -8M11 19l12 -11" />
        ) : (
          <>
            <path d={`M0 0L${w * 0.64} -8L${w} 0Z`} fillOpacity=".52" />
            <path
              d={`M${w} 0l${-w * 0.36} -8v${h}L${w} ${h}Z`}
              fillOpacity=".35"
            />
          </>
        )}
      </g>
    </svg>
  );
}
export function Palette({
  project,
  installed,
  count,
  clear,
  blocked,
  material,
  place,
  changeProfile,
}: Props) {
  const [preferred, choose] = useState<Glass>("H-K9L");
  const [chosen, pick] = useState<Profile>(0);
  const profile = installed ? (installed.profile ?? 0) : chosen;
  const selected = installed?.material ?? preferred;
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const [ghost, move] = useState<{
    x: number;
    y: number;
    index: number;
  } | null>(null);
  const dragged = useRef(false);
  return (
    <>
      <h3>
        {installed ? `Prisma #${installed.id}` : "Novo prisma"} · {count}/16
      </h3>
      {installed && (
        <button className="newGlass" onClick={clear}>
          + Preparar outro prisma
        </button>
      )}
      <div className="pair glass">
        {(["H-K9L", "F2"] as const).map((g, i) => (
          <button
            key={g}
            disabled={blocked}
            aria-pressed={selected === g}
            onClick={() => {
              choose(g);
              if (installed && selected !== g) material(g);
            }}
          >
            <b>{g}</b>
            <span>{i ? "Mais dispersão" : "Cores mais juntas"}</span>
          </button>
        ))}
      </div>
      <h3>Secção do prisma</h3>
      <div className="profiles">
        {profiles.map(({ name, angles, apex, rise }, i) => (
          <button
            key={name}
            aria-pressed={i === profile}
            disabled={blocked}
            onClick={() => {
              pick(i as Profile);
              if (installed && profile !== i) changeProfile(i as Profile);
            }}
          >
            <svg viewBox="0 0 64 40" aria-hidden="true">
              <path
                d={`M12 38 L${32 + 40 * apex} ${38 - 40 * rise} L52 38Z`}
                fill="currentColor"
                fillOpacity=".24"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
            {name}
            <span>{angles}</span>
          </button>
        ))}
      </div>
      <h3>Peças</h3>
      <p className="hint">
        Arrasta ou toca para inserir. As medidas ajustam-se à moldura.
      </p>
      <div className="catalog" data-glass={selected}>
        {stock.map(([name, w, h], index) => {
          const prism = index !== 3;
          const item = fitPiece(project, {
            ...piece(0, prism),
            ...(prism ? { profile } : {}),
            name: prism ? "Prisma " + name : name,
            width: w / 1000,
            height: h / 1000,
            position: [0, 0, prism ? w / 1500 : 0.03],
            material: prism ? (selected === "F2" ? "F2" : "H-K9L") : "silver",
          });
          return (
            <button
              key={name}
              disabled={blocked || (prism && count >= 16)}
              aria-label={prism ? `Prisma ${name}` : "+ Espelho"}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return;
                dragged.current = false;
                start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const s = start.current;
                if (
                  s?.id !== e.pointerId ||
                  Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6
                )
                  return;
                dragged.current = true;
                move({ x: e.clientX, y: e.clientY, index });
              }}
              onLostPointerCapture={() => {
                start.current = null;
                move(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape" && start.current)
                  e.currentTarget.releasePointerCapture(start.current.id);
              }}
              onPointerUp={(e) => {
                if (start.current?.id !== e.pointerId) return;
                start.current = null;
                move(null);
                if (
                  dragged.current &&
                  document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.matches(".workshop canvas")
                )
                  place(item, { x: e.clientX, y: e.clientY });
              }}
              onClick={(e) => {
                if (!e.detail || !dragged.current) place(item);
              }}
            >
              <Icon index={index} />
              <b>{name}</b>
              <span>
                {+(item.width * 1000).toFixed(2)} ×{" "}
                {+(item.height * 1000).toFixed(2)} mm
              </span>
            </button>
          );
        })}
      </div>
      {ghost && (
        <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>
          <Icon index={ghost.index} />
        </div>
      )}
      <p className="hint">
        {installed
          ? "O vidro e a secção alteram a seleção. Arrasta outra peça para a adicionar."
          : "Prismas · base × comprimento."}
      </p>
    </>
  );
}
