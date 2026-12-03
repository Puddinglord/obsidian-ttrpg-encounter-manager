// New notes' names and folders, the same in every game: one file-name rule (safeName), characters in
// the campaign's party folder whatever it's called, creature and monster folders, a copied monster's
// properties as YAML that survives quotes, and a note's shown title.

import { describe, expect, it } from 'vitest';
import { buildCampaigns, characterFolder, noteTitle, safeName, sectionFor } from '../src/core/campaign-model';
import { contentNotePath } from '../src/core/content/blocks';
import { copiedMonsterBody, monsterFileName } from '../src/core/copy-to-vault';
import { parseYamlLite } from '../src/core/yaml-lite';

const n = (path: string, fm: Record<string, unknown> = {}) => ({ path, fm });

describe('safeName: the one file-name rule', () => {
	it('turns each character a file system or a link can\'t take into "-"', () => {
		expect(safeName('Krogg: Goblin King')).toBe('Krogg- Goblin King');
		expect(safeName('a/b\\c*d?e"f<g>h|i#j^k[l]m')).toBe('a-b-c-d-e-f-g-h-i-j-k-l-m');
	});

	it('keeps what files can hold, folds spaces, drops leading dots', () => {
		expect(safeName("Mira's Rest, (Ruins) & Co.")).toBe("Mira's Rest, (Ruins) & Co.");
		expect(safeName('  Old   Tom  ')).toBe('Old Tom');
		expect(safeName('..hidden')).toBe('hidden');
	});

	it('falls back when nothing is left: Untitled, or what the caller names', () => {
		expect(safeName('')).toBe('Untitled');
		expect(safeName('  ...  ')).toBe('Untitled');
		expect(safeName('', 'New hero')).toBe('New hero');
		expect(monsterFileName('')).toBe('Monster');
	});

	it('names content notes and copied monsters the same way', () => {
		const blocks = { prefix: 'nimble', folder: 'Nimble' };
		const kind = { kind: 'spell', label: 'Spell', fields: [] };
		expect(contentNotePath('Content', blocks as never, kind as never, 'Fire: Bolt')).toBe('Content/Nimble/Spells/Fire- Bolt.md');
		expect(monsterFileName('Ooze: Grey')).toBe(safeName('Ooze: Grey'));
	});
});

describe('folders by kind', () => {
	const all = buildCampaigns([
		n('Plain/Plain.md', { nimble: 'campaign' }),
		n('Heroes Camp/Heroes Camp.md', { nimble: 'campaign' }),
		n('Heroes Camp/Heroes/Ada.md', { nimble: 'character' }),
		n('PC Camp/PC Camp.md', { nimble: 'campaign', role: 'player' }),
		n('PC Camp/PCs/Bo.md', { nimble: 'character' }),
		n('PC Camp/Bestiary/Wolf.md', { nimble: 'creature' }),
		n('Monster Camp/Monster Camp.md', { nimble: 'campaign' }),
		n('Monster Camp/Monsters/Ogre.md', { nimble: 'monster' }),
	]);
	const named = (name: string) => all.find(c => c.name === name)!;

	it('characters go in the campaign\'s party folder, whatever it is called', () => {
		expect(characterFolder(named('Plain'))).toBe('Plain/Party');
		expect(characterFolder(named('Heroes Camp'))).toBe('Heroes Camp/Heroes');
		expect(characterFolder(named('PC Camp'))).toBe('PC Camp/PCs');
		expect(characterFolder(undefined)).toBe('');
	});

	it('sectionFor is the folder a campaign already keeps a kind in, or nothing', () => {
		expect(sectionFor(named('Plain'), 'monster')).toBeUndefined();
		expect(sectionFor(named('PC Camp'), 'monster')).toBe('PC Camp/Bestiary');
		expect(sectionFor(named('Monster Camp'), 'monster')).toBe('Monster Camp/Monsters');
	});
});

describe('a copied monster\'s note', () => {
	it('writes properties that read back the same, quotes and all', () => {
		const body = copiedMonsterBody({ name: 'Krogg', lang: 'nimble', block: 'name: Krogg', props: { level: 2, role: 'legendary', group: 'The "Red" Hand', source: 'Monsters: "More" p.7 \\ back' } });
		const fm = body.split('---')[1];
		expect(parseYamlLite(fm)).toEqual({ nimble: 'monster', level: '2', role: 'legendary', group: 'The "Red" Hand', source: 'Monsters: "More" p.7 \\ back' });
		expect(body).toBe('---\nnimble: monster\nlevel: "2"\nrole: legendary\ngroup: "The \\"Red\\" Hand"\nsource: "Monsters: \\"More\\" p.7 \\\\ back"\n---\n# Krogg\n\n```nimble\nname: Krogg\n```\n');
	});

	it('leaves out empty properties, and quotes words YAML would read as something else', () => {
		expect(copiedMonsterBody({ name: 'Goblin', lang: '5e', block: 'name: Goblin', props: { cr: '1/4', source: undefined, group: '' } })).toBe('---\nnimble: monster\ncr: "1/4"\n---\n# Goblin\n\n```5e\nname: Goblin\n```\n');
		expect(copiedMonsterBody({ name: 'X', lang: '5e', block: '', props: { role: 'yes' } })).toContain('role: "yes"');
	});
});

describe('noteTitle', () => {
	it('is the note\'s title:, else its file name', () => {
		expect(noteTitle('Camp/NPCs/Marta.md', { title: '  Marta the Bold ' })).toBe('Marta the Bold');
		expect(noteTitle('Camp/NPCs/Marta.md', {})).toBe('Marta');
		expect(noteTitle('Marta.MD', { title: '' })).toBe('Marta');
	});
});
