// One conditions row on every character sheet (core/sheet-conditions.ts): core's
// icons, ×, + Add opening the trackers' picker without timing, and one list
// writer (core/condition-list.ts), matched in any case as the trackers match.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', async (orig) => ({
	...await orig<typeof import('obsidian')>(),
	// The icon a chip draws, readable in the DOM.
	setIcon: (el: HTMLElement, name: string) => { el.setAttribute('data-icon', name); },
}));

import { conditionNames, dropConditionName, putConditionName } from '../src/core/condition-list';
import { renderSheetConditions, SheetConditionsOptions } from '../src/core/sheet-conditions';
import { closePopover } from '../src/core/popover';
import { conditionIcon } from '../src/core/tracker/condition-editor';
import { addCondition, removeCondition } from '../src/systems/nimble/character-def';
import type { ConditionDef } from '../src/core/types';

describe('a sheet\'s conditions: one list writer', () => {
	it('reads a list or text with commas', () => {
		expect(conditionNames(['Prone', ' Dazed ', '', 3])).toEqual(['Prone', 'Dazed', '3']);
		expect(conditionNames('Prone, Dazed')).toEqual(['Prone', 'Dazed']);
		expect(conditionNames(undefined)).toEqual([]);
	});

	it('puts one on once in any case, ends it in any case, and drops the property with the last', () => {
		const fm: Record<string, unknown> = { conditions: 'Dazed' };
		putConditionName(fm, 'Prone');
		putConditionName(fm, 'PRONE');
		putConditionName(fm, '  ');
		expect(fm.conditions).toEqual(['Dazed', 'Prone']);
		dropConditionName(fm, 'dazed');
		expect(fm.conditions).toEqual(['Prone']);
		dropConditionName(fm, 'Prone');
		expect(fm).toEqual({});
	});

	it('Nimble\'s writers are core\'s', () => {
		const fm: Record<string, unknown> = {};
		addCondition(fm, 'Raging');
		addCondition(fm, 'raging');
		expect(fm.conditions).toEqual(['Raging']);
		removeCondition(fm, 'RAGING');
		expect(fm).toEqual({});
	});
});

describe('a sheet\'s conditions: one row and one picker', () => {
	afterEach(() => { closePopover(); document.body.empty(); });

	const defs: ConditionDef[] = [
		{ name: 'Prone', description: 'You are on the ground.' },
		{ name: 'Raging', description: 'You rage.' },
		{ name: 'Dying', description: 'You are dying.', auto: true },
	];
	const row = (o: Partial<SheetConditionsOptions> = {}) => {
		const calls: string[] = [];
		const el = document.body.createDiv();
		renderSheetConditions(el, {
			system: 'nimble', who: 'Brakka', names: ['Raging', 'Dying'], defs: () => defs,
			cls: { label: 'l', list: 'list', chip: 'chip', name: 'name', x: 'x', add: 'add' },
			add: (n) => calls.push(`+${n}`), remove: (n) => calls.push(`-${n}`), ...o,
		});
		return { el, calls };
	};

	it('a pill per condition with core\'s icon (the trackers\'), its name and ×; the sheet\'s classes', () => {
		const { el, calls } = row();
		expect(el.hasClass('has-conds')).toBe(true);
		expect(el.querySelector('span.l')?.textContent, 'the label, with nothing to do to it').toBe('Conditions');
		expect(row({ names: [] }).el.querySelector('span.l')?.textContent, 'and with no conditions').toBe('Conditions');
		const chips = [...el.querySelectorAll('.list > .chip')];
		expect(chips.map(c => c.querySelector('.name .ev-pill-text')?.textContent)).toEqual(['Raging', 'Dying']);
		expect(chips.map(c => c.querySelector('.name .ev-pill-icon')?.getAttribute('data-icon'))).toEqual([conditionIcon('Raging'), conditionIcon('Dying')]);
		expect(conditionIcon('Raging')).toBe('ev-zap');
		expect(conditionIcon('Dying')).toBe('ev-skull');
		el.querySelector<HTMLButtonElement>('button.x[aria-label="Remove Dying"]')!.click();
		expect(calls).toEqual(['-Dying']);
	});

	it('+ Add opens the picker with no timing: tap one to put it on, an applied one to end it, a new name goes straight on', () => {
		const { el, calls } = row();
		el.querySelector<HTMLButtonElement>('button.add')!.click();
		const pop = document.querySelector('.ev-popover.condition-picker')!;
		expect(pop).toBeTruthy();
		expect(pop.querySelector('.popover-title')?.textContent).toBe('Brakka');
		expect(pop.querySelector('.ev-segmented'), 'no Lasts row').toBeNull();
		const options = [...pop.querySelectorAll<HTMLButtonElement>('button.condition-option')];
		expect(options.map(b => b.getAttribute('aria-label'))).toEqual(['Prone', 'Raging']);
		expect(options[1].hasClass('is-applied')).toBe(true);
		options[0].click();
		expect(calls).toEqual(['+Prone']);

		el.querySelector<HTMLButtonElement>('button.add')!.click();
		document.querySelector<HTMLButtonElement>('.condition-picker button.condition-option[aria-label="Raging"]')!.click();
		expect(calls).toEqual(['+Prone', '-Raging']);

		el.querySelector<HTMLButtonElement>('button.add')!.click();
		const search = document.querySelector<HTMLInputElement>('.condition-picker input.condition-search')!;
		search.value = 'Hexed';
		search.dispatchEvent(new Event('input'));
		document.querySelector<HTMLButtonElement>('.condition-picker button.ev-cond-new')!.click();
		expect(calls).toEqual(['+Prone', '-Raging', '+Hexed']);
		expect(document.querySelector('.ev-popover'), 'closed').toBeNull();
	});
});
