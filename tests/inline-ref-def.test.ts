import { describe, expect, it } from 'vitest';
import { parseRef, refInsertion, refTrigger, resolveRef } from '../src/core/inline-ref-def';

describe('parseRef', () => {
	it('reads what follows the prefix, trimmed', () => {
		expect(parseRef('nimble:Goblin', 'nimble:')).toBe('Goblin');
		expect(parseRef('nimble: Goblin Minion ', 'nimble:')).toBe('Goblin Minion');
		expect(parseRef('5e:spell:Fireball', '5e:')).toBe('spell:Fireball');
	});

	it('needs a name', () => {
		expect(parseRef('nimble:', 'nimble:')).toBeNull();
		expect(parseRef('nimble:   ', 'nimble:')).toBeNull();
	});

	it('is another prefix or plain code otherwise', () => {
		expect(parseRef('5e:Goblin', 'nimble:')).toBeNull();
		expect(parseRef('const x = 1', 'nimble:')).toBeNull();
	});

	it('takes any case only when asked', () => {
		expect(parseRef('5E:Goblin', '5e:', true)).toBe('Goblin');
		expect(parseRef('Nimble:Goblin', 'nimble:')).toBeNull();
	});

	it('treats the prefix as text, not a pattern', () => {
		expect(parseRef('5eXGoblin', '5e.')).toBeNull();
	});
});

describe('resolveRef', () => {
	const spell = { name: 'Fireball' };
	const monster = { name: 'Fireball' };
	const order = (o: { kinded?: boolean; monster?: object; hit?: object; ready?: boolean }) => resolveRef({
		kinded: !!o.kinded, monster: () => o.monster, hit: () => o.hit, ready: o.ready ?? true,
	});

	it('names a kind: only that kind', () => {
		expect(order({ kinded: true, monster, hit: spell })).toEqual({ hit: spell });
		expect(order({ kinded: true, monster })).toBeUndefined();
	});

	it('a bare name is a monster first', () => {
		expect(order({ monster, hit: spell })).toEqual({ monster });
	});

	it('then anything else by that name, once the monsters are indexed', () => {
		expect(order({ hit: spell })).toEqual({ hit: spell });
		expect(order({})).toBeUndefined();
	});

	it('a monster named like a spell is not the spell while indexing', () => {
		expect(order({ hit: spell, ready: false })).toBeUndefined();
		expect(order({ monster, hit: spell, ready: false })).toEqual({ monster });
	});

	it('a named kind resolves while indexing', () => {
		expect(order({ kinded: true, hit: spell, ready: false })).toEqual({ hit: spell });
	});

	it('looks the monster up only for a bare name, and the compendium only when needed', () => {
		let asked = 0;
		resolveRef({ kinded: false, monster: () => monster, hit: () => { asked++; return spell; }, ready: true });
		expect(asked).toBe(0);
	});
});

describe('refTrigger', () => {
	it('starts after the backtick and prefix', () => {
		expect(refTrigger('A `nimble:gob', 'nimble:')).toEqual({ query: 'gob', start: 10 });
		expect(refTrigger('`5e:spell:fi', '5e:')).toEqual({ query: 'spell:fi', start: 4 });
	});

	it('with nothing typed yet', () => {
		expect(refTrigger('`nimble:', 'nimble:')).toEqual({ query: '', start: 8 });
	});

	it('not outside a reference, or after it closed', () => {
		expect(refTrigger('nimble:gob', 'nimble:')).toBeNull();
		expect(refTrigger('`nimble:Goblin` and', 'nimble:')).toBeNull();
		expect(refTrigger('`5e:gob', 'nimble:')).toBeNull();
	});

	it('takes any case only when asked', () => {
		expect(refTrigger('`5E:gob', '5e:', true)).toEqual({ query: 'gob', start: 4 });
		expect(refTrigger('`Nimble:gob', 'nimble:')).toBeNull();
	});
});

describe('refInsertion', () => {
	it('writes the reference and closes it', () => {
		expect(refInsertion('', 'Goblin')).toEqual({ text: 'Goblin`', consume: 0, cursor: 7 });
	});

	it('replaces the rest of a name up to a closing backtick already there', () => {
		expect(refInsertion('lin` attacks', 'Goblin')).toEqual({ text: 'Goblin`', consume: 4, cursor: 7 });
		expect(refInsertion('` attacks', 'spell:Fireball')).toEqual({ text: 'spell:Fireball`', consume: 1, cursor: 15 });
	});

	it('leaves text after the cursor alone when nothing closes the reference', () => {
		expect(refInsertion('lin attacks', 'Goblin').consume).toBe(0);
		expect(refInsertion(' and a wolf`', 'Goblin').consume).toBe(0);
	});
});
