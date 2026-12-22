import { FONT_URLS, LOCAL_FONT_FAMILIES } from "./typstmd/themes/index";

export const STARTER_TEMPLATE = `#let conf(
  title: none,
  authors: (),
  date: none,
  lang: "en",
  toc: false,
  frontmatter: (:),
  doc,
) = {
  set page(paper: "a4", margin: 2.5cm, numbering: "1")
  set text(font: "Libertinus Serif", size: 11pt, lang: lang)
  set par(leading: 0.8em, spacing: 1.4em)
  show heading: set block(above: 2em, below: 1em)
  show raw: set text(size: 0.8em)

  if title != none {
    text(size: 22pt, weight: "bold", title)
    linebreak()
    authors.map(author => author.name).join(", ")
    if date != none [ #h(1fr) #date ]
    v(1em)
  }
  if toc { outline(title: auto, depth: 3) }

  doc
}`;

// templatePrompt names the folder relative to the vault: the full path would hand the user's account name to whichever AI they paste this into.
export function templatePrompt(templateFolder: string): string {
  return `You are helping me make a **template** for typstmd, an Obsidian plugin that turns a Markdown note into a PDF with Typst.

A template is one Typst (.typ) file that styles the document. typstmd converts my note to Typst itself and applies your template to it, so the template must contain styling only, never my note's text.

The template defines a function called \`conf\`. typstmd adds \`#show: doc => conf(..., doc)\` after your file, so do not call \`conf\` yourself. It passes only the values the note has:
- \`title\` and \`date\`: content, or \`none\` when missing. They are not strings: do not compare, slice or parse them.
- \`authors\`: an array of dictionaries, \`((name: [Ada Lovelace]),)\`, or \`()\`. Read \`author.name\`.
- \`lang\`: a language code string. \`toc\`: a boolean.
- \`frontmatter\`: a dictionary with every property of the note, for anything else the design needs (client, invoice number, ...). Text values are content. Read them with a default: \`frontmatter.at("client", default: none)\`.

A working starting point:

\`\`\`typst
${STARTER_TEMPLATE}
\`\`\`

Rules:
- Use standard Typst that compiles with version 0.14.
- Most notes have no title, author or date. The template must compile and look right when they are all missing.
- Use only these fonts: ${[...LOCAL_FONT_FAMILIES, ...Object.keys(FONT_URLS)].join(", ")}. Formulas use Libertinus Math unless you write your own \`show math.equation\` rule.
- Size inline code in em (such as 0.8em), never in pt, or code inside a heading prints at body size.
- The note can contain headings, lists, tables, quotes, code blocks, footnotes, images as figures, formulas, Mermaid diagrams, and callouts, which are blocks with a coloured left border. Style headings, tables and code directly; a rule on every \`block\` breaks the callouts.
- Set table strokes and fills with \`set table(...)\` at the top level of \`conf\`, not inside a \`show table\` rule, where they have no effect.
- Everything goes in one file. It cannot read other files from my vault: draw a logo as inline SVG with \`image(bytes("<svg ...>"), format: "svg")\`.

Now ask me what the template is for (report, CV, letter, invoice, lecture notes, ...) and what it should look like, then write it.

How to hand it over:
- If you can write files in my vault, save it as \`${templateFolder}/<name>.typ\` and tell me to pick it under Settings -> typstmd -> Template.
- Otherwise reply with the complete file in one \`\`\`typst code block, and tell me to copy your reply and run "typstmd: Add a template" in Obsidian.
- If typstmd reports an error, I will paste it back to you. Return the complete corrected file, not a patch.`;
}

export function fixRequest(template: string, error: string): string {
  return `typstmd could not compile this Typst template. Fix it and return the complete corrected file in one \`\`\`typst code block, with no other code blocks.

Error:
${error}

Template:
\`\`\`\`typst
${template}
\`\`\`\``;
}

// extractTemplate takes the longest code block of an AI's reply, because a reply often adds a short usage example; text without a block is taken as the template itself.
export function extractTemplate(reply: string): string {
  const blocks = [...reply.replace(/\r\n?/g, "\n").matchAll(/^[ \t]*(`{3,})[^`\n]*\n([\s\S]*?)\n[ \t]*\1[ \t]*$/gm)].map((match) => match[2]);
  return (blocks.length > 0 ? blocks.reduce((a, b) => (b.length > a.length ? b : a)) : reply).trim();
}

export function templateFileName(name: string): string {
  return name
    .replace(/\.typ$/i, "")
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
}

// The second note has no properties, the case a generated template most often fails on.
export const SAMPLE_NOTES = [
  `---
title: Sample title
author: [First Author, Second Author]
date: 2026-01-31
lang: en
toc: true
---

# Heading with \`code\`

Text with **bold**, *italic*, a [link](https://example.com), a footnote[^1] and $x^2$.

## Second level

- item
  - nested
- [x] task

1. first
2. second

> A quote.

> [!note] A callout
> Its body.

| Name | Value |
| --- | --- |
| a | 1 |

\`\`\`js
const x = 1;
\`\`\`

$$
\\sum_{n=1}^{10} n
$$

[^1]: The footnote.
`,
  "Only a paragraph.",
];
