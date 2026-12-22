import { MarkdownView, normalizePath, Notice, Plugin, TFile } from "obsidian";
import { EMOJI_FONT, remoteFontUrls } from "./typstmd/themes/index";
import { AddTemplateModal, clipboard, copyText } from "./add-template";
import { SAMPLE_NOTES, templatePrompt } from "./ai";
import { compilePdf } from "./compile";
import { downloadFonts } from "./fonts";
import { flattenNote, withTitle } from "./markdown";
import { DEFAULT_SETTINGS, type TypstmdSettings, TypstmdSettingTab } from "./settings";
import { strings } from "./strings";
import { listTemplates, readTemplate, TemplateModal } from "./templates";
import { noteToTypst } from "./typst";
import { confirmReplace, loadImages, pdfPath, resolveEmbed, writeFile } from "./vault";

const MAX_WARNINGS_SHOWN = 5;
const WARNING_DURATION_MS = 15_000;

export default class TypstmdPlugin extends Plugin {
  settings: TypstmdSettings = DEFAULT_SETTINGS;
  private isExporting = false;
  private readonly unloaded = new AbortController();

  async onload(): Promise<void> {
    this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<TypstmdSettings> | null) };
    this.addSettingTab(new TypstmdSettingTab(this));

    this.addNoteCommand("export-pdf", strings.exportCommand, (note) => void this.export(note, this.settings.template));
    this.addNoteCommand("export-pdf-with-template", strings.exportWithTemplateCommand, (note) => {
      const templates = listTemplates(this.app, this.templateFolder);
      new TemplateModal(this.app, templates, (id) => void this.export(note, id)).open();
    });
    this.addCommand({
      id: "copy-template-prompt",
      name: strings.copyPromptCommand,
      callback: () => void this.copyTemplatePrompt(),
    });
    this.addCommand({ id: "add-template", name: strings.addTemplate, callback: () => void this.addTemplate() });

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFile) || file.extension !== "md") return;
        menu.addItem((item) =>
          item
            .setTitle(strings.exportCommand)
            .setIcon("file-output")
            .setSection("action")
            .onClick(() => void this.export(file, this.settings.template)),
        );
      }),
    );
  }

  onunload(): void {
    this.unloaded.abort();
  }

  get templateFolder(): string {
    return normalizePath(this.settings.templateFolder || DEFAULT_SETTINGS.templateFolder);
  }

  async copyTemplatePrompt(): Promise<void> {
    await copyText(templatePrompt(this.templateFolder), strings.promptCopied);
  }

  async addTemplate(onAdded?: () => void): Promise<void> {
    const copied = await clipboard().readText().catch(() => "");
    // The prompt itself is still on the clipboard when the AI wrote the reply elsewhere.
    const reply = copied === templatePrompt(this.templateFolder) ? "" : copied;
    new AddTemplateModal(this.app, reply, {
      check: (template) => this.checkTemplate(template),
      save: async (name, template) => {
        const path = `${this.templateFolder}/${name}.typ`;
        if (this.app.vault.getFileByPath(path) && !(await confirmReplace(this.app, path))) return false;
        await writeFile(this.app, path, new TextEncoder().encode(template));
        this.settings.template = `file:${path}`;
        await this.saveData(this.settings);
        new Notice(strings.templateAdded(name));
        onAdded?.();
        return true;
      },
    }).open();
  }

  private async checkTemplate(template: string): Promise<void> {
    const fonts = await downloadFonts(remoteFontUrls(template));
    for (const markdown of SAMPLE_NOTES) {
      const { typstSource } = noteToTypst(markdown, { template, hardBreaks: true, assets: new Map(), typesetMath: true });
      await compilePdf({ source: typstSource, fonts, assets: [] }, this.unloaded.signal);
    }
  }

  private addNoteCommand(id: string, name: string, run: (note: TFile) => void): void {
    this.addCommand({
      id,
      name,
      checkCallback: (checking) => {
        const note = this.app.workspace.getActiveFile();
        if (note?.extension !== "md") return false;
        if (!checking) run(note);
        return true;
      },
    });
  }

  private async export(note: TFile, templateId: string): Promise<void> {
    if (this.isExporting) {
      new Notice(strings.exportRunning);
      return;
    }
    this.isExporting = true;
    try {
      const path = pdfPath(note, this.settings.outputFolder);
      const replaces = this.app.vault.getFileByPath(path) !== null;
      if (replaces && this.settings.confirmReplace && !(await confirmReplace(this.app, path))) return;

      const progress = new Notice(strings.exporting(note.basename), 0);
      const { pdf, warnings } = await this.render(note, templateId).finally(() => progress.hide());
      const file = await writeFile(this.app, path, pdf);
      new Notice(strings.exported(path));
      showWarnings(warnings);
      if (this.settings.openAfterExport) await this.open(file);
    } catch (error) {
      console.error("typstmd", error);
      new Notice(strings.exportFailed(error instanceof Error ? error.message : String(error)), WARNING_DURATION_MS);
    } finally {
      this.isExporting = false;
    }
  }

  private async render(note: TFile, templateId: string): Promise<{ pdf: Uint8Array; warnings: string[] }> {
    const warnings: string[] = [];
    const template = await readTemplate(this.app, templateId);
    // Obsidian writes edits to disk a moment after they are typed, so an export right after typing would miss them.
    for (const { view } of this.app.workspace.getLeavesOfType("markdown")) {
      if (view instanceof MarkdownView) await view.save();
    }
    const flat = await flattenNote(
      await this.app.vault.cachedRead(note),
      note.path,
      (link, fromPath) => resolveEmbed(this.app, link, fromPath),
      (message) => warnings.push(message),
    );
    const markdown = this.settings.titleFromFileName ? withTitle(flat.markdown, note.basename) : flat.markdown;
    const images = await loadImages(this.app, flat.images);
    const assets = new Map([...images].map(([location, { path }]) => [location, path]));

    let fonts: Uint8Array[] | undefined;

    const compile = async (typesetMath: boolean): Promise<{ pdf: Uint8Array; warnings: string[] }> => {
      const typst = noteToTypst(markdown, { template, hardBreaks: this.settings.hardBreaks, assets, typesetMath });
      fonts ??= await downloadFonts([...remoteFontUrls(template), ...(typst.needsEmojiFont ? [EMOJI_FONT.url] : [])]);
      const request = { source: typst.typstSource, fonts, assets: [...images.values()] };
      try {
        const pdf = await compilePdf(request, this.unloaded.signal);
        return { pdf, warnings: [...warnings, ...typst.warnings.map(({ message }) => message)] };
      } catch (error) {
        // Typst cannot skip a formula that fails, so one bad LaTeX command would otherwise block the whole note.
        if (!typesetMath || !typst.usesMath || this.unloaded.signal.aborted) throw error;
        const withoutMath = await compile(false);
        const reason = error instanceof Error ? error.message : String(error);
        return { pdf: withoutMath.pdf, warnings: [strings.mathNotTypeset(reason), ...withoutMath.warnings] };
      }
    };
    return compile(true);
  }

  private async open(file: TFile): Promise<void> {
    const { workspace } = this.app;
    const opened = workspace.getLeavesOfType("pdf").find((leaf) => leaf.getViewState().state?.file === file.path);
    if (opened) await workspace.revealLeaf(opened);
    else await workspace.getLeaf("split").openFile(file, { active: false });
  }
}

function showWarnings(warnings: string[]): void {
  if (warnings.length === 0) return;
  console.warn("typstmd", warnings);
  const shown = warnings.slice(0, MAX_WARNINGS_SHOWN);
  if (warnings.length > shown.length) shown.push(strings.moreWarnings(warnings.length - shown.length));
  new Notice(shown.join("\n"), WARNING_DURATION_MS);
}
