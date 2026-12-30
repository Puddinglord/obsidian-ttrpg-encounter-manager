// Dice expressions like "2d6+3". Pure functions; pass your own RNG in tests.

export type Rng = () => number;

export interface DiceExpression {
	count: number;
	sides: number;
	modifier: number;
	/** A digit die (d44, d66, d88): one die of this size per digit, read as a number. */
	digit?: number;
}

export interface DiceResult {
	expression: string;
	total: number;
	rolls: number[];
	modifier: number;
	detail: string;
	outcome?: 'miss' | 'crit';
}

/** The sides of a digit die: 44, 66, 88. */
export const DIGIT_DIE = /^([468])\1$/;

export function parseDice(expr: string): DiceExpression | null {
	const s = expr.replace(/\s+/g, '').replace(/−/g, '-').toLowerCase();
	const m = s.match(/^(\d*)d(\d+)((?:[+-]\d+)*)$/);
	if (!m) return null;
	const digit = DIGIT_DIE.exec(m[2]);
	if (digit) {
		// d44, d66, d88: a count of 1 is the same die, more isn't a roll; a modifier adds to the number.
		if (m[1] && Number(m[1]) !== 1) return null;
		let modifier = 0;
		for (const part of m[3].match(/[+-]\d+/g) || []) modifier += parseInt(part, 10);
		return { count: 1, sides: parseInt(m[2], 10), modifier, digit: Number(digit[1]) };
	}
	const count = m[1] ? parseInt(m[1], 10) : 1;
	const sides = parseInt(m[2], 10);
	if (count < 1 || count > 100 || sides < 2 || sides > 1000) return null;
	let modifier = 0;
	for (const part of m[3].match(/[+-]\d+/g) || []) modifier += parseInt(part, 10);
	return { count, sides, modifier };
}

export function formatDice(d: DiceExpression): string {
	if (d.digit) {
		const mod = d.modifier > 0 ? `+${d.modifier}` : d.modifier < 0 ? `${d.modifier}` : '';
		return `d${d.sides}${mod}`;
	}
	const mod = d.modifier > 0 ? `+${d.modifier}` : d.modifier < 0 ? `${d.modifier}` : '';
	return `${d.count}d${d.sides}${mod}`;
}

export function rollDie(sides: number, rng: Rng = Math.random): number {
	return Math.floor(rng() * sides) + 1;
}

/** " + 4", " − 4", or "" for none. */
export function describeMod(modifier: number): string {
	return modifier > 0 ? ` + ${modifier}` : modifier < 0 ? ` − ${Math.abs(modifier)}` : '';
}

function describe(rolls: number[], modifier: number): string {
	return `[${rolls.join(', ')}]${describeMod(modifier)}`;
}

/** Plain roll: sum of the dice plus modifier. */
export function rollPlain(d: DiceExpression, rng: Rng = Math.random): DiceResult {
	if (d.digit) {
		const rolls = Array.from(String(d.sides), () => rollDie(d.digit!, rng));
		const number = Number(rolls.join(''));
		return { expression: formatDice(d), total: number + d.modifier, rolls, modifier: d.modifier, detail: `[${rolls.join(', ')}] → ${number}${describeMod(d.modifier)}` };
	}
	const rolls = Array.from({ length: d.count }, () => rollDie(d.sides, rng));
	const total = rolls.reduce((a, b) => a + b, 0) + d.modifier;
	return { expression: formatDice(d), total, rolls, modifier: d.modifier, detail: describe(rolls, d.modifier) };
}
