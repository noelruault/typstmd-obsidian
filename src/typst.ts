import type { Blockquote, Image, ListItem, Paragraph, PhrasingContent, Root } from "mdast";
import type { Node, Parent } from "unist";
import remarkMath from "remark-math";
import { SKIP, visit } from "unist-util-visit";
import type { NodeHandler } from "./typstmd/mdast-to-typst";
import { markdownToTypst, type PipelineResult } from "./typstmd/pipeline";
import { escapeText, escapeUrl } from "./typstmd/typst-escape";
import { strings } from "./strings";

const MATH_IMPORT = '#import "@preview/mitex:0.2.8": mi, mitex';
// Typst's default math font is not embedded, and without a math font every letter in a formula prints as an empty box, with no error.
const MATH_FONT = '#show math.equation: set text(font: "Libertinus Math")';

const CALLOUT_COLORS: Record<string, string> = {
  abstract: "#0891b2", summary: "#0891b2", tldr: "#0891b2",
  tip: "#0891b2", hint: "#0891b2", important: "#0891b2",
  success: "#15803d", check: "#15803d", done: "#15803d",
  question: "#b45309", help: "#b45309", faq: "#b45309",
  warning: "#c2410c", caution: "#c2410c", attention: "#c2410c",
  failure: "#b91c1c", fail: "#b91c1c", missing: "#b91c1c",
  danger: "#b91c1c", error: "#b91c1c", bug: "#b91c1c",
  example: "#6d28d9",
  quote: "#6b7280", cite: "#6b7280",
};
const DEFAULT_CALLOUT_COLOR = "#1d4ed8";
const CALLOUT_MARKER = /^\[!([^\]\n]+)\][+-]?[ \t]*/;

// Not the checked-box emoji (U+2611), which would make the pipeline download the emoji font.
const TASK_DONE = "\u2612 ";
const TASK_OPEN = "\u2610 ";

interface Callout extends Parent {
  type: "callout";
  kind: string;
  children: [title: Paragraph, ...body: Node[]];
}

function splitAtFirstLineBreak(children: PhrasingContent[]): [PhrasingContent[], PhrasingContent[]] {
  const index = children.findIndex((child) => child.type === "break" || (child.type === "text" && child.value.includes("\n")));
  if (index === -1) return [children, []];
  const child = children[index];
  const rest = children.slice(index + 1);
  if (child.type !== "text") return [children.slice(0, index), rest];
  const lineEnd = child.value.indexOf("\n");
  return [
    [...children.slice(0, index), { type: "text", value: child.value.slice(0, lineEnd) }],
    [{ type: "text", value: child.value.slice(lineEnd + 1) }, ...rest],
  ];
}

function toCallout(quote: Blockquote): Callout | undefined {
  const opening = quote.children[0];
  if (opening?.type !== "paragraph" || opening.children[0]?.type !== "text") return undefined;
  const marker = CALLOUT_MARKER.exec(opening.children[0].value);
  if (!marker) return undefined;

  const kind = marker[1].split("|")[0].trim().toLowerCase();
  opening.children[0].value = opening.children[0].value.slice(marker[0].length);
  const [title, body] = splitAtFirstLineBreak(opening.children);
  const isUntitled = title.every((child) => child.type === "text" && child.value.trim() === "");
  const defaultTitle = kind.charAt(0).toUpperCase() + kind.slice(1);
  return {
    type: "callout",
    kind,
    children: [
      { type: "paragraph", children: isUntitled ? [{ type: "text", value: defaultTitle }] : title },
      ...(body.length > 0 ? [{ type: "paragraph", children: body } as Paragraph] : []),
      ...quote.children.slice(1),
    ],
  };
}

function remarkObsidian() {
  return (tree: Root) => {
    let hasMath = false;
    visit(tree, (node, index, parent) => {
      if (node.type === "math" || node.type === "inlineMath") hasMath = true;
      if (node.type === "listItem") markTask(node);
      if (node.type === "blockquote" && parent && index !== undefined) {
        const callout = toCallout(node);
        if (callout) {
          (parent as Parent).children[index] = callout;
          // Skips the detached quote and visits its replacement, or a callout nested in this one is converted in the wrong tree.
          return [SKIP, index];
        }
      }
    });
    if (hasMath) (tree as Parent).children.unshift({ type: "mathImport" });
  };
}

function markTask(item: ListItem): void {
  if (typeof item.checked !== "boolean") return;
  const mark: PhrasingContent = { type: "text", value: item.checked ? TASK_DONE : TASK_OPEN };
  const first = item.children[0];
  if (first?.type === "paragraph") first.children.unshift(mark);
  else item.children.unshift({ type: "paragraph", children: [mark] });
}

// Obsidian writes an image's display width in its alt text: `300`, `300x200`, `Caption|300`.
function parseImageAlt(alt: string): { caption: string; width?: number } {
  const match = /^(?:(.*)\|)?\s*(\d+)(?:x\d+)?\s*$/s.exec(alt);
  return match ? { caption: match[1] ?? "", width: Number(match[2]) } : { caption: alt };
}

const POINTS_PER_CSS_PIXEL = 0.75;

export interface ObsidianOptions {
  template: string;
  hardBreaks: boolean;
  /** Vault path or URL of an image to its path inside the compiler. */
  assets: Map<string, string>;
  /** False prints formulas as LaTeX source, for a note with one that cannot be typeset. */
  typesetMath: boolean;
}

export function noteToTypst(markdown: string, options: ObsidianOptions): PipelineResult & { usesMath: boolean } {
  const warnings: PipelineResult["warnings"][number][] = [];
  let usesMath = false;

  const math: NodeHandler = (node) => {
    usesMath = true;
    const latex = (node as Node & { value: string }).value;
    const isDisplay = node.type === "math" || markdown.startsWith("$$", node.position?.start.offset);
    if (options.typesetMath) return `#${isDisplay ? "mitex" : "mi"}("${escapeUrl(latex)}")`;
    return `#raw("${escapeUrl(latex)}", block: ${isDisplay}, lang: "latex")`;
  };

  const handlers: Record<string, NodeHandler> = {
    math,
    inlineMath: math,
    mathImport: () => {
      if (!options.typesetMath) return "";
      const templateSetsFont = /show\s+math\.equation/.test(options.template);
      return templateSetsFont ? MATH_IMPORT : `${MATH_IMPORT}\n${MATH_FONT}`;
    },
    image: (node) => {
      const { url, alt } = node as Image;
      const path = options.assets.get(url);
      if (!path) {
        warnings.push({ nodeType: "image", message: strings.imageUnavailable(url) });
        return "";
      }
      const { caption, width } = parseImageAlt(alt ?? "");
      const captionArgument = caption ? `, caption: [${escapeText(caption)}]` : "";
      if (!width) return `#figure(image("${escapeUrl(path)}")${captionArgument})`;
      const points = width * POINTS_PER_CSS_PIXEL;
      return `#figure(layout(size => image("${escapeUrl(path)}", width: calc.min(${points}pt, size.width)))${captionArgument})`;
    },
    callout: (node, serializeChildren) => {
      const { kind, children } = node as Callout;
      const [title, ...body] = children;
      const color = `rgb("${CALLOUT_COLORS[kind] ?? DEFAULT_CALLOUT_COLOR}")`;
      const heading = `#text(fill: ${color})[#strong[${serializeChildren(title)}]]`;
      const content = serializeChildren({ type: "calloutBody", children: body }, "\n\n");
      return `#block(width: 100%, inset: (x: 1em, y: 0.8em), stroke: (left: 3pt + ${color}), fill: ${color}.lighten(93%))[${[heading, content].filter(Boolean).join("\n\n")}]`;
    },
  };

  const result = markdownToTypst(markdown, {
    templateOverride: options.template,
    hardBreaks: options.hardBreaks,
    remarkPlugins: [remarkMath, remarkObsidian],
    handlers,
  });
  return { ...result, warnings: [...warnings, ...result.warnings], usesMath };
}
