import { requestUrl } from "obsidian";

const FONT_TIMEOUT_MS = 30_000;

// downloadFonts leaves out a font it cannot get: Typst then uses a fallback face, where failing would block the export over one dead `// font-url:`.
export async function downloadFonts(urls: string[]): Promise<Uint8Array[]> {
  const fonts = await Promise.all(
    urls.map((url) =>
      download(url).catch((error: unknown) => {
        console.warn(`Font not loaded (${error instanceof Error ? error.message : String(error)}): ${url}`);
        return undefined;
      }),
    ),
  );
  return fonts.filter((font) => font !== undefined);
}

// requestUrl has no timeout of its own, so a host that never answers would keep the export running forever.
async function download(url: string): Promise<Uint8Array> {
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error("timed out")), FONT_TIMEOUT_MS);
  });
  try {
    const response = await Promise.race([requestUrl(url), timeout]);
    return new Uint8Array(response.arrayBuffer);
  } finally {
    window.clearTimeout(timer);
  }
}
