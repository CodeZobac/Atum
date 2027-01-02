import { guidePdf } from "./guidePdf";
import type { Project } from "./types";
self.onmessage = async ({ data }: MessageEvent<Project>) => {
  try {
    const bytes = await guidePdf(data);
    self.postMessage({ bytes });
  } catch {
    self.postMessage({ error: true });
  }
};
