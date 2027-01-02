import { modules, rail, railNames, origin } from "./led";
import { profiles } from "./profiles";
import { Quaternion, Vector3 } from "three";
import type { Project, Piece } from "./types";
import type { Result } from "../render/studio";
import { vertices, angles, mm } from "./model";
import "./sheet.css";

function fmt(n: number, places = 1) {
  const s = n.toFixed(places);
  return (Number(s) === 0 ? (0).toFixed(places) : s).replace(".", ",");
}
const length = (m: number) => fmt(1000 * m);
const vector = (v: number[]) => v.map((x) => fmt(x, 6)).join("; ");
const material = {
  silver: "Vidro prateado",
  acrylic: "Acrílico",
  custom: "Personalizado",
  "H-K9L": "H-K9L",
  F2: "F2",
};
function axes(p: Piece) {
  const q = new Quaternion(...p.q).normalize();
  return [
    new Vector3(1, 0, 0),
    new Vector3(0, 1, 0),
    new Vector3(0, 0, p.type === "mirror" ? 1 : -1),
  ].map((v) => v.applyQuaternion(q));
}

// Draw the projected unit vector at a fixed symbol size. End-on axes use dot/cross notation.
function Arrow({
  x,
  y,
  v,
  side,
  color,
}: {
  x: number;
  y: number;
  v: Vector3;
  side: boolean;
  color: string;
}) {
  const dx = side ? v.z : v.x,
    dy = -v.y;
  if (Math.hypot(dx, dy) < 1e-6)
    return (
      <g transform={`translate(${x} ${y})`} stroke={color} strokeWidth="1.6">
        <circle r="5" fill="white" />
        {(side ? -v.x : v.z) > 0 ? (
          <circle r="1.6" fill={color} />
        ) : (
          <path d="M-3 -3L3 3M-3 3L3 -3" />
        )}
      </g>
    );
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`}
    >
      <path d="M0 0H21" stroke={color} strokeWidth="2" />
      <path d="M23 0 L14 -4 V4Z" fill={color} />
    </g>
  );
}

type Group = { project: Project; pieces: Piece[] };
function Drawing({
  project,
  pieces,
  side = false,
}: Group & { side?: boolean }) {
  const { width, height } = project;
  const depth = Math.max(
    project.frame?.depth ?? 0,
    ...pieces.flatMap((p) => vertices(p).map((v) => v.z)),
  );
  const span = side ? depth : width,
    size = side ? 300 : 430;
  const scale = Math.min((size - 155) / span, 244 / height);
  const w = span * scale,
    h = height * scale,
    x0 = 54 + (size - 155 - w) / 2,
    y0 = 180 + h / 2;
  function xy(v: Vector3) {
    return {
      x: x0 + (side ? v.z : v.x + width / 2) * scale,
      y: y0 - (v.y + height / 2) * scale,
    };
  }
  const title = side ? "Lateral · de −X" : "Frente · de +Z";
  const items = pieces
    .map((p) => ({
      p,
      ...xy(new Vector3(...p.position)),
      nodes: vertices(p).map(xy),
    }))
    .sort((a, b) => a.y - b.y);
  const edge = size - 67;
  return (
    <svg viewBox={`0 0 ${size} 368`} width={size} role="img" aria-label={title}>
      <text x="12" y="20" fontWeight="bold">
        {title}
      </text>
      <g transform={`translate(${x0} ${y0})`} fill="none" stroke="#526675">
        {side ? (
          <>
            {project.frame && (
              <rect
                y={-h}
                width={project.frame.depth * scale}
                height={h}
                fill="#b87a38"
                fillOpacity=".1"
                strokeDasharray="4 2"
              />
            )}
            <path d={`M0 0V${-h}`} strokeWidth="3" />
          </>
        ) : (
          <rect y={-h} width={w} height={h} />
        )}
        <path
          d={`M-9 0H${w + 29}m-6 -4l6 4-6 4M0 9V${-h - 21}m-4 6l4 -6 4 6`}
        />
        <path
          d={`M0 12V26M${w} 12V26M0 21H${w}M-12 0H-26M-12 ${-h}H-26M-21 0V${-h}`}
          stroke="#72818a"
        />
        <circle r="3" fill="#122d3c" />
      </g>
      <g textAnchor="middle">
        <text x={x0 + w / 2} y={y0 + 39}>
          {side ? "Z máx. " : ""}
          {length(span)} mm
        </text>
        <text transform={`translate(${x0 - 28} 180) rotate(-90)`}>
          {length(height)} mm
        </text>
        <text x={x0 - 9} y={y0 + 15}>
          O
        </text>
        <text x={x0 + 16} y={y0 - h - 15}>
          +Y
        </text>
        <text x={x0 + w + 20} y={y0 + 16}>
          {side ? "+Z" : "+X"}
        </text>
      </g>
      {items.map(({ p, nodes, x, y }, i) => {
        const prism = p.type === "prism",
          [, up, n] = axes(p);
        const points = (...indices: number[]) =>
          indices.map((k) => `${nodes[k].x},${nodes[k].y}`).join(" ");
        const labelY =
          items.length === 1 ? 180 : 95 + (i * 170) / (items.length - 1);
        return (
          <g key={p.id}>
            <g
              fill="#167585"
              fillOpacity=".09"
              stroke="#136979"
              strokeWidth="1.5"
              strokeLinejoin="round"
            >
              {prism ? (
                <>
                  <polygon points={points(0, 1, 2)} />
                  <polygon points={points(3, 4, 5)} />
                  <polygon
                    points={points(0, 1, 4, 3)}
                    strokeDasharray="4 2"
                    stroke="#ad470b"
                    strokeWidth="2.3"
                  />
                  <polyline
                    points={points(2, 5)}
                    stroke="#693fa0"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <polygon points={points(0, 1, 2, 3)} />
              )}
            </g>
            <path
              d={`M${x} ${y}L${edge - 8} ${labelY}h6`}
              stroke="#546578"
              strokeDasharray="2 2"
              fill="none"
            />
            <text x={edge} y={labelY + 4} fontWeight="bold">
              #{p.id}
            </text>
            <circle cx={x} cy={y} r="2.8" />
            {prism && (
              <Arrow {...nodes[2]} side={side} v={up} color="#693fa0" />
            )}
            <Arrow x={x} y={y} side={side} v={n} color="#ad470b" />
          </g>
        );
      })}
    </svg>
  );
}

function Parts({ project, pieces }: Group) {
  return (
    <>
      <div className="at-draw">
        <Drawing project={project} pieces={pieces} />
        <Drawing project={project} pieces={pieces} side />
      </div>
      <p>
        <b>O</b> · Canto inferior esquerdo da frente. +X à direita, +Y acima, +Z
        para a divisão. Z = 0 na traseira; parede a −100 mm.{" "}
        {project.frame
          ? `Aro ${length(project.frame.rim)} × ${length(project.frame.depth)} mm (largura × profundidade). Exterior ${length(project.width + 2 * project.frame.rim)} × ${length(project.height + 2 * project.frame.rim)} mm.`
          : "Sem aro."}
      </p>
      <p>
        <b className="at-face">Seta ocre</b> · Normal da frente refletora (+Z
        local) ou da base tracejada do prisma (−Z local).{" "}
        <b className="at-ridge">Violeta</b> · Aresta do vértice e extrusão (+Y
        local). Círculo com ponto: para o leitor; com cruz: para longe.
      </p>
      <div className="at-rule">
        Cotas de montagem · {pieces.length} nesta folha /{" "}
        {project.pieces.length} no total
      </div>
      <table>
        <thead>
          <tr>
            <th style={{ width: "21%" }}>ID · Peça / material</th>
            <th style={{ width: "17%" }}>
              Dimensões
              <br />
              mm
            </th>
            <th style={{ width: "12%" }}>
              X / Y / Z<br />
              mm
            </th>
            <th style={{ width: "14%" }}>
              Pitch / Yaw
              <br />
              Roll · °
            </th>
            <th>
              Eixos locais no quadro (X; Y; Z)
              <br />N = normal da face
            </th>
          </tr>
        </thead>
        <tbody>
          {pieces.map((p) => {
            const mirror = p.type === "mirror",
              rot = angles(p);
            return (
              <tr key={p.id}>
                <td>
                  <b>
                    #{p.id} · {p.name}
                  </b>
                  <br />
                  {mirror ? "Espelho" : "Prisma"} · {material[p.material]}
                  {!mirror && (
                    <>
                      <br />
                      {profiles[p.profile ?? 0].angles}
                    </>
                  )}
                  {mirror && (
                    <>
                      <br />ρ = {fmt(p.rho, 4)}
                    </>
                  )}
                </td>
                <td>
                  {mirror ? "Larg. × altura" : "Base × extr."}
                  <br />
                  {length(p.width)} × {length(p.height)}
                  <br />
                  <b>{mirror ? "Frente +Z" : "Base −Z"}</b>
                </td>
                <td>
                  {mm(project, p).map((v, i) => (
                    <div key={i}>
                      {"XYZ"[i]} {fmt(v)}
                    </div>
                  ))}
                </td>
                <td>
                  {rot.map((v, i) => (
                    <div key={i}>
                      {"XYZ"[i]} {fmt(v, 2)}°
                      {i === 1 && Math.abs(v) >= 89.9 ? " *" : ""}
                    </div>
                  ))}
                </td>
                <td>
                  {axes(p).map((a, i) => (
                    <div className="at-axis" key={i}>
                      {"XYN"[i]} {vector(a.toArray())}
                    </div>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!pieces.length && <p>Quadro sem peças.</p>}
      <p>
        Medir até ao centro da face refletora ou ao centroide do prisma. X e Y
        são projeções, não furos; Z é o afastamento desse ponto, não a espessura
        do suporte. Esquema sem escala — usar cotas.
      </p>
      <p>
        Euler intrínsecos XYZ, mão direita. * Perto de Y = ±90° a leitura é
        instável e, no limite, não única. Seguir os eixos; conservar o
        quaternion XYZW do JSON. Leitura de 0,1 mm e 0,01°, sem garantia de
        precisão.
      </p>
    </>
  );
}

const states: Record<string, string> = {
  Night: "Noite",
  "Sun behind window": "Sol atrás da janela",
  Daylight: "Luz direta",
  "Zero samples": "Sem amostras",
};
function Lighting({ project, result }: { project: Project; result: Result }) {
  const led = project.led?.enabled ? project.led : null,
    l = project.light,
    { sun, energy, diagnostics } = result;
  const power = (n: number) =>
    Number(n.toPrecision(6)).toString().replace(".", ",");
  const losses = [
    "Dorso",
    "Absorção",
    "Corte",
    "Profundidade",
    "Orçamento",
    "Aresta",
  ];
  return (
    <>
      <div className="at-rule">
        Fonte{" "}
        {led
          ? "LED · lente convexa"
          : sun
            ? "solar · " + states[sun.state]
            : "manual · luz branca"}
      </div>
      {led ? (
        modules(project).map((led, i) => (
          <p key={i}>
            #{i + 1} · {railNames[rail(led)]} · X{" "}
            {length(origin(project.width, led).x)} · Y {length(led.y)} · Z{" "}
            {length(led.z)} · emissor Ø{length(led.emitter)} · lente Ø
            {length(led.diameter)} · focal +{length(led.focal)} · distância{" "}
            {length(led.gap)} mm · plano {fmt(led.pan ?? 0, 2)}° · inclinação{" "}
            {fmt(led.tilt ?? 0, 2)}°
            {led.targetId !== undefined
              ? ` · alvo #${[led.targetId, ...(led.via ?? [])].join(" → #")}`
              : ""}
          </p>
        ))
      ) : (
        <>
          <p>
            <b>
              {l.date} · {l.time} · {l.zone} {sun && `(UTC${sun.offset})`}
            </b>
            <br />
            Latitude {l.latitude}° · Longitude {l.longitude}° · Orientação da
            parede B (+Z) {l.bearing}° a partir do norte, sentido horário.
            {!sun &&
              " Dados solares guardados no projeto, inativos nesta simulação."}
          </p>
          <p>
            {sun
              ? `Azimute ${fmt(sun.azimuth, 2)}° · Altura ${fmt(sun.altitude, 2)}° · ${sun.instant}`
              : "Fonte manual centrada em (0; 0; 2) m."}
            <br />
            Direção de propagação: (
            {vector(sun?.direction ?? [l.dx, l.dy, l.dz])}).
          </p>
          <p>
            Janela{!sun ? " (inativa)" : ""}: {length(l.width)} ×{" "}
            {length(l.apertureHeight)} mm · centro ({length(l.wx)};{" "}
            {length(l.wy)}; 4000,0) mm face ao centro do quadro.
          </p>
        </>
      )}
      <div className="at-rule">Traçado · contrato v9</div>
      <p>
        {l.count} raios pedidos · {result.sources} emitidos · limite {l.limit} ·{" "}
        {result.count} segmentos · {result.hits} impactos · {result.reflections}{" "}
        reflexões
      </p>
      <p>
        Potência relativa ·{" "}
        {led
          ? "uma unidade por módulo LED"
          : sun
            ? "ponderada pela área projetada da janela"
            : "uma unidade por raio emitido"}
        . Não corresponde a iluminância medida.
      </p>
      <p>
        <b>
          Emitida {power(energy[0])} · Recebida {power(diagnostics[0])} · Perdas
          e truncamentos{" "}
          {power(diagnostics.slice(1, 7).reduce((a, b) => a + b, 0))}
        </b>
      </p>
      {[
        ["−X", "+X", "Piso −Y", "Teto +Y", "Fundo / painel −Z", "Janela +Z"],
        losses,
      ].map((labels, i) => (
        <div className="at-ledger" key={i}>
          {labels.map((name, k) => (
            <div key={name}>
              <b>{name}</b>
              <br />
              {power((i ? diagnostics : energy)[k + 1])}
            </div>
          ))}
        </div>
      ))}
      <div className="at-rule">Referência do projeto · atum.project.v1</div>
      <p>
        Motor em metros (x, y, z), centro do quadro na origem. Largura W e
        altura H em metros. Oficina em milímetros (X, Y, Z) desde O.
      </p>
      <p>
        X = 1000(x + W/2) · Y = 1000(y + H/2) · Z = 1000z
        <br />x = X/1000 − W/2 · y = Y/1000 − H/2 · z = Z/1000
      </p>
      <p>
        Visualização: feixes {l.beams ? "sim" : "não"} · manchas{" "}
        {l.spots ? "sim" : "não"} · raio {length(l.radius)} mm · exposição{" "}
        {l.exposure} · grelha {project.grid ? "sim" : "não"}
      </p>
    </>
  );
}

export function Sheet({
  project,
  result,
  warnings,
}: {
  project: Project;
  result: Result;
  warnings: string[];
}) {
  const perPage = 3;
  const sets = Math.max(1, Math.ceil(project.pieces.length / perPage));
  const compact =
    project.pieces.length <= 2 &&
    !warnings.length &&
    modules(project).length <= 1;
  const pages = compact
    ? 1
    : sets + 1 + Math.ceil(Math.max(0, warnings.length - 3) / 14);
  return (
    <div className="at-sheet" lang="pt-PT">
      {Array.from({ length: pages }, (_, i) => {
        const start = i === sets ? 0 : 3 + 14 * (i - sets - 1);
        return (
          <div className={compact ? "at-paper compact" : "at-paper"} key={i}>
            <div className="at-header">
              <span>ATUM &nbsp; / &nbsp; Ficha de montagem</span>
              <span>
                Rev. {project.revision} &nbsp; · &nbsp; Folha {i + 1} / {pages}
              </span>
            </div>
            <div className="at-title">
              <b>{project.name}</b>
              <span>
                {length(project.width)} × {length(project.height)} mm
              </span>
            </div>
            {i < sets ? (
              <Parts
                project={project}
                pieces={project.pieces.slice(i * perPage, (i + 1) * perPage)}
              />
            ) : (
              <>
                {i === sets && <Lighting project={project} result={result} />}
                <div className="at-rule">
                  Inspeção · {warnings.length} avisos
                </div>
                {warnings
                  .slice(start, start + (i === sets ? 3 : 14))
                  .map((w, k) => (
                    <p key={k}>
                      {start + k + 1}. {w}
                    </p>
                  ))}
                {!warnings.length && (
                  <p>
                    Sem avisos geométricos. Confirmar folgas e espessuras reais
                    antes de fixar.
                  </p>
                )}
              </>
            )}
            {compact && <Lighting project={project} result={result} />}
            <div className="at-foot">
              <b>Risco de encandeamento.</b> Verificar o percurso solar antes de
              instalar. Esta ficha descreve a geometria ótica; não é um molde de
              perfuração nem certifica ferragens, fixação ou segurança da
              instalação.
            </div>
          </div>
        );
      })}
    </div>
  );
}
