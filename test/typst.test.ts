import { beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { SAMPLE_NOTES, STARTER_TEMPLATE } from "../src/ai";
import { noteToTypst } from "../src/typst";
import { COMPILER_WASM_SPECIFIER } from "../src/typstmd/compiler-wasm";
import { packageCacheRef, packageUrl } from "../src/typstmd/resources";
import { themes } from "../src/typstmd/themes/index";
import { createCompiler, type TypstCompiler } from "../src/typstmd/typst-compiler";

const ROOT = join(import.meta.dir, "..");

function convert(markdown: string, typesetMath = true, template = "") {
  return noteToTypst(markdown, { template, hardBreaks: true, assets: new Map([["a.svg", "/assets/a.svg"]]), typesetMath });
}

describe("noteToTypst", () => {
  test("callouts keep their title, nest, and default to the type name", () => {
    const { typstSource } = convert("> [!warning]- Mind *this*\n> body\n>\n> > [!note]\n> > inner");
    expect(typstSource).toContain('#text(fill: rgb("#c2410c"))[#strong[Mind _this_]]');
    expect(typstSource).toContain("[#strong[Note]]");
    expect(typstSource).not.toContain("#quote");
    expect(convert("> plain").typstSource).toContain("#quote");
  });

  test("tasks show their state without needing the emoji font", () => {
    const { typstSource, needsEmojiFont } = convert("- [ ] open\n- [x] done");
    expect(typstSource).toContain("- \u2610 open\n- \u2612 done");
    expect(needsEmojiFont).toBe(false);
  });

  test("an image takes its width from the alt text, and a missing one is a warning", () => {
    expect(convert("![Cap|200](a.svg)").typstSource).toContain('width: calc.min(150pt, size.width))), caption: [Cap])');
    expect(convert("![Cap](a.svg)").typstSource).toContain('#figure(image("/assets/a.svg"), caption: [Cap])');
    const missing = convert("![](b.svg)");
    expect(missing.typstSource).not.toContain("image(");
    expect(missing.warnings).toHaveLength(1);
  });

  test("math imports its package once, and only when used", () => {
    const { typstSource } = convert("$a$ and $$b$$\n\n$$\nc\n$$");
    expect(typstSource.match(/#import/g)).toHaveLength(1);
    expect(typstSource).toContain('#mi("a") and #mitex("b")');
    expect(typstSource).toContain('#mitex("c")');
    expect(convert("text").typstSource).toBe("text");
    expect(convert("$a$", false).typstSource).toContain('#raw("a", block: false, lang: "latex")');
  });

  test("text right after a Typst expression is not read as a call or a field access", () => {
    expect(convert("==a==(b) ~~c~~.d ==e== (f)").typstSource).toBe("#highlight[a];(b) #strike[c];.d #highlight[e] (f)");
  });
});

describe("with only what the plugin embeds", () => {
  let compiler: TypstCompiler;

  beforeAll(async () => {
    const read = async (path: string) => new Uint8Array(await Bun.file(join(ROOT, path)).arrayBuffer());
    for (const spec of ["mitex:0.2.8", "merman:0.1.0"]) {
      packageCacheRef().set(packageUrl(spec), await read(`packages/${spec.replace(":", "-")}.tar.gz`));
    }
    const fonts = readdirSync(join(ROOT, "fonts")).filter((name) => /\.(otf|ttf)$/.test(name));
    const files = await Promise.all(fonts.map((name) => read(`fonts/${name}`)));
    compiler = createCompiler({ assets: [], urls: [], files }, "prefetch", () =>
      Bun.file(Bun.resolveSync(COMPILER_WASM_SPECIFIER, ROOT)).arrayBuffer(),
    );
    await compiler.init();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40"/></svg>';
    compiler.mapAssets([{ path: "/assets/a.svg", bytes: new TextEncoder().encode(svg) }]);
  });

  const templates = [...themes.map(({ id, template }) => [id, template]), ["the starter in the AI prompt", STARTER_TEMPLATE]];

  test.each(templates)("%s compiles every kind of content, with a math font", async (_name, template) => {
    const markdown = await Bun.file(join(ROOT, "test/note.md")).text();
    const pdf = await compiler.compile(convert(markdown, true, template).typstSource);
    expect(new TextDecoder("latin1").decode(pdf)).toContain("LibertinusMath");
  });

  test.each(templates)("%s compiles the notes a new template is tested with", async (_name, template) => {
    for (const markdown of SAMPLE_NOTES) await compiler.compile(convert(markdown, true, template).typstSource);
  });
});
