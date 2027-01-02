import {
  PDFDocument,
  StandardFonts,
  rgb,
  pushGraphicsState,
  popGraphicsState,
  rectangle,
  clip,
  endPath,
} from "pdf-lib";
import {
  layout,
  mmToPt as u,
  tileWidth as W,
  tileHeight as H,
  stepX,
  stepY,
  overlap,
} from "./tiles";
import { vertices } from "./model";
import { modules, origin, lens } from "./led";
import type { Project } from "./types";
type Pt = [number, number];
function hull(points: Pt[]) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  function chain(list: Pt[]) {
    const stack: Pt[] = [];
    for (const c of list) {
      while (stack.length >= 2) {
        const a = stack.at(-2)!,
          b = stack.at(-1)!;
        if ((b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0]))
          break;
        stack.pop();
      }
      stack.push(c);
    }
    return stack.slice(0, -1);
  }
  return [...chain(sorted), ...chain(sorted.reverse())];
}
export async function templatePdf(p: Project) {
  const doc = await PDFDocument.create(),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { cols, rows, w, h, rim, padX, padY } = layout(p);
  const ink = rgb(0.06, 0.13, 0.2),
    blue = rgb(0.01, 0.36, 0.43),
    fine = rgb(0.68, 0.73, 0.76),
    red = rgb(0.7, 0.19, 0.07);
  const marks = p.pieces.map((part) => ({
    part,
    outline: hull(vertices(part).map((v) => [v.x, v.y])),
  }));
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const page = doc.addPage([210 * u, 297 * u]);
      const point = (x: number, y: number) => ({ x: x * u, y: y * u });
      const line = (
        x: number,
        y: number,
        X: number,
        Y: number,
        color = ink,
        thickness = 0.45,
        dash = false,
      ) =>
        page.drawLine({
          start: point(x, y),
          end: point(X, Y),
          color,
          thickness,
          dashArray: dash ? [3, 3] : undefined,
        });
      const text = (
        x: number,
        y: number,
        s: string,
        size = 8,
        color = ink,
        strong = false,
      ) =>
        page.drawText(s, {
          ...point(x, y),
          size,
          color,
          font: strong ? bold : font,
        });
      const cross = (x: number, y: number, color = ink, r = 3) => {
        line(x - r, y, x + r, y, color, 0.65);
        line(x, y - r, x, y + r, color, 0.65);
        page.drawCircle({
          ...point(x, y),
          size: 1.35 * u,
          borderColor: color,
          borderWidth: 0.55,
        });
      };
      const code = `${String.fromCharCode(65 + row)}${col + 1}`;
      text(15, 282, "ATUM   /   MOLDE 1:1", 11, blue, true);
      text(
        83,
        282,
        `REV. ${p.revision}     ${cols} × ${rows} folhas     TOPO`,
        8,
      );
      text(176, 282, code, 14, ink, true);
      text(
        15,
        276,
        "Vista frontal   /   Recorta na linha tracejada. Sobrepõe 15 mm e alinha as cruzes duplas. Centros não são furos.",
        8,
      );
      const x0 = 15,
        y0 = 23;
      page.pushOperators(
        pushGraphicsState(),
        rectangle(x0 * u, y0 * u, W * u, H * u),
        clip(),
        endPath(),
      );
      const ox = x0 + padX - col * stepX,
        oy = y0 + padY - (rows - 1 - row) * stepY;
      const xy = (x: number, y: number): Pt => [
        ox + w / 2 + 1000 * x,
        oy + h / 2 + 1000 * y,
      ];
      for (let x = rim; x <= w - rim; x += 50)
        line(ox + x, oy + rim, ox + x, oy + h - rim, fine, 0.22, true);
      for (let y = rim; y <= h - rim; y += 50)
        line(ox + rim, oy + y, ox + w - rim, oy + y, fine, 0.22, true);
      for (const d of new Set([0, rim]))
        page.drawRectangle({
          ...point(ox + d, oy + d),
          width: (w - 2 * d) * u,
          height: (h - 2 * d) * u,
          borderColor: ink,
          borderWidth: d ? 0.85 : 1.1,
        });
      if (rim)
        for (const i of [0, 1])
          for (const j of [0, 1])
            line(
              ox + i * w,
              oy + j * h,
              ox + i * w + (1 - 2 * i) * rim,
              oy + j * h + (1 - 2 * j) * rim,
              ink,
            );
      text(
        ox + rim + 2,
        oy + rim + 2,
        "0,0   /   X direita · Y cima",
        7,
        ink,
        true,
      );
      for (const { part, outline } of marks) {
        const c = part.type === "mirror" ? blue : red;
        outline.forEach((v, i) => {
          const a = xy(...v),
            b = xy(...outline[(i + 1) % outline.length]);
          line(...a, ...b, c, 1);
        });
        const [x, y] = xy(part.position[0], part.position[1]);
        cross(x, y, c, 4);
        text(
          x + 4,
          y + 2,
          `${part.type === "mirror" ? "E" : "P"}${part.id}`,
          9,
          c,
          true,
        );
      }
      if (p.led?.enabled)
        modules(p).forEach((l, i) => {
          const a = origin(p.width, l),
            b = lens(p.width, l);
          const [x, y] = xy(a.x, a.y),
            [tx, ty] = xy(b.x, b.y);
          line(x, y, tx, ty, ink, 1.4);
          cross(x, y, ink);
          cross(tx, ty, ink, 2);
          text(
            x + (x > ox + w / 2 ? -13 : 4),
            y + (y > oy + h / 2 ? -6 : 4),
            `LED ${i + 1}`,
            8,
            ink,
            true,
          );
        });
      // Two common registration marks per joint. Their page coordinates differ by exactly one stride.
      for (const x of [x0 + overlap / 2, x0 + W - overlap / 2])
        for (const y of [y0 + 42, y0 + H - 42]) {
          cross(x, y);
          page.drawCircle({
            ...point(x, y),
            size: 2.45 * u,
            borderWidth: 0.5,
            borderColor: ink,
          });
        }
      for (const y of [y0 + overlap / 2, y0 + H - overlap / 2])
        for (const x of [x0 + 36, x0 + W - 36]) {
          cross(x, y);
          page.drawCircle({
            ...point(x, y),
            size: 2.45 * u,
            borderWidth: 0.5,
            borderColor: ink,
          });
        }
      page.pushOperators(popGraphicsState());
      page.drawRectangle({
        ...point(x0, y0),
        width: W * u,
        height: H * u,
        borderWidth: 0.55,
        borderColor: ink,
        borderDashArray: [4, 3],
      });
      line(15, 16, 115, 16, ink, 0.85);
      for (let i = 0; i <= 100; i += 5)
        line(15 + i, 16, 15 + i, 16 + (i % 10 ? 1.5 : 3));
      text(15, 11, "100 mm  /  A4 a 100% · sem ajustar à página", 8, ink, true);
      text(119, 16, "E espelho   P prisma   + centro", 8, blue, true);
      text(
        119,
        11,
        `Grelha 5 cm   /   Folha ${row * cols + col + 1} de ${rows * cols}`,
        8,
      );
    }
  return doc.save();
}
