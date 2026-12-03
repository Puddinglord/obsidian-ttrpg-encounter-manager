// The one ranking behind every monster search by name (core/name-search.ts), and
// each game's use of it: the slash menu, `nimble:` / `5e:` autocomplete, Omnisearch.
import { describe, expect, it } from 'vitest';
import { nameScore, rankByName, rankNames } from '../src/core/name-search';
import { clampCount, encounterBlockSource, encounterFence, MAX_COUNT, splitCount } from '../src/core/encounter-def';
import { parseOmnisearch } from '../src/core/omnisearch-def';
import BESTIARY from '../src/systems/nimble/data/bestiary.json';
import { BestiaryEntry, bestiaryEntries } from '../src/systems/nimble/bestiary';
import { MONSTER_TEXTS, searchMonsters } from '../src/systems/nimble/suggest';
import { bundledMonsters } from '../src/systems/dnd5e/bestiary';
import { MONSTER_TEXTS_5E } from '../src/systems/dnd5e/suggest';

const NAMES = ['Hobgoblin', 'Young Red Dragon', 'Goblin Minion', 'Goblin Boss', 'Bog Goblin', 'Goblin', 'Adult Red Dragon', 'Red Dragon Wyrmling', 'Dragon Turtle', 'Zombie'];
const rank = (q: string, limit = 20) => rankByName(NAMES, q, n => [n], limit);

describe('rankByName: one ranking for every search by name', () => {
	it('puts the exact name first, then prefixes, then word starts, then anywhere', () => {
		expect(rank('goblin')).toEqual(['Goblin', 'Goblin Boss', 'Goblin Minion', 'Bog Goblin', 'Hobgoblin']);
		expect(rank('gob')).toEqual(['Goblin', 'Goblin Boss', 'Goblin Minion', 'Bog Goblin', 'Hobgoblin']);
	});

	it('breaks ties by the shorter name, then the alphabet', () => {
		expect(rank('red dragon')).toEqual(['Red Dragon Wyrmling', 'Adult Red Dragon', 'Young Red Dragon']);
		expect(rankByName(['Wolf B', 'Wolf A', 'Wolf'], 'wolf', n => [n], 5)).toEqual(['Wolf', 'Wolf A', 'Wolf B']);
		expect(rank('dragon')).toEqual(['Dragon Turtle', 'Adult Red Dragon', 'Young Red Dragon', 'Red Dragon Wyrmling']);
	});

	it('forgives typos when nothing is spelled that way', () => {
		expect(rank('gobiln')[0]).toBe('Goblin');
		expect(rank('gobiln')).toEqual(expect.arrayContaining(['Goblin', 'Goblin Boss', 'Goblin Minion']));
		expect(rank('drgaon')).toEqual(expect.arrayContaining(['Dragon Turtle', 'Young Red Dragon']));
		expect(rank('zombei')).toEqual(['Zombie']);
		expect(rank('young red drgaon')).toEqual(['Young Red Dragon']);
	});

	it('keeps typos out while something matches for real, or after it with keepFuzzy', () => {
		const names = ['Zombie', 'Zombiq Lord'];
		expect(rankByName(names, 'zombiq', n => [n], 5)).toEqual(['Zombiq Lord']);
		expect(rankNames(names, 'zombiq', n => [n], 5, true)).toEqual([{ item: 'Zombiq Lord', fuzzy: false }, { item: 'Zombie', fuzzy: true }]);
	});

	it('drops what does not match, and respects the limit', () => {
		expect(rank('xyzzy')).toEqual([]);
		expect(rank('goblin', 2)).toEqual(['Goblin', 'Goblin Boss']);
	});

	it('lists things in the order given when nothing is typed', () => {
		expect(rank('', 3)).toEqual(NAMES.slice(0, 3));
		expect(rank('   ', 3)).toEqual(NAMES.slice(0, 3));
	});

	it('matches aliases as names', () => {
		expect(rankByName([{ n: 'Tobren Kask', a: ['Master Kask'] }], 'master', x => [x.n, ...x.a], 5)).toHaveLength(1);
	});

	describe('secondary text (a monster\'s type or group)', () => {
		type M = { name: string; group?: string; type?: string };
		const by = { names: (m: M) => [m.name], others: (m: M) => [m.group ?? '', m.type ?? ''] };
		const list: M[] = [{ name: 'Snaggletooth', group: 'Goblins' }, { name: 'Hobgoblin' }, { name: 'Shaman', group: 'Goblins' }, { name: 'Ghoul', type: 'Undead' }, { name: 'Undead Knight' }];
		const names = (q: string) => rankByName(list, q, by, 10).map(m => m.name);

		it('ranks matches in it below every name match', () => {
			expect(names('goblin')).toEqual(['Hobgoblin', 'Shaman', 'Snaggletooth']);
			expect(names('undead')).toEqual(['Undead Knight', 'Ghoul']);
		});
		it('lets the words of a query fall on either', () => {
			expect(names('goblin shaman')).toEqual(['Shaman']);
		});
		it('prefers it spelled right to a name only matched by a typo', () => {
			expect(nameScore(['Goblins'], ['Golbin'], 'golbin')).toMatchObject({ fuzzy: false });
		});
	});
});

describe('Nimble monster search', () => {
	const all = bestiaryEntries(BESTIARY as unknown as BestiaryEntry[]);

	it('finds goblins by name, the exact name first', () => {
		const hits = searchMonsters(all, 'goblin', 10).map(e => e.name);
		expect(hits.length).toBeGreaterThan(1);
		expect(hits.every((n, i) => i === 0 || n.length >= 6)).toBe(true);
		const exact = hits.find(n => n.toLowerCase() === 'goblin');
		if (exact) expect(hits[0]).toBe(exact);
		else expect(hits[0].toLowerCase()).toMatch(/^goblin/);
	});

	it('forgives a typo', () => {
		expect(searchMonsters(all, 'gobiln', 5)[0].name.toLowerCase()).toContain('goblin');
		expect(searchMonsters(all, 'drgaon', 5)[0].name.toLowerCase()).toContain('dragon');
	});

	it('ranks a name match above a group or type match', () => {
		const hits = rankNames(all, 'goblin', MONSTER_TEXTS, 200);
		const firstOther = hits.findIndex(h => !h.item.name.toLowerCase().includes('goblin'));
		if (firstOther >= 0) expect(hits.slice(firstOther).every(h => !h.item.name.toLowerCase().includes('goblin'))).toBe(true);
	});

	it('lists A to Z when nothing is typed', () => {
		const names = searchMonsters(all, '', 5).map(e => e.name);
		expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
	});
});

describe('5e monster search', () => {
	const all = bundledMonsters('2024');
	const names = (q: string, limit = 5) => rankByName(all, q, MONSTER_TEXTS_5E, limit).map(e => e.name);

	it('finds the SRD\'s goblins, the shortest first', () => {
		const hits = names('goblin');
		expect(hits.length).toBeGreaterThan(0);
		expect(hits[0].toLowerCase()).toMatch(/^goblin/);
	});

	it('forgives typos', () => {
		expect(names('gobiln')[0].toLowerCase()).toContain('goblin');
		expect(names('drgaon')[0].toLowerCase()).toContain('dragon');
	});

	it('puts the red dragons first for "red dragon"', () => {
		expect(names('red dragon', 3).every(n => /red dragon/i.test(n))).toBe(true);
	});
});

describe('shared slash parsing', () => {
	it('caps a typed count at MAX_COUNT in both games and Omnisearch', () => {
		expect(MAX_COUNT).toBe(50);
		expect(splitCount('12 goblin')).toEqual({ count: 12, rest: 'goblin' });
		expect(splitCount('3x wolf')).toEqual({ count: 3, rest: 'wolf' });
		expect(splitCount('3×wolf')).toEqual({ count: 3, rest: 'wolf' });
		expect(splitCount('999 goblin')).toEqual({ count: 50, rest: 'goblin' });
		expect(splitCount('0 goblin')).toEqual({ count: 1, rest: 'goblin' });
		expect(splitCount('goblin')).toEqual({ count: 1, rest: 'goblin' });
		expect(clampCount(51)).toBe(50);
		expect(parseOmnisearch('999 goblin').count).toBe(50);
	});

	it('writes the encounter fence exactly as before', () => {
		const def = { name: 'New encounter', party: true, monsters: [{ name: 'Goblin', count: 3 }, { name: 'Wolf', count: 2 }] };
		expect(encounterFence(def)).toBe('```nimble-encounter\nname: New encounter\nparty: true\nmonsters:\n- 3 Goblin\n- 2 Wolf\n```');
		const battle = { name: 'Battle', party: false, monsters: [{ name: 'Goblin', count: 4 }], extra: ['outcome: won'] };
		expect(encounterFence(battle)).toBe(`\`\`\`nimble-encounter\n${encounterBlockSource(battle)}\n\`\`\``);
		expect(encounterFence(battle)).toBe('```nimble-encounter\nname: Battle\noutcome: won\nmonsters:\n- 4 Goblin\n```');
	});
});
