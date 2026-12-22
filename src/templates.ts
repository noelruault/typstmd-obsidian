import { type App, FuzzySuggestModal, normalizePath, TFile } from "obsidian";
import { themes } from "./typstmd/themes/index";
import { strings } from "./strings";

export interface Template {
  /** `theme:<id>` or `file:<vault path>`: a bare name cannot tell a built-in theme from a file called the same. */
  id: string;
  name: string;
}

export function listTemplates(app: App, folderPath: string): Template[] {
  const builtIn = themes.map(({ id, name }) => ({ id: `theme:${id}`, name }));
  const folder = folderPath ? app.vault.getFolderByPath(normalizePath(folderPath)) : null;
  const files = (folder?.children ?? [])
    .filter((file): file is TFile => file instanceof TFile && file.extension === "typ")
    .map((file) => ({ id: `file:${file.path}`, name: file.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...builtIn, ...files];
}

export async function readTemplate(app: App, id: string): Promise<string> {
  const name = id.slice(id.indexOf(":") + 1);
  if (id.startsWith("theme:")) {
    const theme = themes.find((candidate) => candidate.id === name);
    if (theme) return theme.template;
  } else {
    const file = app.vault.getFileByPath(name);
    if (file) return app.vault.cachedRead(file);
  }
  throw new Error(strings.missingTemplate(name));
}

export class TemplateModal extends FuzzySuggestModal<Template> {
  constructor(
    app: App,
    private readonly templates: Template[],
    private readonly onChoose: (id: string) => void,
  ) {
    super(app);
    this.setPlaceholder(strings.chooseTemplate);
  }

  getItems(): Template[] {
    return this.templates;
  }

  getItemText(template: Template): string {
    return template.name;
  }

  onChooseItem(template: Template): void {
    this.onChoose(template.id);
  }
}
