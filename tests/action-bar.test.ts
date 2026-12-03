import { describe, expect, it } from 'vitest';
import { renderActionBar } from '../src/core/action-bar';
import { renderStatblock5e } from '../src/systems/dnd5e/render';
import type { Dnd5eMonster } from '../src/systems/dnd5e/types';

describe('the action bar under a stat block', () => {
	it('draws each action as a labelled pill button', () => {
		const el = document.body.createDiv();
		const ran: string[] = [];
		renderActionBar(el, [
			{ label: 'Add to fight', icon: 'swords', cls: 'mod-cta', onClick: () => ran.push('add') },
			{ label: 'Copy reference', icon: 'copy', title: 'Copy `5e:Goblin` to paste into any note', onClick: () => ran.push('copy') },
		]);
		const buttons = [...el.querySelectorAll<HTMLButtonElement>('.statblock-actions > button.statblock-action.ev-pill')];
		expect(buttons.map(b => b.textContent)).toEqual(['Add to fight', 'Copy reference']);
		expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual(['Add to fight', 'Copy `5e:Goblin` to paste into any note']);
		expect(buttons[0].classList.contains('mod-cta')).toBe(true);
		expect(buttons[0].querySelector('.ev-pill-icon')).not.toBeNull();
		buttons.forEach(b => b.click());
		expect(ran).toEqual(['add', 'copy']);
	});

	it('gives an action with more ways to do it a ▾ beside it, in one split group', () => {
		const el = document.body.createDiv();
		const ran: string[] = [];
		renderActionBar(el, [{ label: 'Add', cls: 'mod-cta', onClick: () => ran.push('add'), menu: () => ran.push('menu') }]);
		const split = el.querySelector('.statblock-actions > .statblock-split.mod-cta')!;
		expect(split).not.toBeNull();
		const more = split.querySelector<HTMLButtonElement>('.statblock-action-more')!;
		expect(more.getAttribute('aria-label')).toBe('More ways to add');
		expect(more.classList.contains('mod-cta')).toBe(true);
		more.click();
		split.querySelector<HTMLButtonElement>('.statblock-action:not(.statblock-action-more)')!.click();
		expect(ran).toEqual(['menu', 'add']);
	});

	it("doesn't let a click reach the card under it (a hover card, a row)", () => {
		const el = document.body.createDiv();
		let under = 0;
		el.addEventListener('click', () => under++);
		renderActionBar(el, [{ label: 'Open note', onClick: () => undefined }]);
		el.querySelector<HTMLButtonElement>('button')!.click();
		expect(under).toBe(0);
	});

	it('draws nothing without actions', () => {
		const el = document.body.createDiv();
		expect(renderActionBar(el, [])).toBeNull();
		expect(renderActionBar(el, undefined)).toBeNull();
		expect(el.childElementCount).toBe(0);
	});

	it("is the same bar under 5e's stat block, menus included", () => {
		const el = document.body.createDiv();
		const m = { name: 'Goblin', size: 'Small', type: 'Humanoid', ac: 15, hp: 7, speed: '30 ft.', cr: '1/4', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as unknown as Dnd5eMonster;
		renderStatblock5e(el, m, { app: {} as never, sourcePath: '', variant: 'hover', actions: [{ label: 'Add to fight', cls: 'mod-cta', onClick: () => undefined, menu: () => undefined }] });
		expect(el.querySelector('.dnd5e-statblock .statblock-actions .statblock-split .statblock-action-more')).not.toBeNull();
		expect(el.querySelector('.statblock-action')?.getAttribute('aria-label')).toBe('Add to fight');
	});
});
