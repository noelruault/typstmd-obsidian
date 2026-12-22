import { describe, expect, test } from "bun:test";
import { type Embed, flattenNote, withTitle } from "../src/markdown";

const vault: Record<string, Embed> = {
  "photo.png": { kind: "image", path: "files/my photo.png" },
  "my photo.png": { kind: "image", path: "files/my photo.png" },
  Other: { kind: "note", path: "Other.md", markdown: "---\ntag: x\n---\nFirst line\n\n![[photo.png]]" },
  Loop: { kind: "note", path: "Loop.md", markdown: "before ![[Loop]] after" },
  "clip.mp4": { kind: "unsupported" },
};

async function flatten(markdown: string) {
  const warnings: string[] = [];
  const flat = await flattenNote(markdown, "Note.md", async (link) => vault[link] ?? { kind: "missing" }, (message) => warnings.push(message));
  return { ...flat, warnings };
}

describe("flattenNote", () => {
  const rewrites: [name: string, input: string, output: string][] = [
    ["wikilink", "see [[Other]] now", "see Other now"],
    ["wikilink with a label", "see [[Other|that one]]", "see that one"],
    ["wikilink to a heading", "[[Other#Part one]]", "Other \\> Part one"],
    ["wikilink in a table", "| a |\n| - |\n| [[Other\\|x]] |", "| a |\n| - |\n| x |"],
    ["label with Markdown characters", "[[a_b_c]]", "a\\_b\\_c"],
    ["wikilink in code", "`[[Other]]`\n\n```\n[[Other]] %%x%% $5 $6\n```", "`[[Other]]`\n\n```\n[[Other]] %%x%% $5 $6\n```"],
    ["comment across paragraphs", "a%%hidden\n\nstill%%b", "ab"],
    ["block id", "A claim. ^abc-1\n\nNext", "A claim.\n\nNext"],
    ["superscript is not a block id", "x ^2^ y", "x ^2^ y"],
    ["link to a note", "[the **note**](Other.md) end", "the **note** end"],
    ["link to a site", "[site](https://example.com)", "[site](https://example.com)"],
    ["currency", "from $5 *to* $10 and $20", "from \\$5 *to* \\$10 and $20"],
    ["math beside currency", "$x$ costs $5", "$x$ costs $5"],
    ["display math with text beside the fences", "$$\\begin{a}\nb\n\\end{a}$$\nafter", "$$\n\\begin{a}\nb\n\\end{a}\n$$\nafter"],
    ["display math in a quote", "> $$a\n> b$$", "> $$\n> a\n> b\n> $$"],
    ["display math already fenced", "$$\na\n$$", "$$\na\n$$"],
    ["Windows line endings", "a\r\n\r\nb", "a\n\nb"],
  ];
  test.each(rewrites)("%s", async (_name, input, output) => {
    expect((await flatten(input)).markdown).toBe(output);
  });

  test("images keep their width and resolve to vault paths", async () => {
    const { markdown, images } = await flatten("![[photo.png|300]] ![Cap|200](my%20photo.png) ![x](https://e.com/a.png)");
    expect(markdown).toBe("![300](<files/my photo.png>) ![Cap\\|200](<files/my photo.png>) ![x](https://e.com/a.png)");
    expect(images.sort()).toEqual(["files/my photo.png", "https://e.com/a.png"]);
  });

  test("reference images become inline ones, which is the form that gets resolved", async () => {
    const { markdown, images } = await flatten("![a][1] ![b][2]\n\n[1]: photo.png\n[2]: https://e.com/b.png");
    expect(markdown).toStartWith("![a](<files/my photo.png>) ![b](<https://e.com/b.png>)\n");
    expect(images.sort()).toEqual(["files/my photo.png", "https://e.com/b.png"]);
  });

  test("an embedded note is inlined without its properties, inside its container", async () => {
    const { markdown, images } = await flatten("> ![[Other]]");
    expect(markdown.trimEnd()).toBe("> First line\n> \n> ![](<files/my photo.png>)\n> \n>");
    expect(images).toEqual(["files/my photo.png"]);
  });

  test("a note that embeds itself ends, with a warning", async () => {
    const { markdown, warnings } = await flatten("![[Loop]]");
    expect(markdown.trim()).toBe("before  after");
    expect(warnings).toHaveLength(1);
  });

  test("what cannot be embedded is dropped with a warning", async () => {
    const { markdown, warnings } = await flatten("a ![[clip.mp4]] ![[gone]] b");
    expect(markdown).toBe("a   b");
    expect(warnings).toHaveLength(2);
  });
});

describe("withTitle", () => {
  const cases: [name: string, input: string, output: string][] = [
    ["adds properties", "text", '---\ntitle: "N"\n---\n\ntext'],
    ["extends properties", "---\nlang: es\n---\ntext", '---\ntitle: "N"\nlang: es\n---\ntext'],
    ["keeps a title", "---\ntitle: A\n---\ntext", "---\ntitle: A\n---\ntext"],
    ["keeps an opening heading", "---\nlang: es\n---\n# A", "---\nlang: es\n---\n# A"],
    ["leaves broken properties", "---\na: [\n---\ntext", "---\na: [\n---\ntext"],
  ];
  test.each(cases)("%s", (_name, input, output) => {
    expect(withTitle(input, "N")).toBe(output);
  });
});
