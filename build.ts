import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { BunPlugin } from "bun";
import { COMPILER_WASM_SPECIFIER } from "./src/typstmd/compiler-wasm";

const ROOT = import.meta.dir;
const OUTPUT = join(ROOT, "dist/typstmd");

function virtualModule(specifier: string, contents: string, loader: "js" | "text"): BunPlugin {
  const namespace = specifier.replace(":", "-");
  return {
    name: specifier,
    setup(build) {
      build.onResolve({ filter: new RegExp(`^${specifier}$`) }, () => ({ path: specifier, namespace }));
      build.onLoad({ filter: /.*/, namespace }, () => ({ contents, loader }));
    },
  };
}

async function bundle(entrypoint: string, format: "esm" | "cjs", plugins: BunPlugin[]): Promise<string> {
  const result = await Bun.build({
    entrypoints: [join(ROOT, entrypoint)],
    target: "browser",
    format,
    minify: true,
    // typst.ts imports its SVG renderer on demand; the plugin only makes PDFs and never reaches that import.
    external: ["obsidian", "@myriaddreamin/typst-ts-renderer"],
    plugins,
  });
  return result.outputs[0].text();
}

async function readBase64(path: string): Promise<string> {
  return Buffer.from(await Bun.file(path).arrayBuffer()).toString("base64");
}

async function readCompressedBase64(path: string): Promise<string> {
  const compressed = Bun.gzipSync(new Uint8Array(await Bun.file(path).arrayBuffer()), { level: 9 });
  // Byte 9 of a gzip header names the operating system; 255 is "unknown".
  // Without this and the sorted file lists, each machine builds a different main.js, and the store reports that the release does not match its source.
  compressed[9] = 255;
  return Buffer.from(compressed).toString("base64");
}

function listFiles(folder: string, extension: RegExp): string[] {
  return readdirSync(join(ROOT, folder)).filter((name) => extension.test(name)).sort();
}

// Obsidian installs only main.js, manifest.json and styles.css, and its policies forbid a plugin installing its own dependencies, so everything a compile needs is embedded in main.js.
const packages: Record<string, string> = {};
for (const file of listFiles("packages", /\.tar\.gz$/)) {
  const spec = file.replace(/-(\d+\.\d+\.\d+)\.tar\.gz$/, ":$1");
  packages[spec] = await readBase64(join(ROOT, "packages", file));
}
const fontFiles = listFiles("fonts", /\.(otf|ttf)$/);
const embedded = {
  compiler: await readCompressedBase64(Bun.resolveSync(COMPILER_WASM_SPECIFIER, ROOT)),
  fonts: await Promise.all(fontFiles.map((file) => readCompressedBase64(join(ROOT, "fonts", file)))),
  packages,
};
const embeddedModule = Object.entries(embedded)
  .map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`)
  .join("\n");

const worker = await bundle("src/worker.ts", "esm", [virtualModule("virtual:embedded", embeddedModule, "js")]);
const main = await bundle("src/main.ts", "cjs", [virtualModule("virtual:worker", worker, "text")]);

await Bun.write(join(OUTPUT, "main.js"), main);
await Bun.write(join(OUTPUT, "manifest.json"), Bun.file(join(ROOT, "manifest.json")));
