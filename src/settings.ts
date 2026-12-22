import { PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import type TypstmdPlugin from "./main";
import { strings } from "./strings";
import { listTemplates } from "./templates";

const REPOSITORY_URL = "https://github.com/noelruault/typstmd-obsidian";
const KOFI_URL = "https://ko-fi.com/noelruault";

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

interface Row {
  name: string;
  desc: string;
  render: (setting: Setting) => void;
}

export class TypstmdSettingTab extends PluginSettingTab {
  private fillTemplates = () => {};

  constructor(private readonly plugin: TypstmdPlugin) {
    super(plugin.app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return this.rows();
  }

  // display is only called before Obsidian 1.13, which does not know getSettingDefinitions.
  display(): void {
    this.containerEl.empty();
    for (const { name, desc, render } of this.rows()) render(new Setting(this.containerEl).setName(name).setDesc(desc));
  }

  private rows(): Row[] {
    return [
      {
        name: strings.template,
        desc: strings.templateDescription,
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            this.fillTemplates = () => {
              dropdown.selectEl.empty();
              for (const { id, name } of listTemplates(this.app, this.plugin.templateFolder)) dropdown.addOption(id, name);
              dropdown.setValue(this.plugin.settings.template);
            };
            this.fillTemplates();
            dropdown.onChange((value) => this.save("template", value));
          });
        },
      },
      {
        name: strings.makeWithAi,
        desc: strings.makeWithAiDescription,
        render: (setting) => {
          setting
            .addButton((button) => button.setButtonText(strings.copyPrompt).onClick(() => void this.plugin.copyTemplatePrompt()))
            .addButton((button) =>
              button.setButtonText(strings.addTemplate).onClick(() => void this.plugin.addTemplate(() => this.fillTemplates())),
            );
        },
      },
      this.folder(
        strings.templateFolder,
        strings.templateFolderDescription,
        "templateFolder",
        DEFAULT_SETTINGS.templateFolder,
        () => this.fillTemplates(),
      ),
      this.folder(strings.outputFolder, strings.outputFolderDescription, "outputFolder", strings.outputFolderPlaceholder),
      this.toggle(strings.lineBreaks, strings.lineBreaksDescription, "hardBreaks"),
      this.toggle(strings.titleFromFileName, strings.titleFromFileNameDescription, "titleFromFileName"),
      this.toggle(strings.confirmReplace, "", "confirmReplace"),
      this.toggle(strings.openAfterExport, "", "openAfterExport"),
      {
        name: strings.support,
        desc: strings.supportDescription,
        render: (setting) => {
          setting
            .addButton((button) => button.setButtonText(strings.starOnGitHub).onClick(() => window.open(REPOSITORY_URL)))
            .addButton((button) => button.setButtonText(strings.supportOnKofi).onClick(() => window.open(KOFI_URL)));
        },
      },
    ];
  }

  private toggle(name: string, desc: string, key: KeyOf<boolean>): Row {
    return {
      name,
      desc,
      render: (setting) => {
        setting.addToggle((toggle) => toggle.setValue(this.plugin.settings[key]).onChange((value) => this.save(key, value)));
      },
    };
  }

  private folder(name: string, desc: string, key: KeyOf<string>, placeholder: string, onSaved?: () => void): Row {
    return {
      name,
      desc,
      render: (setting) => {
        setting.addText((text) =>
          text
            .setPlaceholder(placeholder)
            .setValue(this.plugin.settings[key])
            .onChange(async (value) => {
              await this.save(key, value.trim());
              onSaved?.();
            }),
        );
      },
    };
  }

  private async save<Key extends keyof TypstmdSettings>(key: Key, value: TypstmdSettings[Key]): Promise<void> {
    this.plugin.settings[key] = value;
    await this.plugin.saveData(this.plugin.settings);
  }
}
