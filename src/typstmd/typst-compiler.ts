/**
 * Wrapper around @myriaddreamin/typst.ts WASM compiler.
 * All typst.ts imports are confined to this file.
 */

import {
  createTypstCompiler,
  FetchPackageRegistry,
  initOptions,
  loadFonts,
  MemoryAccessModel,
} from "@myriaddreamin/typst.ts";
import { packageCacheRef } from "./resources";

export interface TypstCompiler {
  init(): Promise<void>;
  compile(source: string): Promise<Uint8Array>;
  /** Puts binary files in the VFS so `image("/assets/…")` resolves. */
  mapAssets(assets: Iterable<{ path: string; bytes: Uint8Array }>): void;
}

function formatDiagnostic(diagnostic: unknown): string {
  if (typeof diagnostic === "string") return diagnostic;
  if (diagnostic && typeof diagnostic === "object" && "message" in diagnostic && typeof diagnostic.message === "string" && diagnostic.message) {
    return diagnostic.message;
  }
  return JSON.stringify(diagnostic);
}

function formatDiagnostics(diagnostics: unknown): string[] {
  if (!diagnostics) return ["Unknown compilation error"];
  return Array.isArray(diagnostics) ? diagnostics.map(formatDiagnostic) : [formatDiagnostic(diagnostics)];
}

// PrefetchedPackageRegistry downloads a package that is not embedded with the base class's synchronous request, because Typst cannot wait for an asynchronous one in the middle of a compile.
class PrefetchedPackageRegistry extends FetchPackageRegistry {
  pullPackageData(spec: Parameters<FetchPackageRegistry["pullPackageData"]>[0]) {
    return packageCacheRef().get(this.resolvePath(spec)) ?? super.pullPackageData(spec);
  }
}

export function createCompiler(fonts: Uint8Array[], loadCompilerModule: () => Promise<BufferSource>): TypstCompiler {
  const inner = createTypstCompiler();

  return {
    async init() {
      const accessModel = new MemoryAccessModel();
      await inner.init({
        getModule: loadCompilerModule,
        beforeBuild: [
          // Without the empty `assets`, typst.ts downloads its own default fonts.
          loadFonts(fonts, { assets: [] }),
          initOptions.withAccessModel(accessModel),
          initOptions.withPackageRegistry(new PrefetchedPackageRegistry(accessModel)),
        ],
      });
    },

    async compile(source: string) {
      inner.addSource("/main.typ", source);
      const raw: unknown = await inner.compile({
        mainFilePath: "/main.typ",
        // CompileFormatEnum.pdf, which typst.ts 0.7.0 stopped re-exporting.
        format: 1 as never,
        diagnostics: "full",
      });

      const wrapped = raw instanceof Uint8Array ? { result: raw } : (raw as { result?: Uint8Array; diagnostics?: unknown } | undefined);
      if (wrapped?.result?.byteLength) return wrapped.result;
      throw new Error(formatDiagnostics(wrapped && "diagnostics" in wrapped ? wrapped.diagnostics : raw).join("\n"));
    },

    mapAssets(assets) {
      for (const { path, bytes } of assets) {
        inner.mapShadow(path, bytes);
      }
    },
  };
}
