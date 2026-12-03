// One way to write a character note, in every game (core/character-note.ts). Nimble's
// notes are checked run by run in nimble-character-wizard.test.ts; here 5e's two
// writers (a party member typed in by hand, a D&D Beyond import) are checked against
// what they wrote before they went through core, and core's title rule on its own.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type EmberVaultPlugin from '../main';
import type { Dnd5eRuntime } from '../src/systems/dnd5e/runtime';
import { createCharacterNote5e } from '../src/systems/dnd5e/new-character';
import { characterBase5e } from '../src/systems/dnd5e/character';
import { importDdbCharacter } from '../src/systems/dnd5e/import-ddb';
import { newNoteText, withTitle } from '../src/core/new-note';

interface Written { path: string; text: string; folders: string[] }

function fakePlugin(out: Written, taken: string[] = []): EmberVaultPlugin {
	return {
		app: {
			vault: {
				create: async (path: string, text: string) => { out.path = path; out.text = text; return { path }; },
			},
		},
		campaigns: {
			available: (p: string) => taken.includes(p) ? p.replace(/\.md$/, ' 2.md') : p,
			ensureFolder: async (f: string) => { out.folders.push(f); },
		},
	} as unknown as EmberVaultPlugin;
}

async function write5e(fm: Record<string, unknown>, name: string, folder?: string, taken?: string[]): Promise<Written> {
	const out: Written = { path: '', text: '', folders: [] };
	await createCharacterNote5e({ plugin: fakePlugin(out, taken) } as unknown as Dnd5eRuntime, fm, name, folder);
	return out;
}

const member = () => ({ ...characterBase5e('2024'), class: 'Fighter', level: 3, hp: 28, hp_max: 28, ac: 16 });

describe('5e character notes: written as before they went through core', () => {
	it('a party member typed in by hand', async () => {
		const w = await write5e(member(), 'Thorga', 'Party');
		expect(w.path).toBe('Party/Thorga.md');
		expect(w.folders).toEqual(['Party']);
		expect(w.text).toBe('---\nnimble: character\nsystem: 5e\nedition: 2024\ncssclasses: ["nimble-sheet-note"]\nclass: Fighter\nlevel: 3\nhp: 28\nhp_max: 28\nac: 16\n---\n\n```5e-sheet\n```\n\n## Notes\n');
	});

	it('a name a file can\'t hold: the title first, the file named with dashes', async () => {
		const w = await write5e(member(), 'Sir  Reginald: the Bold', '');
		expect(w.path).toBe('Sir Reginald- the Bold.md');
		expect(w.text.startsWith('---\ntitle: "Sir Reginald: the Bold"\nnimble: character\n')).toBe(true);
	});

	it('no name: New hero, beside one already there', async () => {
		const w = await write5e(member(), '  ', 'Party', ['Party/New hero.md']);
		expect(w.path).toBe('Party/New hero 2.md');
		expect(w.text.startsWith('---\nnimble: character\n')).toBe(true);
	});

	it('a D&D Beyond import', async () => {
		const ddb = importDdbCharacter(JSON.parse(readFileSync('tests/fixtures/ddb-hollowblade.json', 'utf8')));
		const w = await write5e(ddb.frontmatter, ddb.name, 'Campaign/Party');
		expect(w.path).toBe('Campaign/Party/Mira Hollowell.md');
		expect(w.text).toMatchInlineSnapshot(`
			"---
			nimble: character
			system: 5e
			edition: 2024
			cssclasses: ["nimble-sheet-note"]
			class: Hollowblade
			subclass: Order of the Quiet Lantern
			level: 7
			species: Elf
			background: Grave Tender
			str: 17
			dex: 12
			con: 14
			int: 15
			wis: 10
			cha: 8
			skills: ["Athletics","Insight","Perception","Religion"]
			hp: 56
			hp_max: 60
			hit_dice_used: 1
			spells: ["Light","Lantern Lance"]
			inventory: [{"name":"Lantern of Last Light","equipped":true},{"name":"Hookblade","equipped":true},{"name":"Longsword"}]
			gold: 31.4
			feats: ["Hollow Focus","Alert"]
			---

			\`\`\`5e-sheet
			\`\`\`

			## Notes
			"
		`);
	});
});

describe('core: a new note\'s text and title', () => {
	it('properties, a blank line, the block, then what follows it', () => {
		expect(newNoteText('a: 1\n', '```x\n```', '## Notes')).toBe('---\na: 1\n---\n\n```x\n```\n\n## Notes\n');
		expect(newNoteText('', '```x\n```')).toBe('```x\n```\n');
	});

	it('a title only when the file can\'t be called by the name: first when new, kept in place when the properties hold one', () => {
		expect(withTitle({ a: 1 }, 'Rook', 'Party/Rook.md')).toEqual({ a: 1 });
		expect(Object.keys(withTitle({ a: 1 }, 'Rook: Grey', 'Party/Rook- Grey.md'))).toEqual(['title', 'a']);
		// Nimble's properties carry the name as typed: tidied where it is, dropped when the file has it.
		expect(Object.entries(withTitle({ nimble: 'character', title: 'Rook:  Grey', level: 1 }, 'x', 'Rook- Grey.md'))).toEqual([['nimble', 'character'], ['title', 'Rook: Grey'], ['level', 1]]);
		expect(withTitle({ nimble: 'character', title: 'Rook', level: 1 }, 'Rook', 'Party/Rook.md')).toEqual({ nimble: 'character', level: 1 });
	});
});
