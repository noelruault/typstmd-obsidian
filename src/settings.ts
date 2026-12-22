import { PluginSettingTab, Setting } from "obsidian";
import type TypstmdPlugin from "./main";
import { strings } from "./strings";
import { listTemplates } from "./templates";

export interface TypstmdSettings {
  template: string;
  templateFolder: string;
  outputFolder: string;
  hardBreaks: boolean;
  titleFromFileName: boolean;
  confirmReplace: boolean;
  openAfterExport: boolean;
}

export const DEFAULT_SETTINGS: TypstmdSettings = {
  template: "theme:default",
  templateFolder: "Typst templates",
  outputFolder: "",
  hardBreaks: true,
  titleFromFileName: false,
  confirmReplace: true,
  openAfterExport: true,
};

type KeyOf<Value> = { [Key in keyof TypstmdSettings]: TypstmdSettings[Key] extends Value ? Key : never }[keyof TypstmdSettings];

export class TypstmdSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: TypstmdPlugin) {
    super(plugin.app, plugin);
  }

  display(): void {
    const { settings } = this.plugin;
    this.containerEl.empty();

    let fillTemplates = () => {};
    this.addSetting(strings.template, strings.templateDescription).addDropdown((dropdown) => {
      fillTemplates = () => {
        dropdown.selectEl.empty();
        for (const { id, name } of listTemplates(this.app, this.plugin.templateFolder)) dropdown.addOption(id, name);
        dropdown.setValue(settings.template);
      };
      fillTemplates();
      dropdown.onChange((value) => this.save("template", value));
    });

    this.addSetting(strings.makeWithAi, strings.makeWithAiDescription)
      .addButton((button) => button.setButtonText(strings.copyPrompt).onClick(() => void this.plugin.copyTemplatePrompt()))
      .addButton((button) =>
        button.setButtonText(strings.addTemplate).onClick(() => void this.plugin.addTemplate(() => fillTemplates())),
      );

    this.addFolder(
      strings.templateFolder,
      strings.templateFolderDescription,
      "templateFolder",
      DEFAULT_SETTINGS.templateFolder,
      () => fillTemplates(),
    );
    this.addFolder(strings.outputFolder, strings.outputFolderDescription, "outputFolder", strings.outputFolderPlaceholder);
    this.addToggle(strings.lineBreaks, strings.lineBreaksDescription, "hardBreaks");
    this.addToggle(strings.titleFromFileName, strings.titleFromFileNameDescription, "titleFromFileName");
    this.addToggle(strings.confirmReplace, "", "confirmReplace");
    this.addToggle(strings.openAfterExport, "", "openAfterExport");
  }

  private addSetting(name: string, description: string): Setting {
    return new Setting(this.containerEl).setName(name).setDesc(description);
  }

  private addToggle(name: string, description: string, key: KeyOf<boolean>): void {
    this.addSetting(name, description).addToggle((toggle) =>
      toggle.setValue(this.plugin.settings[key]).onChange((value) => this.save(key, value)),
    );
  }

  private addFolder(name: string, description: string, key: KeyOf<string>, placeholder: string, onSaved?: () => void): void {
    this.addSetting(name, description).addText((text) =>
      text
        .setPlaceholder(placeholder)
        .setValue(this.plugin.settings[key])
        .onChange(async (value) => {
          await this.save(key, value.trim());
          onSaved?.();
        }),
    );
  }

  private async save<Key extends keyof TypstmdSettings>(key: Key, value: TypstmdSettings[Key]): Promise<void> {
    this.plugin.settings[key] = value;
    await this.plugin.saveData(this.plugin.settings);
  }
}
