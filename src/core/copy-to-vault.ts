// Copy to vault, in every game: a book (or content pack) monster as a note of your own, ready to
// change. It goes in the campaign's monster folder (the note's campaign, else the active one;
// outside any campaign, a vault-level Bestiary), under a name no other note there has, and opens.
// The game gives the monster's properties and its block; the note's shape, where it goes and what
// you're told are the same for both.

import { normalizePath, Notice, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../main';
import { Campaign, homeFolderFor, safeName } from './campaign-model';

/** Where copied monsters go: the campaign's monster folder (the one it has, else its Monsters), else Bestiary. */
export function monsterCopyFolder(c: Campaign | undefined): string {
	return normalizePath(c ? homeFolderFor(c, 'monster', c.folder) : 'Bestiary');
}

/** A monster's name as a file name: core's one rule (safeName), "Monster" when nothing's left. */
export function monsterFileName(name: string): string {
	return safeName(name, 'Monster');
}

/** What a copied monster's note holds: the game's properties and its block, under the monster's name. */
export interface CopiedMonster {
	name: string;
	/** Properties after `nimble: monster`, in order; empty ones are left out. Any text is safe: see `propValue`. */
	props: Record<string, string | number | undefined>;
	/** The block's fence (`nimble`, `5e`). */
	lang: string;
	/** The block's body. */
	block: string;
}

/**
 * A property's value as YAML: a lowercase word (a role such as `legendary`) as it is, anything else
 * quoted and escaped, so a quote or a colon in a book's source can't break the note's properties.
 */
function propValue(v: string | number): string {
	const s = String(v);
	return /^[a-z][a-z-]*$/.test(s) && !/^(true|false|null|yes|no|on|off|y|n)$/.test(s) ? s : JSON.stringify(s);
}

/** A copied monster's note: its properties, its name as a heading, its block. */
export function copiedMonsterBody(m: CopiedMonster): string {
	const fm = ['---', 'nimble: monster'];
	for (const [k, v] of Object.entries(m.props)) if (v !== undefined && v !== '') fm.push(`${k}: ${propValue(v)}`);
	fm.push('---', '');
	return `${fm.join('\n')}# ${m.name}\n\n\`\`\`${m.lang}\n${m.block}\n\`\`\`\n`;
}

/** Write a monster's note where copies go for `sourcePath`, open it, and say so. */
export async function copyMonsterNote(plugin: EmberVaultPlugin, m: CopiedMonster & { sourcePath?: string }): Promise<TFile> {
	const { app, campaigns } = plugin;
	const campaign = (m.sourcePath ? campaigns.of(m.sourcePath) : undefined) ?? campaigns.active;
	const folder = monsterCopyFolder(campaign);
	await campaigns.ensureFolder(folder);
	const file = await app.vault.create(campaigns.available(`${folder}/${monsterFileName(m.name)}.md`), copiedMonsterBody(m));
	await app.workspace.getLeaf('tab').openFile(file);
	new Notice(`Created ${file.path}. Edits here replace the book version ${campaign ? 'in this campaign' : 'everywhere'}.`);
	return file;
}
