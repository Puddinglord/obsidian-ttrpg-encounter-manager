import { describe, expect, it } from 'vitest';
import { initialsOf, portraitPosition } from '../src/core/portrait-def';

describe('initialsOf', () => {
	it('takes the first letter of the first two words, in capitals', () => {
		expect(initialsOf('Ilse Vane')).toBe('IV');
		expect(initialsOf('tobren kask')).toBe('TK');
		expect(initialsOf('Mira')).toBe('M');
		expect(initialsOf('Kael of the North')).toBe('KO');
	});

	it('reads a wiki link as its name', () => {
		expect(initialsOf('[[Tobren Kask]]')).toBe('TK');
	});

	it('skips words that do not start with a letter', () => {
		expect(initialsOf('  "The" Grey Lady ')).toBe('GL');
		expect(initialsOf('Goblin 2')).toBe('G');
		expect(initialsOf('& Sons')).toBe('S');
	});

	it('takes letters from any alphabet', () => {
		expect(initialsOf('Émile Zola')).toBe('ÉZ');
		expect(initialsOf('ørn ålborg')).toBe('ØÅ');
		expect(initialsOf('Λυκος Αρης')).toBe('ΛΑ');
	});

	it('is "?" when there is nothing to take', () => {
		expect(initialsOf('')).toBe('?');
		expect(initialsOf('  ')).toBe('?');
		expect(initialsOf('42 7')).toBe('?');
	});
});

describe('portraitPosition', () => {
	it('is the note\'s portrait-position, trimmed', () => {
		expect(portraitPosition({ 'portrait-position': ' center 20% ' })).toBe('center 20%');
		expect(portraitPosition({ 'portrait-position': 'top' })).toBe('top');
	});

	it('is empty when the note gives none', () => {
		expect(portraitPosition(undefined)).toBe('');
		expect(portraitPosition({})).toBe('');
		expect(portraitPosition({ 'portrait-position': null })).toBe('');
		expect(portraitPosition({ 'portrait-position': '   ' })).toBe('');
	});
});
