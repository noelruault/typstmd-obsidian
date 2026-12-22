import { expect, test } from "bun:test";
import { packageUrl, sniffExtension } from "../../src/typstmd/resources";

test("packageUrl builds the registry url typst.ts looks a package up by", () => {
  expect(packageUrl("basic-resume:0.2.9")).toBe("https://packages.typst.org/preview/basic-resume-0.2.9.tar.gz");
});

test("sniffExtension goes by the bytes, since Typst decodes by extension", () => {
  expect(sniffExtension(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe("png");
  expect(sniffExtension(new TextEncoder().encode('\n<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe("svg");
  expect(sniffExtension(new Uint8Array([1, 2, 3, 4]))).toBeUndefined();
});
