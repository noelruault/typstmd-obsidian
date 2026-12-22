import workerSource from "virtual:worker";
import type { Asset } from "./typstmd/resources";
import { strings } from "./strings";

export interface CompileRequest {
  source: string;
  fonts: Uint8Array[];
  assets: Asset[];
}

export interface CompileReply {
  pdf?: Uint8Array;
  error?: string;
}

// Long enough for a template that imports packages to download them on a slow connection.
const TIMEOUT_MS = 90_000;

// compilePdf ends its worker after every export: a warm compiler would hold its memory for as long as Obsidian stays open.
export async function compilePdf(request: CompileRequest, signal: AbortSignal): Promise<Uint8Array> {
  // An already aborted signal fires no event, so the listener below would miss a plugin turned off while its fonts were downloading.
  if (signal.aborted) throw new Error(strings.exportCancelled);
  const url = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
  const worker = new Worker(url, { type: "module" });
  let timer = 0;
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error(strings.compileTimedOut)), TIMEOUT_MS);
      signal.addEventListener("abort", () => reject(new Error(strings.exportCancelled)), { once: true });
      worker.onmessage = ({ data }: MessageEvent<CompileReply>) =>
        data.pdf ? resolve(data.pdf) : reject(new Error(data.error));
      worker.onerror = (event) => reject(new Error(strings.compilerCrashed(event.message)));
      worker.postMessage(request);
    });
  } finally {
    window.clearTimeout(timer);
    worker.terminate();
    URL.revokeObjectURL(url);
  }
}
