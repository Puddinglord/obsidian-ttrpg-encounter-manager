// A character sheet's conditions row, in every game: the label, a chip per
// condition (core's icon for it, its name, ×), anything the game adds (5e's
// Exhaustion with its pips), and + Add, which opens the trackers' condition
// picker without timing (a sheet keeps names: `conditions:`). The game gives its
// class names, so each sheet keeps its look, and writes the list with
// core/condition-list.ts.

import { setIcon } from 'obsidian';
import { evIcon } from './icons';
import { pill } from './pill';
import { conditionIcon, openConditionPicker } from './tracker/condition-editor';
import type { ConditionDef } from './types';

export interface SheetConditionsOptions {
	/** The game, for the picker's look ('nimble', 'dnd5e'). */
	system: string;
	/** The character's name: the picker's title. */
	who: string;
	/** The conditions on the sheet. */
	names: readonly string[];
	/** What the picker offers: the game's conditions, then your own. */
	defs(): readonly ConditionDef[];
	/** The sheet's classes for each part. `name` is a pill; `pop` goes on the picker. */
	cls: { label: string; list: string; chip: string; name: string; x: string; add: string; pop?: string };
	/** The name as a button (Nimble), or a span the game makes clickable (5e's rules words). */
	nameTag?: 'button' | 'span';
	/** The label, drawn (5e makes it a rules word). */
	label?(el: HTMLElement): void;
	/** A name, drawn: what tapping it does. */
	name?(el: HTMLElement, name: string): void;
	/** Drawn after the chips, before Add (5e's Exhaustion). */
	more?(list: HTMLElement): void;
	add(name: string): void;
	remove(name: string): void;
}

export function renderSheetConditions(row: HTMLElement, o: SheetConditionsOptions): void {
	row.toggleClass('has-conds', o.names.length > 0);
	const label = row.createSpan({ cls: o.cls.label, text: 'Conditions' });
	o.label?.(label);
	const list = row.createDiv({ cls: o.cls.list });
	for (const c of o.names) {
		const chip = list.createSpan({ cls: o.cls.chip });
		const tag = o.nameTag ?? 'button';
		const name = pill(chip, { tag, cls: o.cls.name, icon: conditionIcon(c), text: c, ...(tag === 'button' ? { attr: { type: 'button' } } : {}) });
		o.name?.(name, c);
		const x = chip.createEl('button', { cls: o.cls.x, attr: { type: 'button', 'aria-label': `Remove ${c}` } });
		setIcon(x, evIcon('x'));
		x.addEventListener('click', (e) => { e.preventDefault(); o.remove(c); });
	}
	o.more?.(list);
	const add = pill(list, { tag: 'button', cls: o.cls.add, icon: evIcon('plus'), text: 'Add', attr: { type: 'button', 'aria-label': 'Add a condition' } });
	add.addEventListener('click', (e) => {
		e.preventDefault();
		openConditionPicker(add, {
			system: o.system,
			cls: o.cls.pop,
			untimed: true,
			bearer: { id: '', label: o.who },
			defs: o.defs(),
			applied: o.names.map(name => ({ name })),
			others: [],
			abilities: [],
			placement: 'below',
			add: (name) => o.add(name),
			update: () => undefined,
			remove: (name) => o.remove(name),
		});
	});
}
