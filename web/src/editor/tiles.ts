import type { Project } from "./types";
export const mmToPt = 72 / 25.4;
export const tileWidth = 180,
  tileHeight = 250,
  overlap = 15,
  stepX = tileWidth - overlap,
  stepY = tileHeight - overlap;
export function layout(p: Project) {
  const rim = (p.frame?.rim ?? 0) * 1000,
    w = p.width * 1000 + 2 * rim,
    h = p.height * 1000 + 2 * rim;
  const cols = Math.max(1, Math.ceil((w - overlap) / stepX)),
    rows = Math.max(1, Math.ceil((h - overlap) / stepY));
  return {
    cols,
    rows,
    count: rows * cols,
    w,
    h,
    rim,
    padX: (cols * stepX + overlap - w) / 2,
    padY: (rows * stepY + overlap - h) / 2,
  };
}
