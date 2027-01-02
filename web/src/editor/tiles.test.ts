import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { blank, piece } from "./scene";
import {
  layout,
  mmToPt,
  stepX,
  stepY,
  overlap,
  tileWidth,
  tileHeight,
} from "./tiles";
import { templatePdf } from "./templatePdf";
import { inside, pose, searchPath } from "./prismSearch";
import { standardLED } from "./led";
import type { Piece } from "./types";
it("covers the exterior on eight true-size A4 sheets with matched overlap", async () => {
  const g = layout(blank);
  expect([g.cols, g.rows, g.w, g.h]).toEqual([4, 2, 644, 444]);
  expect((g.cols - 1) * stepX + tileWidth).toBeCloseTo(g.w + 2 * g.padX);
  expect((g.rows - 1) * stepY + tileHeight).toBeCloseTo(g.h + 2 * g.padY);
  expect(tileWidth - stepX).toBe(overlap);
  expect(tileHeight - stepY).toBe(overlap);
  const pdf = await PDFDocument.load(await templatePdf(blank));
  expect(pdf.getPageCount()).toBe(8);
  for (const page of pdf.getPages()) {
    expect(page.getWidth() / mmToPt).toBeCloseTo(210);
    expect(page.getHeight() / mmToPt).toBeCloseTo(297);
  }
});
it("uses one page for a small frame and never rounds down a partial tile", () => {
  expect(layout({ ...blank, width: 0.1, height: 0.1 }).count).toBe(1);
  expect(layout({ ...blank, width: 0.137, height: 0.1 }).cols).toBe(2);
});
it("supports a direct LED target and prevents resizing or sliding too far", () => {
  const prism: Piece = {
    ...piece(1, true),
    position: [0, 0, 0.03],
    width: 0.03,
    height: 0.04,
  };
  const p = { ...blank, pieces: [prism], led: { ...standardLED, targetId: 1 } };
  expect(searchPath(p, p.led)).toEqual([prism]);
  const target = inside(p, prism, { ...prism, position: [0, 0.005, 0.03] });
  expect(pose(p, 0, { prism: target }).pieces[0].position).toEqual([
    0, 0.005, 0.03,
  ]);
  expect(() =>
    inside(p, prism, { ...prism, position: [0, 0.02, 0.03] }),
  ).toThrow();
  expect(() => pose(p, 0, { prism: { ...prism, width: 0.02 } })).toThrow();
});
