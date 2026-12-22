# typstmd for Obsidian

Export a note to a typeset PDF from inside Obsidian, in a design any AI assistant can make for you. The Typst compiler is part of the plugin: there is no Pandoc, LaTeX or Typst to install.

## Make a template with AI

You describe the look, an AI writes the template, the plugin checks it. No Typst knowledge needed.

1. Run **typstmd: Copy AI prompt for a new template**, or press **Copy prompt** in the plugin settings.
2. Paste it into any AI assistant (ChatGPT, Claude, Gemini, Cursor, ...) and say what you want: "an invoice with my logo on the right", "lecture notes with wide margins".
3. Copy the AI's reply and run **typstmd: Add a template**. The dialog finds the template in the reply, tests it on two sample notes, saves it in your vault and selects it.

If the template does not compile, nothing is saved and **Copy fix request** copies the error and the template to paste back to the AI. An assistant that can write files in your vault can save the template itself; the prompt tells it where.

The plugin does not talk to any AI. The prompt contains your template folder's name and nothing else from your vault.

## Export

- **Command palette**: "typstmd: Export to PDF", or "Export to PDF with another template" to pick one for this export.
- **File menu**: right-click a note and choose "Export to PDF".

The PDF is saved next to the note, or in the output folder you set, and opens beside it. You are asked before an existing file is replaced.

**Templates.** Six themes are built in. Your own are `.typ` files in the template folder ("Typst templates" unless you change it). A template is one file: it cannot import other files from your vault.

**Properties.** `title`, `author`, `date`, `lang` (such as `en`) and `toc` (a checkbox that adds a table of contents) are passed to the template. A template can also read any other property.

## What is converted

| In the note | In the PDF |
| --- | --- |
| `![[image.png]]`, `![[image.png\|300]]`, `![alt](image.png)` | The image, at that width |
| `![[Note]]`, `![[Note#Heading]]`, `![[Note#^block]]` | The embedded text, in place |
| `[[Note\|label]]` and links to other notes | The label, as text |
| `$inline$` and `$$display$$` LaTeX math | Typeset math |
| Callouts, nested ones too | A coloured block with its title |
| `- [ ]` and `- [x]` | ☐ and ☒ |
| Mermaid blocks | A vector diagram |
| `%%comments%%` and `^block-ids` | Nothing |

Not supported: embedded PDF, audio, video, canvas and Base files, and plugin output such as Dataview queries. A file that cannot be embedded is left out and named in a notice. If one formula uses a LaTeX command the converter does not know, all math in that note is printed as LaTeX source and a notice names the command.

## Network use

Notes are never uploaded. Most exports use no network at all. These fetch files:

- An image with an `http(s)` address is downloaded from that address.
- A note with emoji downloads the Noto Color Emoji font from `cdn.jsdelivr.net`.
- The Academic, Report and Typstmd themes, and templates naming the same fonts (New Computer Modern, Arimo, Barlow, Montserrat), download them from `cdn.jsdelivr.net`.
- A template of your own can name a font address (`// font-url:`) or import a package from `packages.typst.org`. Testing a template fetches these too.

The plugin reads the clipboard only when you open "Add a template", to fill in the AI's reply.

## Obsidian Sync

The plugin file is about 20 MB because the compiler and fonts are inside it. Obsidian Sync Standard does not sync files over 5 MB, so on that plan install the plugin on each computer. Your templates are small files in your vault.

## Support

If typstmd is useful to you, [star it on GitHub](https://github.com/noelruault/typstmd-obsidian) or [support me on Ko-fi](https://ko-fi.com/noelruault).

## Build from source

You need [Bun](https://bun.sh).

```bash
bun install
bun test
bun run build
```

Copy `dist/typstmd/` into `<vault>/.obsidian/plugins/` and enable typstmd under Settings, Community plugins.

## License

MIT, see [LICENSE](LICENSE). The conversion code and themes come from [typstmd](https://github.com/noelruault/typstmd). The plugin bundles [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) and [mitex](https://github.com/mitex-rs/mitex) (Apache-2.0), merman (MIT or Apache-2.0), [remark and unified](https://github.com/unifiedjs/unified) with their plugins (MIT), [yaml](https://github.com/eemeli/yaml) (ISC), Libertinus Serif and Math (SIL OFL 1.1) and DejaVu Sans Mono (Bitstream Vera license).
