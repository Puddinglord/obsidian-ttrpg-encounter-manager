// Changing a note's properties from a sheet or card, the same way in every game: when Obsidian
// can't (properties that aren't valid YAML), say so instead of failing silently.

import { App, Notice, TFile } from 'obsidian';

/** Change `file`'s frontmatter in place. False (after a notice) when it couldn't be changed. */
export async function editFrontmatter<T extends Record<string, unknown> = Record<string, unknown>>(app: App, file: TFile, fn: (fm: T) => void): Promise<boolean> {
	try {
		await app.fileManager.processFrontMatter(file, (fm: T) => fn(fm));
		return true;
	} catch (e) {
		console.error(`Ember Vault: could not update ${file.path}`, e);
		new Notice(`Couldn't update ${file.basename}: its properties may not be valid YAML.`);
		return false;
	}
}
