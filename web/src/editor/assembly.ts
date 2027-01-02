import { mounting, surfaceNames } from "./roomModel";
import { Quaternion, Vector3 } from "three";
import { mm, angles, vertices } from "./model";
import { profiles } from "./profiles";
import { modules, rail, railNames, origin, lens, direction } from "./led";
import { route } from "./path";
import { aimPoint } from "./rainbow";
import type { Project } from "./types";
export const cm = (m: number) => (m * 100).toFixed(3).replace(".", ",");
const deg = (d: number) => d.toFixed(2).replace(".", ",") + "°";
const vector = (v: Vector3) =>
  v
    .toArray()
    .map((x) => x.toFixed(4).replace(".", ","))
    .join(" / ");
export function assembly(p: Project) {
  const { width: w, height: h, frame: f } = p;
  const pos = (x: number, y: number, z: number) =>
    `X ${cm(x)}   Y ${cm(y)}   Z ${cm(z)} cm`;
  const point = (v: Vector3) => pos(v.x + w / 2, v.y + h / 2, v.z);
  const steps: { title: string; lines: string[] }[] = [];
  const add = (title: string, ...lines: string[]) =>
    steps.push({ title, lines });
  add(
    "Preparar a moldura",
    `Abertura útil: ${cm(w)} × ${cm(h)} cm. ${f ? `Aro: ${cm(f.rim)} cm. Profundidade: ${cm(f.depth)} cm.` : "Projeto sem aro definido."}`,
    ...(f
      ? [
          `Exterior: ${cm(w + 2 * f.rim)} × ${cm(h + 2 * f.rim)} cm. Para meia-esquadria a 45°: duas réguas de cada medida exterior, entre pontas longas. Confirma os cortes antes de colar.`,
          `Assenta o painel branco em Z = 0. Verifica as duas diagonais interiores: ${cm(Math.hypot(w, h))} cm.`,
        ]
      : []),
    `Material ótico: ${p.pieces.filter((x) => x.type === "mirror").length} espelho(s), ${p.pieces.filter((x) => x.type === "prism").length} prisma(s), ${p.led?.enabled ? modules(p).length : 0} LED(s) ativos.`,
  );
  add(
    "Marcar a origem",
    "Visto de frente, marca o canto interior inferior esquerdo do painel: X = Y = Z = 0. Mede X para a direita, Y para cima e Z para a sala. Não incluas o aro.",
    "Todas as posições são centros óticos, não furos. Usa suportes provisórios e mede a altura até ao centro da peça. As cotas são do modelo, arredondadas a 0,001 cm.",
  );
  if (p.led?.enabled)
    modules(p).forEach((l, i) => {
      const o = origin(w, l);
      add(
        `Fixar LED ${i + 1} · ${railNames[rail(l)]}`,
        `Marca o eixo na régua, a ${cm(l.horizontal ? o.x + w / 2 : o.y + h / 2)} cm ${l.horizontal ? "da esquerda" : "da base"} da abertura. Profundidade: ${cm(o.z)} cm.`,
        `Emissor: ${point(o)}.`,
        `Centro da lente convexa: ${point(lens(w, l))}.`,
        `Ø lente ${cm(l.diameter)} cm. Focal +${cm(l.focal)} cm. Distância LED-lente ${cm(l.gap)} cm.`,
        `Parte da perpendicular para dentro. Plano ${deg(l.pan ?? 0)} (+ para ${l.horizontal ? "a direita" : "cima"}), inclinação ${deg(l.tilt ?? 0)} (+ para a sala). Direção XYZ: ${vector(direction(l))}.`,
      );
    });
  const ids = new Set([
    ...(p.led?.enabled ? modules(p).flatMap(route) : []),
    ...p.pieces.map((x) => x.id),
  ]);
  for (const id of ids) {
    const part = p.pieces.find((x) => x.id === id);
    if (!part) continue;
    const q = new Quaternion(...part.q),
      v = vertices(part),
      m = mm(p, part),
      glass = part.type === "prism";
    add(
      `Montar #${id} · ${glass ? "Prisma" : "Espelho"}`,
      `${glass ? profiles[part.profile ?? 0].name + " · base × comprimento" : "Largura × altura"}: ${cm(part.width)} × ${cm(part.height)} cm. ${glass ? part.material : `Refletividade: ${+(part.rho * 100).toFixed(2)}%.`}`,
      `${glass ? "Centroide" : "Centro da face"}: ${pos(m[0] / 1000, m[1] / 1000, m[2] / 1000)}.`,
      `Rotações locais XYZ, por ordem: ${angles(part).map(deg).join(" / ")}. ${glass ? "Vértice" : "Face refletora"} (+Z): ${vector(new Vector3(0, 0, 1).applyQuaternion(q))}.`,
      `Eixo +Y da peça: ${vector(new Vector3(0, 1, 0).applyQuaternion(q))}. Do ponto mais recuado ao mais avançado: Z ${cm(Math.min(...v.map((x) => x.z)))} a ${cm(Math.max(...v.map((x) => x.z)))} cm.`,
      ...v.map(
        (a, i) => `${glass ? "Vértice" : "Canto"} ${i + 1}: ${point(a)}`,
      ),
    );
  }
  if (p.led?.enabled)
    modules(p).forEach((l, i) => {
      const ids = route(l);
      const last = p.pieces.find((x) => x.id === ids.at(-1));
      add(
        `Alinhar o percurso · LED ${i + 1}`,
        ids.length
          ? `Testa uma etapa de cada vez: LED ${i + 1} > ${ids.map((id) => "#" + id).join(" > ")}.`
          : "Sem alvo fixo. Verifica o eixo do feixe com um cartão mate.",
        ...(l.sweet && ids.length > 2
          ? [
              (() => {
                const mirror = p.pieces.find((x) => x.id === ids.at(-2))!;
                const hit = new Vector3(
                  l.sweet[3] * mirror.width,
                  l.sweet[4] * mirror.height,
                  0,
                )
                  .applyQuaternion(new Quaternion(...mirror.q))
                  .add(new Vector3(...mirror.position));
                return `Incidência no espelho #${mirror.id}: ${point(hit)}.`;
              })(),
            ]
          : []),
        ...(l.sweet && last?.type === "prism"
          ? [
              `Ponto de mira no interior do prisma #${last.id}: ${point(aimPoint(last, l.sweet))}. Mantém o prisma fixo.`,
            ]
          : []),
      );
    });
  const wall = mounting(p);
  add(
    "Pendurar na parede",
    `Centro da moldura: ${cm(wall.x + 3)} cm da esquerda e ${cm(wall.height)} cm do chão. Confirma o nível e as fixações para o peso e a parede reais.`,
  );
  if (p.design) {
    const d = p.design;
    add(
      `Verificar projeção · ${surfaceNames[d.goal.face]}`,
      `LED ${d.lamp + 1} · ${d.goal.quality === "fine" ? 31 : 7} bandas · extensão prevista ${cm(d.span)} cm · ${d.goal.line ? "erro nos extremos" : "diferença de comprimento"} ${cm(d.error)} cm.`,
      `Estabilidade simulada: ${(100 * d.stability).toFixed(1)}% para testes separados de ±0,25° e ±0,5 mm em cada peça do percurso. Não é uma tolerância de fabrico garantida.`,
      ...[d.start, d.end].map(
        (v, i) =>
          `Extremo ${i + 1} (da esquerda da sala / chão / parede do quadro): ${cm(v[0] + wall.x + 3)} / ${cm(v[1] + wall.height)} / ${cm(v[2] + 0.1)} cm.`,
      ),
    );
  }
  add(
    "Verificar antes da fixação final",
    "Liga um LED de cada vez a baixa potência. Usa um cartão mate, não olhes diretamente para o feixe ou reflexos. Confirma o percurso antes de apertar os suportes.",
    "Desliga a alimentação antes de ajustar. Verifica a fixação, as folgas, a cablagem e a dissipação térmica com os componentes reais. O modelo não especifica furos, espessuras dos suportes nem tolerâncias de fabrico.",
  );
  return steps;
}
