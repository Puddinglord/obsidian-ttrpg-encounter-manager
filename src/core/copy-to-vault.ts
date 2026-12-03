// Copy to vault, in every game: a book (or content pack) monster as a note of your own, ready to
// change. It goes in the campaign's monster folder (the note's campaign, else the active one;
// outside any campaign, a vault-level Bestiary), under a name no other note there has, and opens.
// The game writes the note's body (its frontmatter and fence); where it goes and what you're told
// is the same for both.

import { normalizePath, Notice, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../main';
import { Campaign, homeFolderFor } from './campaign-model';

/** Where copied monsters go: the campaign's monster folder (the one it has, else its Monsters), else Bestiary. */
export function monsterCopyFolder(c: Campaign | undefined): string {
	return normalizePath(c ? homeFolderFor(c, 'monster', c.folder) : 'Bestiary');
}

/** A monster's name as a file name: characters no file system takes dropped, "Monster" when nothing's left. */
export function monsterFileName(name: string): string {
	return name.replace(/[\\/:*?"<>|#^[\]]/g, '').trim() || 'Monster';
}

/** Write a monster's note (`body`, the game's frontmatter and fence) where copies go for `sourcePath`, open it, and say so. */
export async function copyMonsterNote(plugin: EmberVaultPlugin, o: { name: string; body: string; sourcePath?: string }): Promise<TFile> {
	const { app, campaigns } = plugin;
	const campaign = (o.sourcePath ? campaigns.of(o.sourcePath) : undefined) ?? campaigns.active;
	const folder = monsterCopyFolder(campaign);
	await campaigns.ensureFolder(folder);
	const file = await app.vault.create(campaigns.available(`${folder}/${monsterFileName(o.name)}.md`), o.body);
	await app.workspace.getLeaf('tab').openFile(file);
	new Notice(`Created ${file.path}. Edits here replace the book version ${campaign ? 'in this campaign' : 'everywhere'}.`);
	return file;
}
