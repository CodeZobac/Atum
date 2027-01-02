import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { assembly } from "./assembly";
import type { Project } from "./types";
export async function guidePdf(p: Project) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const safe = (s: string) =>
    Array.from(s)
      .map((c) =>
        regular.getCharacterSet().includes(c.codePointAt(0)!) ? c : "?",
      )
      .join("");
  const ink = rgb(0.08, 0.17, 0.23),
    teal = rgb(0.02, 0.39, 0.42);
  const page = () => {
    const pg = pdf.addPage([595, 842]);
    pg.drawText("ATUM    /    GUIA DE MONTAGEM", {
      x: 42,
      y: 793,
      font: bold,
      size: 11,
      color: teal,
    });
    pg.drawText(`REV. ${p.revision}    /    ${pdf.getPageCount()}`, {
      x: 455,
      y: 793,
      font: bold,
      size: 10,
      color: teal,
    });
    pg.drawText(safe(p.name).slice(0, 48), {
      x: 42,
      y: 760,
      font: bold,
      size: 17,
      color: ink,
    });
    pg.drawLine({
      start: { x: 42, y: 742 },
      end: { x: 553, y: 742 },
      color: teal,
    });
    pg.drawText(
      "cm    /    Origem: canto interior inferior esquerdo     •     X direita     Y cima     Z sala",
      { x: 42, y: 30, size: 10, font: regular, color: teal },
    );
    return pg;
  };
  let pg = page(),
    y = 711;
  for (const [i, s] of assembly(p).entries()) {
    const lines: string[] = [];
    for (const line of s.lines) {
      let row = "";
      for (const word of line.split(" ")) {
        if (regular.widthOfTextAtSize(row + word, 10.5) > 478) {
          lines.push(row);
          row = "";
        }
        row += word + " ";
      }
      lines.push(row);
    }
    if (y - 56 - lines.length * 15 < 44) {
      pg = page();
      y = 711;
    }
    pg.drawRectangle({
      x: 43,
      y: y - 1,
      width: 10,
      height: 10,
      borderColor: teal,
      borderWidth: 1,
    });
    pg.drawText(`${String(i + 1).padStart(2, "0")}   ${s.title}`, {
      x: 66,
      y,
      size: 13,
      font: bold,
      color: teal,
    });
    y -= 22;
    for (const text of lines) {
      pg.drawText(text, { x: 66, y, size: 10.5, font: regular, color: ink });
      y -= 15;
    }
    y -= 21;
  }
  return pdf.save();
}
