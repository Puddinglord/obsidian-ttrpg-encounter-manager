// Rolls with advantage, disadvantage and situational modifiers, for any game.
// Pure: no Obsidian imports.
//
// For each instance of advantage roll 1 extra die of the same type and remove
// the lowest; for disadvantage remove the highest. Ties are removed left to
// right, and 1 advantage cancels 1 disadvantage before rolling. On an exploding
// attack (a game's rule, core/dice-attack.ts) the first die left is the Primary
// Die: a 1 misses, its max crits and explodes. Extra dice (Judgment Dice and
// the like) and flat bonuses are added on a hit.

import { describeMod, DiceExpression, formatDice, rollDie, Rng } from './dice';

export interface ExtraDice {
	/** "Judgment Dice" */
	label: string;
	count: number;
	sides: number;
	/** Faces rolled already (dice set aside as they were gained); a 0 or a missing face is rolled now. */
	faces?: number[];
	/** "radiant": shown in the roll's detail. */
	damageType?: string;
	/** Still held after the roll (Fury Dice), so not "lost" on a miss. */
	keep?: boolean;
}

export interface EdgeRollInput {
	dice: DiceExpression;
	/** Net advantage: +2 is advantage 2, −1 is disadvantage 1. */
	edge: number;
	/** Nimble attack rules (miss on 1, crit on max) for the primary die. */
	attack: boolean;
	/** Flat situational bonus (added to the expression's own modifier). */
	bonus?: number;
	extras?: ExtraDice[];
}

export interface EdgeRollResult {
	expression: string;
	total: number;
	/** The dice that count, in the order rolled (primary first). */
	kept: number[];
	/** Dice removed by advantage/disadvantage. */
	dropped: number[];
	/** Crit explosions. */
	explosions: number[];
	/** `held`: faces rolled earlier (set aside), so nothing new to throw. */
	extras: { label: string; sides: number; rolls: number[]; damageType?: string; keep?: boolean; held?: boolean }[];
	modifier: number;
	outcome?: 'miss' | 'crit';
	detail: string;
}

/** Which dice survive: remove `n` lowest (advantage) or highest (disadvantage), ties left to right. */
export function keepAfterEdge(rolls: number[], edge: number): { kept: number[]; dropped: number[] } {
	const n = Math.min(Math.abs(edge), Math.max(0, rolls.length - 1));
	if (!n) return { kept: [...rolls], dropped: [] };
	const order = rolls.map((v, i) => ({ v, i }));
	// Lowest first for advantage, highest first for disadvantage; equal values: leftmost first.
	order.sort((a, b) => (edge > 0 ? a.v - b.v : b.v - a.v) || a.i - b.i);
	const gone = new Set(order.slice(0, n).map(x => x.i));
	return { kept: rolls.filter((_, i) => !gone.has(i)), dropped: rolls.filter((_, i) => gone.has(i)) };
}

const MAX_EXPLOSIONS = 20;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Roll the extra dice (Judgment Dice…): rolled and spent even on a miss, added only on a hit. */
function rollExtras(input: EdgeRollInput, rng: Rng) {
	const extras = (input.extras ?? []).filter(x => x.count > 0).map(x => ({
		label: x.label, sides: x.sides, damageType: x.damageType, keep: x.keep, held: !!x.faces?.some(f => f > 0),
		rolls: Array.from({ length: x.count }, (_, i) => x.faces?.[i] || rollDie(x.sides, rng)),
	}));
	return {
		extras,
		total: sum(extras.flatMap(x => x.rolls)),
		text: extras.map(x => ` + ${x.label} [${x.rolls.join(', ')}]${x.damageType ? ` ${x.damageType}` : ''}`).join(''),
	};
}

export function rollEdge(input: EdgeRollInput, rng: Rng = Math.random): EdgeRollResult {
	const d = input.dice;
	const edge = Math.max(-6, Math.min(6, Math.round(input.edge)));
	if (d.digit) {
		// Nimble's rule: one extra die per step of advantage, drop the lowest (highest for
		// disadvantage), and the rest, in order, are the number. Never a miss or crit.
		const rolled = Array.from({ length: String(d.sides).length + Math.abs(edge) }, () => rollDie(d.digit!, rng));
		const { kept, dropped } = keepAfterEdge(rolled, edge);
		const modifier = d.modifier + (input.bonus ?? 0);
		const x = rollExtras(input, rng);
		const number = Number(kept.join(''));
		const dropText = dropped.length ? ` (dropped ${dropped.join(', ')})` : '';
		return {
			expression: `${formatDice(d)}${edge > 0 ? ` adv ${edge}` : edge < 0 ? ` dis ${-edge}` : ''}`,
			total: number + x.total + modifier, kept, dropped, explosions: [], extras: x.extras, modifier,
			detail: `[${kept.join(', ')}]${dropText} → ${number}${x.text}${describeMod(modifier)}`,
		};
	}
	const rolled = Array.from({ length: d.count + Math.abs(edge) }, () => rollDie(d.sides, rng));
	const { kept, dropped } = keepAfterEdge(rolled, edge);
	const modifier = d.modifier + (input.bonus ?? 0);
	const expression = `${formatDice(d)}${edge > 0 ? ` adv ${edge}` : edge < 0 ? ` dis ${-edge}` : ''}`;
	const dropText = dropped.length ? ` (dropped ${dropped.join(', ')})` : '';
	const modText = modifier > 0 ? ` + ${modifier}` : modifier < 0 ? ` − ${Math.abs(modifier)}` : '';
	const missed = input.attack && kept[0] === 1;
	const explosions: number[] = [];
	if (!missed && input.attack && kept[0] === d.sides) {
		let r: number;
		do { r = rollDie(d.sides, rng); explosions.push(r); } while (r === d.sides && explosions.length < MAX_EXPLOSIONS);
	}
	// Extra dice are rolled (and spent) even on a miss; they only add on a hit.
	const { extras, total: extraTotal, text: extraText } = rollExtras(input, rng);
	if (missed) {
		const lost = extras.filter(x => !x.keep).map(x => `${x.label} lost`).join(', ');
		return { expression, total: 0, kept, dropped, explosions: [], extras, modifier, outcome: 'miss', detail: `[${kept.join(', ')}]${dropText} miss on a 1${lost ? ` · ${lost}` : ''}` };
	}
	const total = sum(kept) + sum(explosions) + extraTotal + modifier;
	const critText = explosions.length ? ` + crit [${explosions.join(', ')}]` : '';
	return {
		expression, total, kept, dropped, explosions, extras, modifier,
		outcome: explosions.length ? 'crit' : undefined,
		detail: `[${kept.join(', ')}]${dropText}${critText}${extraText}${modText}`,
	};
}

/** "Advantage 2", "Disadvantage 1", "Normal". */
export function edgeLabel(edge: number): string {
	return edge > 0 ? `Advantage${edge > 1 ? ` ${edge}` : ''}` : edge < 0 ? `Disadvantage${edge < -1 ? ` ${-edge}` : ''}` : 'Normal';
}

