/// <reference lib="webworker" />
import { compiler, fonts, packages } from "virtual:embedded";
import { packageCacheRef, packageUrl } from "./typstmd/resources";
import { createCompiler } from "./typstmd/typst-compiler";
import type { CompileReply, CompileRequest } from "./compile";

function decode(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function decompress(base64: string): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([decode(base64)]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function compile({ source, fontUrls, assets }: CompileRequest): Promise<Uint8Array> {
  for (const [spec, archive] of Object.entries(packages)) packageCacheRef().set(packageUrl(spec), decode(archive));
  const files = await Promise.all(fonts.map(decompress));
  const typst = createCompiler({ assets: [], urls: fontUrls, files }, "prefetch", () => decompress(compiler));
  await typst.init();
  typst.mapAssets(assets);
  return typst.compile(source);
}

self.onmessage = async (event: MessageEvent<CompileRequest>) => {
  let reply: CompileReply;
  try {
    reply = { pdf: await compile(event.data) };
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(reply);
};
