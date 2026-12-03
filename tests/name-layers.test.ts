import { describe, expect, it } from 'vitest';
import { byName, countNames, layered, layerKey, nearest } from '../src/core/name-layers';

const e = (name: string, from: string) => ({ name, from });

describe('name layers (both games\' monster indexes)', () => {
	const vault = [e('Goblin', 'vault')];
	const packs = byName([e('Goblin', 'pack A'), e('Ogre', 'pack A'), e('ogre', 'pack B')]);
	const books = [e('Goblin', 'book'), e('Ogre', 'book'), e('Wolf', 'book'), e('wolf', 'book again')];

	it('looks a name up nearest first, any case, trimmed', () => {
		const layers = [(k: string) => vault.find(x => layerKey(x.name) === k), (k: string) => packs.get(k), (k: string) => books.find(x => layerKey(x.name) === k)];
		expect(nearest('  goblin ', layers)?.from).toBe('vault');
		expect(nearest('OGRE', layers)?.from).toBe('pack B');
		expect(nearest('Wolf', layers)?.from).toBe('book');
		expect(nearest('Dragon', layers)).toBeUndefined();
	});

	it('lists each name once, from the nearest layer, sorted by name', () => {
		const all = layered([vault, packs.values(), books]);
		expect(all.map(x => `${x.name}:${x.from}`)).toEqual(['Goblin:vault', 'ogre:pack B', 'Wolf:book']);
	});

	it('a later pack wins a name', () => {
		expect(packs.get('ogre')?.from).toBe('pack B');
		expect(packs.size).toBe(2);
	});

	it('counts names across layers once', () => {
		expect(countNames([vault, packs.values(), books])).toBe(3);
		expect(countNames([])).toBe(0);
	});
});
