import { describe, expect, it } from 'vitest';
import { isNarrow, readSnapshot } from '../src/core/compendium/view-state';

describe('readSnapshot: a compendium tab\'s saved place', () => {
	it('reads the state the Nimble tab has always saved', () => {
		// What CompendiumView.getState wrote before the tab moved into core: Obsidian's part, then the snapshot.
		const saved = { segment: 'spells', query: 'tier:3 fire', sorts: [{ key: 'tier', desc: true }], selected: 'spell:Fireball' };
		expect(readSnapshot(saved, 'adversaries')).toEqual(saved);
	});

	it('reads 5e\'s state with its edition beside the place', () => {
		expect(readSnapshot({ edition: '2014', segment: 'monsters', query: '', sorts: [], selected: 'monster:Goblin' }, 'all'))
			.toEqual({ segment: 'monsters', query: '', sorts: [], selected: 'monster:Goblin' });
	});

	it('holds no place for an empty, missing or older state', () => {
		expect(readSnapshot(undefined, 'all')).toBeNull();
		expect(readSnapshot(null, 'all')).toBeNull();
		expect(readSnapshot({}, 'all')).toBeNull();
		expect(readSnapshot('spells', 'all')).toBeNull();
		// 5e's tab saved nothing of its own before; an edition alone isn't a place.
		expect(readSnapshot({ edition: '2024' }, 'all')).toBeNull();
	});

	it('fills what a state leaves out, and drops what it got wrong', () => {
		expect(readSnapshot({ selected: null }, 'adversaries')).toEqual({ segment: 'adversaries', query: '', sorts: [], selected: null });
		expect(readSnapshot({ selected: 7, segment: 3, query: { a: 1 }, sorts: 'level' }, 'all')).toEqual({ segment: 'all', query: '', sorts: [], selected: null });
		expect(readSnapshot({ selected: '', segment: '' }, 'all')).toEqual({ segment: 'all', query: '', sorts: [], selected: null });
		expect(readSnapshot({ selected: 'x', sorts: [null, 'cr', { key: 'cr', desc: false }, { desc: true }] }, 'all')?.sorts).toEqual([{ key: 'cr', desc: false }]);
	});
});

describe('isNarrow', () => {
	it('is narrow below the split width, and not before the tab is laid out', () => {
		expect(isNarrow(0, 740)).toBe(false);
		expect(isNarrow(420, 740)).toBe(true);
		expect(isNarrow(739, 740)).toBe(true);
		expect(isNarrow(740, 740)).toBe(false);
		expect(isNarrow(1200, 740)).toBe(false);
	});
});
