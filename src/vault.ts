import { type App, Modal, normalizePath, parseLinktext, requestUrl, resolveSubpath, Setting, type TFile } from "obsidian";
import { type Asset, assetPath, sniffExtension } from "./typstmd/resources";
import type { Embed } from "./markdown";
import { strings } from "./strings";

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp"]);

export async function resolveEmbed(app: App, link: string, fromPath: string): Promise<Embed> {
  const { path, subpath } = parseLinktext(link);
  const file = path ? app.metadataCache.getFirstLinkpathDest(path, fromPath) : app.vault.getFileByPath(fromPath);
  if (!file) return { kind: "missing" };
  if (IMAGE_EXTENSIONS.has(file.extension.toLowerCase())) return { kind: "image", path: file.path };
  if (file.extension !== "md") return { kind: "unsupported" };

  const markdown = await app.vault.cachedRead(file);
  if (!subpath) return { kind: "note", path: file.path, markdown };
  const cache = app.metadataCache.getFileCache(file);
  const section = cache && resolveSubpath(cache, subpath);
  if (!section) return { kind: "missing" };
  return { kind: "note", path: file.path, markdown: markdown.slice(section.start.offset, section.end?.offset) };
}

async function readImage(app: App, location: string): Promise<Uint8Array | undefined> {
  if (/^https?:/i.test(location)) return new Uint8Array((await requestUrl(location)).arrayBuffer);
  const file = app.vault.getFileByPath(location);
  return file ? new Uint8Array(await app.vault.readBinary(file)) : undefined;
}

// loadImages leaves out an image it cannot read or Typst cannot decode; the caller sees it missing from the result and warns.
export async function loadImages(app: App, locations: string[]): Promise<Map<string, Asset>> {
  const assets = new Map<string, Asset>();
  await Promise.all(
    locations.map(async (location) => {
      const bytes = await readImage(app, location).catch(() => undefined);
      if (!bytes) return;
      const extension = sniffExtension(bytes) ?? (/\.svg$/i.test(location) ? "svg" : undefined);
      if (extension) assets.set(location, { path: assetPath(location, extension), bytes });
    }),
  );
  return assets;
}

export function pdfPath(note: TFile, outputFolder: string): string {
  return normalizePath(`${outputFolder || note.parent?.path || ""}/${note.basename}.pdf`);
}

export async function writeFile(app: App, path: string, contents: Uint8Array): Promise<TFile> {
  const bytes = contents.slice().buffer;
  const existing = app.vault.getFileByPath(path);
  if (existing) {
    await app.vault.modifyBinary(existing, bytes);
    return existing;
  }
  const folder = path.slice(0, Math.max(0, path.lastIndexOf("/")));
  if (folder && !app.vault.getFolderByPath(folder)) await app.vault.createFolder(folder);
  return app.vault.createBinary(path, bytes);
}

export function confirmReplace(app: App, path: string): Promise<boolean> {
  return new Promise((resolve) => new ReplaceModal(app, path, resolve).open());
}

class ReplaceModal extends Modal {
  private confirmed = false;

  constructor(
    app: App,
    private readonly path: string,
    private readonly onAnswer: (confirmed: boolean) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(strings.replaceTitle);
    this.contentEl.createEl("p", { text: strings.replaceMessage(this.path) });
    new Setting(this.contentEl)
      .addButton((button) => button.setButtonText(strings.cancel).onClick(() => this.close()))
      .addButton((button) =>
        button
          .setButtonText(strings.replace)
          // setWarning is deprecated and its replacement, setDestructive, needs Obsidian 1.13.
          .setClass("mod-warning")
          .onClick(() => {
            this.confirmed = true;
            this.close();
          }),
      );
  }

  onClose(): void {
    this.onAnswer(this.confirmed);
  }
}
