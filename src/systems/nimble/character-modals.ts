// Making a character's note, and the custom ability dialog. New character and
// Level up are the character wizard (character-wizard.ts).

import { App, Modal, normalizePath, Notice, Setting, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { heroCompendium } from './compendium-data';
import type { Compendium } from './compendium';
import { characterFolder } from '../../core/campaign-model';
import { writeCharacterNote } from '../../core/character-note';
import { newCharacterFrontmatter, NewHero } from './new-character';

// Under the sheet: a Backstory heading and a Notes heading, a blank line after each.
const SHEET_AFTER = '## Backstory\n\n\n## Notes\n';

/** Where new characters go: the active campaign's party folder (Party, Heroes, PCs…), else the vault root. */
export function defaultCharacterFolder(plugin: EmberVaultPlugin): string {
	const folder = characterFolder(plugin.campaigns?.active);
	return folder ? normalizePath(folder) : '';
}

/** Write a character note (frontmatter + sheet block + Backstory and Notes headings) and return it. */
export function createCharacterNote(plugin: EmberVaultPlugin, o: NewHero, folder = defaultCharacterFolder(plugin), comp: Compendium = heroCompendium({ path: folder, className: o.className })): Promise<TFile> {
	return writeCharacterNote(plugin, { lang: 'nimble-sheet', name: o.name, folder: folder ? normalizePath(folder) : '', properties: newCharacterFrontmatter(o, comp), after: SHEET_AFTER });
}

// ----------------------------------------------------------------------------

export class CustomFeatureModal extends Modal {
	private name = '';
	private text = '';

	constructor(app: App, private done: (f: { name: string; text?: string }) => void) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText('Custom ability');
		new Setting(this.contentEl).setName('Name').addText(t => {
			t.setPlaceholder('Bear hug').onChange(v => { this.name = v; });
			window.setTimeout(() => t.inputEl.focus(), 0);
		});
		new Setting(this.contentEl).setName('What it does').addTextArea(t => {
			t.setPlaceholder('Rules text').onChange(v => { this.text = v; });
			t.inputEl.rows = 4;
		});
		new Setting(this.contentEl)
			.addButton(b => b.setButtonText('Cancel').onClick(() => this.close()))
			.addButton(b => b.setButtonText('Add').setCta().onClick(() => {
				if (!this.name.trim()) { new Notice('Give it a name.'); return; }
				this.done({ name: this.name.trim(), text: this.text.trim() || undefined });
				this.close();
			}));
	}

	onClose(): void { this.contentEl.empty(); }
}
