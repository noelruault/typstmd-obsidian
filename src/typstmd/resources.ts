/** Typst picks a decoder from the file extension, so a URL's extension cannot be trusted. */
const MAGIC: { bytes: number[]; ext: string }[] = [
  { bytes: [0x89, 0x50, 0x4e, 0x47], ext: "png" },
  { bytes: [0xff, 0xd8, 0xff], ext: "jpg" },
  { bytes: [0x47, 0x49, 0x46, 0x38], ext: "gif" },
  { bytes: [0x52, 0x49, 0x46, 0x46], ext: "webp" },
];

export interface Asset {
  path: string;
  bytes: Uint8Array;
}

export function sniffExtension(bytes: Uint8Array): string | undefined {
  for (const { bytes: magic, ext } of MAGIC) {
    if (magic.every((byte, i) => bytes[i] === byte)) return ext;
  }
  const head = new TextDecoder().decode(bytes.slice(0, 64)).trimStart();
  if (head.startsWith("<svg") || head.startsWith("<?xml")) return "svg";
  return undefined;
}

export function assetPath(url: string, ext: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i++) hash = (hash * 31 + url.charCodeAt(i)) | 0;
  return `/assets/${(hash >>> 0).toString(36)}.${ext}`;
}

const packageCache = new Map<string, Uint8Array>();

export function packageUrl(spec: string): string {
  const [name, version] = spec.split(":");
  return `https://packages.typst.org/preview/${name}-${version}.tar.gz`;
}

export function packageCacheRef(): Map<string, Uint8Array> {
  return packageCache;
}
