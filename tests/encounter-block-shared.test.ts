import { describe, expect, it } from 'vitest';
import { addedNotice, NOTHING_FOUND, notFoundTail, nothingAddedNotice, ranNotice, redrawGate, splitFound } from '../src/core/encounter-block-def';

describe('splitFound: a block\'s monsters, found and not', () => {
	const known: Record<string, string> = { Goblin: 'goblin', Ogre: 'ogre' };
	it('keeps each found line with what was found, in order, and names the rest', () => {
		const out = splitFound([{ name: 'Goblin', count: 4 }, { name: 'Mystery', count: 1 }, { name: 'Ogre', count: 1, shift: 1 }, { name: 'Ghost', count: 2 }], m => known[m.name]);
		expect(out.found).toEqual([{ m: { name: 'Goblin', count: 4 }, fighter: 'goblin' }, { m: { name: 'Ogre', count: 1, shift: 1 }, fighter: 'ogre' }]);
		expect(out.missing).toEqual(['Mystery', 'Ghost']);
	});
	it('an empty block finds nothing and misses nothing', () => {
		expect(splitFound([], () => 'x')).toEqual({ found: [], missing: [] });
	});
	it('null and undefined both mean not found', () => {
		expect(splitFound([{ name: 'A', count: 1 }, { name: 'B', count: 1 }], m => m.name === 'A' ? null : undefined).missing).toEqual(['A', 'B']);
	});
});

describe('what Run and Add say, in every game', () => {
	it('Run names what it couldn\'t find', () => {
		expect(ranNotice('Road ambush', [])).toBe('Road ambush is in the tracker');
		expect(ranNotice('Road ambush', ['Mystery', 'Ghost'])).toBe('Road ambush is in the tracker. Not found: Mystery, Ghost');
		expect(NOTHING_FOUND).toBe('None of these monsters are in the bestiary or your notes yet.');
	});
	it('Add with nothing added says why', () => {
		expect(nothingAddedNotice(['Mystery'])).toBe('Nothing added. Not found: Mystery');
		expect(nothingAddedNotice([])).toBe('Nothing added: this encounter has no monsters yet.');
	});
	it('Add says where they went, how hard it is now, and what wasn\'t found', () => {
		expect(addedNotice('Road ambush', 'the fight', ' (Hard)', [])).toBe('Added Road ambush\'s monsters to the fight (Hard)');
		expect(addedNotice('Throne room', 'the current encounter', '', ['Ghost'])).toBe('Added Throne room\'s monsters to the current encounter. Not found: Ghost');
		expect(notFoundTail([])).toBe('');
	});
});

describe('redrawGate: a redraw waits while the block is in use', () => {
	const setup = () => {
		let held = false;
		let draws = 0;
		const gate = redrawGate(() => { draws++; }, () => held);
		return { gate, hold: (h: boolean) => { held = h; }, draws: () => draws };
	};
	it('redraws straight away when nothing holds it', () => {
		const t = setup();
		t.gate.request();
		t.gate.request();
		expect(t.draws()).toBe(2);
	});
	it('holds redraws asked for while held, then runs one when released', () => {
		const t = setup();
		t.hold(true);
		t.gate.request();
		t.gate.request();
		expect(t.draws()).toBe(0);
		t.gate.release();
		expect(t.draws()).toBe(0);
		t.hold(false);
		t.gate.release();
		expect(t.draws()).toBe(1);
		t.gate.release();
		expect(t.draws()).toBe(1);
	});
	it('a release with nothing held draws nothing', () => {
		const t = setup();
		t.gate.release();
		expect(t.draws()).toBe(0);
	});
	it('a redraw that runs after the hold drops the one it held', () => {
		const t = setup();
		t.hold(true);
		t.gate.request();
		t.hold(false);
		t.gate.request();
		t.gate.release();
		expect(t.draws()).toBe(1);
	});
});
