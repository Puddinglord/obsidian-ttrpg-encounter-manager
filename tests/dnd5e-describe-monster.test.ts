// A 5e monster's line under its name (dnd5e/suggest.ts describeMonster5e): the same in autocomplete, the slash menu and Omnisearch.
import { describe, expect, it } from 'vitest';
import { describeMonster5e } from '../src/systems/dnd5e/suggest';
import type { Dnd5eEntry } from '../src/systems/dnd5e/types';

const entry = (bundled: boolean): Dnd5eEntry => ({
	name: 'Goblin Warrior', filePath: bundled ? '' : 'Bestiary/Goblin Warrior.md', bundled,
	monster: { name: 'Goblin Warrior', ac: 15, hp: 10, cr: '1/4', size: 'Small', type: 'humanoid', source: 'SRD 5.2', abilities: [8, 15, 10, 10, 8, 8] },
} as Dnd5eEntry);

describe('describeMonster5e', () => {
	it('CR, size and type, then the SRD source', () => {
		expect(describeMonster5e(entry(true))).toBe('CR 1/4 · Small humanoid · SRD 5.2');
	});

	it('your monster: the note it\'s in, or the words a narrow row uses', () => {
		expect(describeMonster5e(entry(false))).toBe('CR 1/4 · Small humanoid · Bestiary/Goblin Warrior.md');
		expect(describeMonster5e(entry(false), { yours: 'your note' })).toBe('CR 1/4 · Small humanoid · your note');
	});
});
