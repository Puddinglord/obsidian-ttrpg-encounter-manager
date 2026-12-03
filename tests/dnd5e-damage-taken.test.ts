// 5e's one rule for vulnerable and resisted damage (combat.ts damageTaken), which the tracker, the character
// sheet's HP keypad and the NPC card's all apply.
import { describe, expect, it } from 'vitest';
import { damageTaken } from '../src/systems/dnd5e/combat';
import { parseHpCommand } from '../src/core/tracker/hp';

const taken = (input: string) => {
	const cmd = parseHpCommand(input);
	if (cmd?.kind !== 'damage') throw new Error(`${input} is not damage`);
	return damageTaken(cmd);
};

describe('damageTaken', () => {
	it('takes damage as dealt', () => {
		expect(taken('7')).toBe(7);
		expect(taken('0')).toBe(0);
	});

	it('doubles damage a creature is vulnerable to', () => {
		expect(taken('7v')).toBe(14);
	});

	it('halves resisted damage, rounding down', () => {
		expect(taken('7r')).toBe(3);
		expect(taken('8r')).toBe(4);
		expect(taken('1r')).toBe(0);
	});

	it('leaves a critical hit to the dice: the flag changes nothing here', () => {
		expect(taken('!7')).toBe(7);
		expect(taken('!7v')).toBe(14);
	});
});
