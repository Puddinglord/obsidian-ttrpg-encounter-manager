// core/values.ts: the small readers every module shares instead of its own copy.

import { describe, expect, it } from 'vitest';
import { cap, escapeRegExp, finite, isObj, noteBasename, num, obj, objs, oneLine, str, text, uniq } from '../src/core/values';

describe('values', () => {
	it('isObj: plain objects only', () => {
		expect(isObj({})).toBe(true);
		expect(isObj({ a: 1 })).toBe(true);
		for (const v of [null, undefined, [], [1], 'x', 1, true]) expect(isObj(v)).toBe(false);
	});

	it('obj and objs: an object, or the objects in a list', () => {
		expect(obj({ a: 1 })).toEqual({ a: 1 });
		expect(obj([1])).toEqual({});
		expect(obj(null)).toEqual({});
		expect(objs([{ a: 1 }, null, 2, [], { b: 2 }])).toEqual([{ a: 1 }, { b: 2 }]);
		expect(objs({ a: 1 })).toEqual([]);
	});

	it('str: trimmed text with something in it, or a number', () => {
		expect(str('  Goblin ')).toBe('Goblin');
		expect(str('   ')).toBeUndefined();
		expect(str(3)).toBe('3');
		expect(str(0)).toBe('0');
		expect(str(NaN)).toBeUndefined();
		expect(str(Infinity)).toBeUndefined();
		expect(str(true)).toBeUndefined();
		expect(str(null)).toBeUndefined();
	});

	it('text: text as it is, a number as text, else ""', () => {
		expect(text('  a ')).toBe('  a ');
		expect(text(2.5)).toBe('2.5');
		expect(text(undefined)).toBe('');
		expect(text({})).toBe('');
	});

	it('oneLine: text on one line, a finite number as text, else ""', () => {
		expect(oneLine('  Hill\n  Dwarf\t ')).toBe('Hill Dwarf');
		expect(oneLine(12)).toBe('12');
		expect(oneLine(NaN)).toBe('');
		expect(oneLine(null)).toBe('');
	});

	it('num reads numeric strings; finite only numbers', () => {
		expect(num(4)).toBe(4);
		expect(num(' 3.5 ')).toBe(3.5);
		expect(num('')).toBeUndefined();
		expect(num('  ')).toBeUndefined();
		expect(num('12a')).toBeUndefined();
		expect(num(NaN)).toBeUndefined();
		expect(num(Infinity)).toBeUndefined();
		expect(finite(4)).toBe(4);
		expect(finite('4')).toBeUndefined();
		expect(finite(NaN)).toBeUndefined();
	});

	it('cap: the first letter in capitals, "" stays ""', () => {
		expect(cap('goblin king')).toBe('Goblin king');
		expect(cap('')).toBe('');
	});

	it('escapeRegExp: matches the text as itself', () => {
		const odd = 'a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o';
		expect(new RegExp(`^${escapeRegExp(odd)}$`).test(odd)).toBe(true);
		expect(new RegExp(escapeRegExp('1d6+2')).test('1d6 2')).toBe(false);
	});

	it('uniq: first-seen order, no repeats', () => {
		expect(uniq(['b', 'a', 'b', 'c', 'a'])).toEqual(['b', 'a', 'c']);
	});

	it('noteBasename: a note\'s name from its path', () => {
		expect(noteBasename('Camp/NPCs/Marta.md')).toBe('Marta');
		expect(noteBasename('Marta.MD')).toBe('Marta');
		expect(noteBasename('Maps/gate.png')).toBe('gate.png');
	});
});
