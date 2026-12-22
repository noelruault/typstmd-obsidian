import { type App, type ButtonComponent, Modal, Notice, Setting } from "obsidian";
import { extractTemplate, fixRequest, templateFileName } from "./ai";
import { strings } from "./strings";

// Obsidian can open settings in a window of their own, and the browser refuses clipboard access from a window without focus.
export function clipboard(): Clipboard {
  return activeWindow.navigator.clipboard;
}

export async function copyText(text: string, confirmation: string): Promise<void> {
  try {
    await clipboard().writeText(text);
    new Notice(confirmation);
  } catch {
    new Notice(strings.clipboardBlocked);
  }
}

export interface AddTemplateActions {
  /** Rejects with the compiler's message when the template does not compile. */
  check: (template: string) => Promise<void>;
  /** Resolves to false when the user keeps an existing template of that name. */
  save: (name: string, template: string) => Promise<boolean>;
}

export class AddTemplateModal extends Modal {
  private name = "";
  private failure!: HTMLElement;

  constructor(
    app: App,
    private reply: string,
    private readonly actions: AddTemplateActions,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(strings.addTemplate);
    new Setting(this.contentEl)
      .setName(strings.templateName)
      .addText((text) => text.setPlaceholder(strings.templateNamePlaceholder).onChange((value) => (this.name = value)));
    new Setting(this.contentEl)
      .setName(strings.templateReply)
      .setDesc(strings.templateReplyDescription)
      .addTextArea((area) => {
        area.setValue(this.reply).onChange((value) => (this.reply = value));
        area.inputEl.rows = 10;
      });
    this.failure = this.contentEl.createDiv();
    new Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText(strings.testAndAdd)
        .setCta()
        .onClick(() => void this.add(button)),
    );
  }

  private async add(button: ButtonComponent): Promise<void> {
    this.failure.empty();
    const name = templateFileName(this.name);
    const template = extractTemplate(this.reply);
    if (!name || !template) {
      this.failure.createEl("p", { text: name ? strings.templateEmpty : strings.templateUnnamed, cls: "mod-warning" });
      return;
    }
    button.setDisabled(true).setButtonText(strings.testing);
    try {
      await this.actions.check(template);
      if (await this.actions.save(name, template)) this.close();
    } catch (error) {
      this.showFailure(template, error instanceof Error ? error.message : String(error));
    } finally {
      button.setDisabled(false).setButtonText(strings.testAndAdd);
    }
  }

  private showFailure(template: string, reason: string): void {
    this.failure.createEl("p", { text: strings.templateFailed(reason), cls: "mod-warning" });
    new Setting(this.failure).setDesc(strings.fixRequestDescription).addButton((button) =>
      button
        .setButtonText(strings.copyFixRequest)
        .onClick(() => void copyText(fixRequest(template, reason), strings.fixRequestCopied)),
    );
  }
}
