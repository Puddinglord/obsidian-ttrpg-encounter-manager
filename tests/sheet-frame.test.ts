import { afterEach, describe, expect, it } from 'vitest';
import { SheetMemory, sheetTarget } from '../src/core/sheet-def';
import { holdFocus, holdScroll } from '../src/core/sheet-frame';

// Obsidian's cross-window instanceof, which the DOM stub doesn't add.
const proto = Node.prototype as unknown as { instanceOf?: (type: unknown) => boolean };
proto.instanceOf ??= function (this: Node, type: unknown) { return this instanceof (type as typeof Node); };

describe('SheetMemory', () => {
	const memory = () => new SheetMemory<{ propsShown: boolean; tab: string; open: Set<string> }>(() => ({ propsShown: false, tab: 'actions', open: new Set() }));

	it('keeps one state per note, made the first time it is asked for', () => {
		const m = memory();
		const a = m.of('Heroes/Ilse.md');
		a.tab = 'spells';
		a.open.add('Arcane Recovery');
		expect(m.of('Heroes/Ilse.md')).toBe(a);
		expect(m.of('Heroes/Tobren.md')).not.toBe(a);
		expect(m.of('Heroes/Tobren.md').tab).toBe('actions');
	});

	it('moves the whole state with a renamed note', () => {
		const m = memory();
		const a = m.of('Heroes/Ilse.md');
		a.propsShown = true;
		a.tab = 'features';
		m.move('Heroes/Ilse.md', 'Heroes/Ilse Vane.md');
		expect(m.of('Heroes/Ilse Vane.md')).toBe(a);
		// The old path starts fresh: a new note there is a different hero.
		expect(m.of('Heroes/Ilse.md')).not.toBe(a);
	});

	it('ignores a rename it knows nothing about', () => {
		const m = memory();
		m.move('Nowhere.md', 'Somewhere.md');
		expect(m.of('Somewhere.md').propsShown).toBe(false);
	});
});

describe('sheetTarget', () => {
	it('is the note the block is in when the block names none', () => {
		expect(sheetTarget('')).toBeNull();
		expect(sheetTarget('\n')).toBeNull();
	});

	it('reads character: or note:, with or without a wiki link, alias or quotes', () => {
		expect(sheetTarget('character: [[Ilse Vane]]')).toBe('Ilse Vane');
		expect(sheetTarget('note: [[Heroes/Ilse Vane|Ilse]]')).toBe('Heroes/Ilse Vane');
		expect(sheetTarget('Character: "Ilse Vane"')).toBe('Ilse Vane');
		expect(sheetTarget('  character:   Tobren Kask  ')).toBe('Tobren Kask');
	});
});

describe('holdScroll', () => {
	afterEach(() => { document.body.empty(); });

	it('puts back what scrolled around the sheet, and holds its height while it redraws', () => {
		const scroller = document.body.createDiv();
		const root = scroller.createDiv();
		scroller.scrollTop = 120;
		Object.defineProperty(root, 'offsetHeight', { value: 640 });
		const done = holdScroll(root);
		expect(root.style.getPropertyValue('--ev-held-height')).toBe('640px');
		root.empty();
		scroller.scrollTop = 0;
		done();
		expect(scroller.scrollTop).toBe(120);
		expect(root.style.getPropertyValue('--ev-held-height')).toBe('');
	});
});

describe('holdFocus', () => {
	afterEach(() => { document.body.empty(); });

	const draw = (root: HTMLElement, values: string[]) => {
		root.empty();
		for (const v of values) {
			const input = root.createEl('input', { type: 'text' });
			input.value = v;
			input.dataset.drawn = v;
		}
		return [...root.querySelectorAll('input')];
	};

	it('keeps the field you are in, its caret and what you typed, across a redraw', () => {
		const root = document.body.createDiv();
		const [, second] = draw(root, ['Ilse', 'Elf']);
		second.focus();
		second.value = 'Elfish';
		second.setSelectionRange(3, 3);
		const done = holdFocus(root);
		const [, again] = draw(root, ['Ilse', 'Elf']);
		done();
		expect(document.activeElement).toBe(again);
		expect(again.value).toBe('Elfish');
		expect([again.selectionStart, again.selectionEnd]).toEqual([3, 3]);
	});

	it('takes the note\'s value when nothing was typed', () => {
		const root = document.body.createDiv();
		const [first] = draw(root, ['Ilse']);
		first.focus();
		const done = holdFocus(root);
		const [again] = draw(root, ['Ilse Vane']);
		done();
		expect(again.value).toBe('Ilse Vane');
		expect(document.activeElement).toBe(again);
	});

	it('does nothing when focus is outside the sheet', () => {
		const root = document.body.createDiv();
		const outside = document.body.createEl('input');
		draw(root, ['Ilse']);
		outside.focus();
		const done = holdFocus(root);
		draw(root, ['Ilse']);
		done();
		expect(document.activeElement).toBe(outside);
	});
});
