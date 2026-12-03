// A character's note, in every game: its properties, the game's sheet block, and
// the headings under it, written in one go the way the builder writes any note.
// Nimble's New character, 5e's wizard, a party member typed in by hand and a
// D&D Beyond import all make theirs here.

import type { TFile } from 'obsidian';
import type EmberVaultPlugin from '../../main';
import { createBuiltNote, fence } from './builder/frame';

export interface CharacterNote {
	/** The sheet's fence: nimble-sheet, 5e-sheet. */
	lang: string;
	/** The character's name, as typed; the file is named from it (New hero when empty). */
	name: string;
	/** The folder it goes in ('' for the vault's root); made when missing. */
	folder: string;
	/** Its properties. A `title` there is kept only when the file can't be called by it. */
	properties: Record<string, unknown>;
	/** The game's headings under the sheet ("## Notes"). */
	after?: string;
}

/** Write a character note under a free name and return it. */
export function writeCharacterNote(plugin: EmberVaultPlugin, c: CharacterNote): Promise<TFile> {
	return createBuiltNote(plugin, { lang: c.lang, body: '', name: c.name, frontmatter: {}, folder: c.folder, properties: c.properties, after: c.after }, fence(c.lang, ''), 'New hero');
}
