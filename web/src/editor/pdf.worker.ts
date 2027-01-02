import { templatePdf } from "./templatePdf";
import { guidePdf } from "./guidePdf";
import type { Project } from "./types";
self.onmessage = async ({
  data,
}: MessageEvent<{ project: Project; template: boolean }>) => {
  try {
    const bytes = await (data.template ? templatePdf : guidePdf)(data.project);
    self.postMessage({ bytes });
  } catch {
    self.postMessage({ error: true });
  }
};
