// A sheet's or card's hit points, the same in every game: core's meter (meter.ts) with the heart, − / + taps
// that add up (temp HP taken first) and the keypad. The game says what its numbers are, how its bar looks and
// what a change does to its note; its rules (Wounds, death saves) stay in the game.

import { evIcon } from '../icons';
import { renderMeter, VitalsMemory } from './meter';

export interface HpMeterOptions {
	hp: number;
	max: number;
	/** Temporary HP, for whoever can have it (a hero); leave it out for a creature without (an NPC card). */
	temp?: number;
	/** "Dying", "Dead", "Stable". */
	state?: string;
	/** The bar's class, the game's look ("ns-hp"). */
	bar: string;
	/** − is off. By default, at 0 HP with no temp HP left. */
	minusOff?: boolean;
	/** Numbers in two colours (meter.ts). */
	twoTone?: boolean;
	/** The keypad, from the bar or its button. */
	onCalc: (anchor: HTMLElement) => void;
	/** − / + taps, added up: a heal when positive, damage when negative. */
	change: (delta: number) => void;
	/** Taps that came to nothing: draw the numbers as they were. */
	redraw: () => void;
}

/** Hit points as a bar with − / + and the keypad. Returns the meter. */
export function renderHpMeter(parent: HTMLElement, o: HpMeterOptions, mem: VitalsMemory): HTMLElement {
	const temp = o.temp ?? 0;
	const hasTemp = o.temp !== undefined;
	return renderMeter(parent, {
		key: 'hp', cls: 'is-hp', icon: evIcon('heart'), label: 'Hit points', cur: o.hp, max: o.max,
		...(hasTemp ? { extra: temp, extraLabel: `${temp} temp` } : {}),
		state: o.state,
		bar: o.bar, minus: 'Take 1 damage', plus: 'Heal 1',
		calc: `Hit points ${o.hp} of ${o.max}${temp ? `, ${temp} temp` : ''}. ${hasTemp ? 'Damage, heal or temp HP' : 'Damage, heal or set'}`,
		minusOff: o.minusOff ?? (o.hp <= 0 && !temp), plusOff: o.hp >= o.max,
		icons: { minus: evIcon('minus'), plus: evIcon('plus'), calc: evIcon('keypad') },
		twoTone: o.twoTone,
		onCalc: o.onCalc,
		// Damage from − works like the keypad: temp HP first.
		taps: {
			floor: -(Math.max(0, o.hp) + temp), soak: hasTemp ? temp : undefined,
			commit: (delta) => { if (delta) o.change(delta); else o.redraw(); },
		},
	}, mem);
}
