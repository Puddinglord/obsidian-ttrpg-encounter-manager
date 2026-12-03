// Writing a 5e character note (a party member typed in by hand, a D&D Beyond
// import), the way every game writes one (core/character-note.ts). New characters
// are made in the wizard (character-wizard.ts).

import type { TFile } from 'obsidian';
import { writeCharacterNote } from '../../core/character-note';
import type { Dnd5eRuntime } from './runtime';
import { SHEET_LANG } from './sheet';

/** Write a 5e character note. */
export function createCharacterNote5e(rt: Dnd5eRuntime, fm: Record<string, unknown>, name: string, folder = ''): Promise<TFile> {
	return writeCharacterNote(rt.plugin, { lang: SHEET_LANG, name, folder, properties: fm, after: '## Notes' });
}
