import { describe, expect, it } from 'vitest';
import { diceHandler, diceRoller, rollLabel, wireDice } from '../src/core/dice-click';
import { appendRichText } from '../src/core/markdown';
import { renderStatblock5e } from '../src/systems/dnd5e/render';
import type { Dnd5eMonster } from '../src/systems/dnd5e/types';

type Rolled = [string, string, string | undefined];

function fakePlugin(clickableDice: boolean) {
	const rolls: Rolled[] = [];
	const plugin = {
		settings: { clickableDice },
		rollDice: (expression: string, label: string, kind?: string, _forced?: number[], onLanded?: (entry: { id: string; time: number; label: string; expression: string; total: number; detail: string }) => void) => {
			rolls.push([expression, label, kind]);
			onLanded?.({ id: '1', time: 0, label, expression, total: 1, detail: '' });
			return null;
		},
	} as never;
	return { plugin, rolls };
}

const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('wireDice', () => {
	it('makes a focusable, labelled button that rolls on click, Enter and Space', () => {
		const el = document.body.createSpan({ text: '2d6+2' });
		let n = 0;
		wireDice(el, '2d6+2', () => n++);
		expect(el.getAttribute('role')).toBe('button');
		expect(el.getAttribute('tabindex')).toBe('0');
		expect(el.getAttribute('aria-label')).toBe('Roll 2d6+2');
		expect(el.classList.contains('is-clickable')).toBe(true);
		el.click();
		key(el, 'Enter');
		key(el, ' ');
		key(el, 'a');
		expect(n).toBe(3);
	});

	it("doesn't let the click reach what's under it (a row that opens, a card that closes)", () => {
		const row = document.body.createDiv();
		const el = row.createSpan({ text: '1d4' });
		let under = 0;
		row.addEventListener('click', () => under++);
		wireDice(el, '1d4', () => undefined);
		el.click();
		expect(under).toBe(0);
	});
});

describe('the Clickable dice setting', () => {
	it('rolls through the plugin with the label and the kind', () => {
		const { plugin, rolls } = fakePlugin(true);
		diceRoller(plugin)!('1d20+4', 'Goblin: Scimitar');
		const wire = diceHandler(plugin)!;
		const el = document.body.createSpan();
		wire(el, '2d6', 'Ogre: Club', 'attack');
		el.click();
		expect(rolls).toEqual([['1d20+4', 'Goblin: Scimitar', 'effect'], ['2d6', 'Ogre: Club', 'attack']]);
	});

	it('off: nothing to wire, so dice stay plain text', () => {
		const { plugin } = fakePlugin(false);
		expect(diceRoller(plugin)).toBeUndefined();
		expect(diceHandler(plugin)).toBeUndefined();
		const dice = diceHandler(plugin);
		const p = document.body.createDiv();
		appendRichText(p, 'Deals 1d6 damage.', { onDice: dice && ((el, e) => dice(el, e, '', 'effect')) });
		expect(p.textContent).toBe('Deals 1d6 damage.');
		expect(p.querySelector('[role="button"], [tabindex]')).toBeNull();
	});

	it('runs `after` once the roll is made (the tracker clears a prompt)', () => {
		const { plugin, rolls } = fakePlugin(true);
		const seen: number[] = [];
		const el = document.body.createSpan();
		diceHandler(plugin, () => seen.push(rolls.length))!(el, '1d8', 'x', 'effect');
		el.click();
		expect(seen).toEqual([1]);
	});

	it('passes landed entry and element to `landed` callback', () => {
		const { plugin } = fakePlugin(true);
		const got: Array<{ expr: string; el: HTMLElement }> = [];
		const el = document.body.createSpan();
		diceHandler(plugin, undefined, (entry, span) => got.push({ expr: entry.expression, el: span }))!(el, '2d6', 'Goblin: Claws', 'attack');
		el.click();
		expect(got).toEqual([{ expr: '2d6', el }]);
	});
});

describe("5e's stat block", () => {
	const goblin = {
		name: 'Goblin', size: 'Small', type: 'Humanoid', ac: 15, hp: 7, hpFormula: '2d6', speed: '30 ft.', cr: '1/4',
		abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
		actions: [{ name: 'Scimitar', desc: 'Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.' }],
	} as unknown as Dnd5eMonster;

	it('wires every roll the same way: attack bonus, damage dice and hit points', () => {
		const rolls: string[] = [];
		const el = document.body.createDiv();
		renderStatblock5e(el, goblin, { app: {} as never, sourcePath: '', variant: 'block', onRoll: (e) => rolls.push(e) });
		const dice = [...el.querySelectorAll<HTMLElement>('.is-clickable')];
		expect(dice.length).toBeGreaterThanOrEqual(3);
		for (const d of dice) {
			expect(d.getAttribute('tabindex')).toBe('0');
			expect(d.getAttribute('aria-label')).toMatch(/^Roll /);
			key(d, ' ');
		}
		expect(rolls).toEqual(expect.arrayContaining(['2d6', '1d20+4', '1d6+2']));
	});

	it('without onRoll (the setting off), no dice are buttons', () => {
		const el = document.body.createDiv();
		renderStatblock5e(el, goblin, { app: {} as never, sourcePath: '', variant: 'block' });
		expect(el.querySelectorAll('[role="button"]').length).toBe(0);
	});
});


describe('what a roll is called', () => {
	it('is who and what, the same in every game', () => {
		expect(rollLabel('Thorga', 'STR save')).toBe('Thorga: STR save');
		expect(rollLabel('Goblin', '')).toBe('Goblin');
	});
});
