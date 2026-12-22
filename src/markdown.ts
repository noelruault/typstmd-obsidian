// Rewrites what only Obsidian understands (wikilinks, embeds, comments, block ids) into the Markdown that typstmd's pipeline reads.

import { unified } from "unified";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import { visit } from "unist-util-visit";
import { parse as parseYaml } from "yaml";
import type { Node, Parent, Root } from "mdast";
import { strings } from "./strings";

export type Embed =
  | { kind: "image"; path: string }
  | { kind: "note"; path: string; markdown: string }
  | { kind: "missing" }
  | { kind: "unsupported" };

export type ResolveEmbed = (link: string, fromPath: string) => Promise<Embed>;

export interface FlatNote {
  markdown: string;
  /** Vault paths and http(s) URLs of every image the Markdown refers to. */
  images: string[];
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

const LITERAL_NODES = new Set(["code", "inlineCode", "math", "inlineMath", "html", "yaml"]);
const FRONTMATTER = /^---[ \t]*\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]+:/i;
const IS_REMOTE = /^https?:/i;

const withoutMath = unified().use(remarkParse).use(remarkFrontmatter, ["yaml"]).use(remarkGfm, { singleTilde: false });
const withMath = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ["yaml"])
  .use(remarkGfm, { singleTilde: false })
  .use(remarkMath);

function span(node: Node): [start: number, end: number] {
  return [node.position!.start.offset!, node.position!.end.offset!];
}

function literalTest(tree: Root): (offset: number) => boolean {
  const ranges: [number, number][] = [];
  visit(tree, (node) => {
    if (LITERAL_NODES.has(node.type)) ranges.push(span(node));
  });
  return (offset) => ranges.some(([start, end]) => offset >= start && offset < end);
}

function applyEdits(source: string, edits: Edit[]): string {
  let result = "";
  let position = 0;
  for (const { start, end, text } of edits.sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (start < position) continue;
    result += source.slice(position, start) + text;
    position = end;
  }
  return result + source.slice(position);
}

function isEscaped(source: string, offset: number): boolean {
  let backslashes = 0;
  while (source[offset - 1 - backslashes] === "\\") backslashes++;
  return backslashes % 2 === 1;
}

// lineAround reports the quote and list markers a block inserted at `start` must repeat on each of its lines to stay inside its container.
function lineAround(source: string, start: number, end: number) {
  const before = source.slice(source.lastIndexOf("\n", start - 1) + 1, start);
  const lineEnd = source.indexOf("\n", end);
  const after = source.slice(end, lineEnd === -1 ? undefined : lineEnd);
  const markers = /^(?:\s|>|[-*+]\s|\d+[.)]\s)*/.exec(before)![0];
  return { prefix: markers.replace(/[^\s>]/g, " "), startsLine: markers === before, endsLine: after.trim() === "" };
}

// fenceDisplayMath moves `$$` delimiters of a multi-line formula onto their own lines.
// Obsidian accepts text beside them; remark-math drops what follows the opening one and misses a closing one that does not start its line, which swallows the rest of the note.
function fenceDisplayMath(source: string, start: number, end: number): string {
  const { prefix, startsLine, endsLine } = lineAround(source, start, end);
  const lines = source.slice(start + 2, end - 2).split("\n");
  const first = lines.shift()!;
  if (first.trim()) lines.unshift(prefix + first);
  if (/^[\s>]*$/.test(lines[lines.length - 1])) lines.pop();
  return `${startsLine ? "" : `\n${prefix}`}$$\n${lines.join("\n")}\n${prefix}$$${endsLine ? "" : `\n${prefix}`}`;
}

function removeCommentsAndFenceMath(source: string): string {
  const matches = [...source.matchAll(/%%[\s\S]*?%%|\$\$[\s\S]+?\$\$/g)];
  if (matches.length === 0) return source;
  const isLiteral = literalTest(withoutMath.parse(source));
  const edits: Edit[] = [];
  for (const match of matches) {
    const start = match.index;
    const end = start + match[0].length;
    if (isLiteral(start) || isEscaped(source, start)) continue;
    if (match[0].startsWith("%%")) edits.push({ start, end, text: "" });
    else if (match[0].includes("\n")) edits.push({ start, end, text: fenceDisplayMath(source, start, end) });
  }
  return applyEdits(source, edits);
}

// escapeCurrency escapes the dollar signs that Obsidian prints literally and remark-math pairs up, as in "from $5 to $10".
// Escaping one re-pairs the signs after it, so it repeats until every remaining pair is math.
function escapeCurrency(source: string): { source: string; tree: Root } {
  for (;;) {
    const edits: Edit[] = [];
    const tree = withMath.parse(source);
    visit(tree, "inlineMath", (node) => {
      const [start, end] = span(node);
      const raw = source.slice(start, end);
      if (raw.startsWith("$$")) return;
      if (/^\$\s|\s\$$/.test(raw) || /\d/.test(source[end] ?? "")) edits.push({ start, end: start, text: "\\" });
    });
    if (edits.length === 0) return { source, tree };
    source = applyEdits(source, edits);
  }
}

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()<>#+\-.!|~^=$%:&@]/g, "\\$&");
}

function imageMarkdown(alt: string, path: string): string {
  return `![${escapeMarkdown(alt)}](<${path.replace(/[\\<>]/g, "\\$&")}>)`;
}

function decodeUrl(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

export async function flattenNote(
  original: string,
  path: string,
  resolveEmbed: ResolveEmbed,
  warn: (message: string) => void,
): Promise<FlatNote> {
  const images = new Set<string>();

  async function flatten(markdown: string, fromPath: string, ancestors: string[]): Promise<string> {
    const { source, tree } = escapeCurrency(removeCommentsAndFenceMath(markdown.replace(/\r\n?/g, "\n")));
    const isLiteral = literalTest(tree);
    const edits: Edit[] = [];

    async function embed(link: string, alt: string, start: number, end: number): Promise<void> {
      const target = await resolveEmbed(link, fromPath);
      if (target.kind === "image") {
        images.add(target.path);
        edits.push({ start, end, text: imageMarkdown(alt, target.path) });
        return;
      }
      if (target.kind === "note") {
        const identity = `${target.path}#${link.split("#").slice(1).join("#")}`;
        if (!ancestors.includes(identity) && !ancestors.includes(`${target.path}#`)) {
          const content = await flatten(target.markdown, target.path, [...ancestors, identity]);
          const { prefix, startsLine } = lineAround(source, start, end);
          const block = content.replace(FRONTMATTER, "").trim().split("\n").join(`\n${prefix}`);
          const gap = `\n${prefix}\n${prefix}`;
          edits.push({ start, end, text: `${startsLine ? "" : gap}${block}${gap}` });
          return;
        }
        warn(strings.repeatedEmbed(link));
      } else {
        warn(target.kind === "missing" ? strings.missingFile(link) : strings.unsupportedEmbed(link));
      }
      edits.push({ start, end, text: "" });
    }

    for (const match of source.matchAll(/(!?)\[\[([^[\]\n]+)\]\]/g)) {
      const start = match.index;
      const end = start + match[0].length;
      if (isLiteral(start) || isEscaped(source, start)) continue;
      const [link, ...labels] = match[2].replace(/\\\|/g, "|").split("|").map((part) => part.trim());
      if (match[1]) {
        await embed(link, labels.join("|"), start, end);
      } else {
        const label = labels.join("|") || link.replace(/^#+/, "").replace(/#+\^?/g, " > ");
        edits.push({ start, end, text: escapeMarkdown(label) });
      }
    }

    for (const match of source.matchAll(/(^|\n|[ \t]+)\^[A-Za-z0-9-]+[ \t]*(?=\n\s*(?:\n|[-*+>]|\d+[.)])|\n?$)/g)) {
      const end = match.index + match[0].length;
      if (!isLiteral(match.index)) edits.push({ start: match.index, end, text: match[1].replace(/[ \t]+/, "") });
    }

    const definitions = new Map<string, string>();
    visit(tree, "definition", (node) => {
      if (!definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
    });
    const localImages: { url: string; alt: string; start: number; end: number }[] = [];
    visit(tree, (node) => {
      if (node.type === "image" || node.type === "imageReference") {
        const url = node.type === "image" ? node.url : definitions.get(node.identifier);
        if (url === undefined) return;
        const [start, end] = span(node);
        const alt = node.alt ?? "";
        if (!IS_REMOTE.test(url)) {
          localImages.push({ url, alt, start, end });
          return;
        }
        images.add(url);
        if (node.type === "imageReference") edits.push({ start, end, text: imageMarkdown(alt, url) });
      }
      // A link to another note leads nowhere from a PDF, so only its text is kept.
      if (node.type === "link" && !HAS_SCHEME.test(node.url) && node.children.length > 0) {
        const [start, end] = span(node);
        edits.push({ start, end: span(node.children[0])[0], text: "" });
        edits.push({ start: span(node.children[node.children.length - 1])[1], end, text: "" });
      }
    });
    for (const { url, alt, start, end } of localImages) await embed(decodeUrl(url), alt, start, end);

    return applyEdits(source, edits);
  }

  return { markdown: await flatten(original, path, [`${path}#`]), images: [...images] };
}

// withTitle leaves alone a note that names itself, and one whose frontmatter does not parse: adding a key there cannot make it valid.
export function withTitle(markdown: string, title: string): string {
  const tree = withoutMath.parse(markdown) as Parent;
  const [first, second] = tree.children;
  const opening = first?.type === "yaml" ? second : first;
  if (opening?.type === "heading" && opening.depth === 1) return markdown;

  const line = `title: ${JSON.stringify(title)}\n`;
  if (first?.type !== "yaml") return `---\n${line}---\n\n${markdown}`;
  try {
    const properties: unknown = parseYaml(first.value) ?? {};
    if (typeof properties !== "object" || properties === null || "title" in properties) return markdown;
  } catch {
    return markdown;
  }
  return markdown.replace(/^---[ \t]*\n/, (fence) => fence + line);
}
