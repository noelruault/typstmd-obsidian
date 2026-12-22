# AGENTS.md

<!-- agent-doc: v2 | summary: How the Obsidian plugin is built, where each step lives, the constraints that are easy to break, and how to release it; read before changing code here. -->

## Commands

> tl;dr: `bun install`, `bun test`, `bun run typecheck`, `bun run build`; copy `dist/typstmd/` into a vault to try it.

A green test run does not show how a page looks. After a change to themes, callouts, math or fonts, export `test/note.md` from Obsidian and look at the PDF.

## How an export runs

> tl;dr: `markdown.ts` rewrites Obsidian syntax, `typst.ts` converts to Typst, `worker.ts` compiles; `main.ts` wires them to the vault.

1. `src/markdown.ts` rewrites wikilinks, embeds, comments and block ids into plain Markdown. Pure; `src/vault.ts` supplies the files.
2. `src/typst.ts` runs the converter in `src/typstmd/` and adds math, callouts, tasks and image widths through `remarkPlugins` and `handlers`. Everything emitted must be plain Typst.
3. `src/compile.ts` starts `src/worker.ts`, which holds the compiler, for one export and ends it.

## The AI template loop

> tl;dr: `src/ai.ts` holds the prompt, the reply parser and the sample notes; the prompt must match what `conf` really receives.

The prompt describes the arguments `encodeConfInvocation` (`src/typstmd/frontmatter.ts`) passes and the fonts that load. Change it in the same commit as either. `STARTER_TEMPLATE` is compiled by the tests because an AI copies its shape. Keep vault paths, note text and the user's name out of anything copied for an AI.

## Copied from typstmd

> tl;dr: `src/typstmd/` is a copy of `web/src` of noelruault/typstmd at `da096c8` with local changes; nothing here imports or edits that repository.

Local changes to carry over when copying a newer version: the `handlers` and `remarkPlugins` options, `typst-compiler.ts` and `resources.ts` cut down to what the plugin uses (one PDF compiler that takes font bytes; `src/fonts.ts` downloads fonts with `requestUrl`, because the store flags `fetch` and a worker has no `requestUrl`), the `;` separator in `serializeChildren`, and the hand-written `themes/registry.ts`. The matching tests are in `test/typstmd/`.

## Constraints

> tl;dr: everything ships inside `main.js`, package versions must match their imports, and math needs its own font.

- Obsidian installs only `main.js`, `manifest.json` and `styles.css`, and forbids a plugin installing its own dependencies, so the compiler, fonts and Typst packages are embedded.
- `packages/` must hold the `merman` version in `MERMAID_PREAMBLE` and the `mitex` version in `MATH_IMPORT`; on a mismatch the import silently goes to the network.
- Without a math font Typst prints every letter of a formula as an empty box and reports no error. The tests check that Libertinus Math reaches the PDF.
- The plugin id `typstmd` never changes after the first release.
- `packageManager` in `package.json` pins Bun for CI, because another Bun version builds a different `main.js` and the store compares its own build with the released file.
- `minAppVersion` must cover every Obsidian API used: the store blocks installs when a call is newer (`revealLeaf` needs 1.7.2).

## Release

> tl;dr: bump `manifest.json`, add the version to `versions.json`, push a tag equal to it with no `v`; CI drafts the release.

Publish the draft on GitHub by hand. Users get a version only once its release is published.
