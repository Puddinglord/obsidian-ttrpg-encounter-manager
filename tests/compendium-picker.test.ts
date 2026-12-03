import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', async () => ({
	// The test stand-ins for the rest of the API (the games' imports), then these.
	...(await import('./obsidian-stub')),
	Modal: class { constructor(public app?: unknown) {} open() {} close() {} },
	FuzzySuggestModal: class {},
	Menu: class {},
	Notice: class {},
	TFile: class {},
	normalizePath: (p: string) => p,
	setIcon: () => undefined,
}));

import { CompendiumPickerModal, PickerGame, pickerOptions, PickOptions } from '../src/core/compendium/modal';
import type { BrowserOptions, CompendiumBrowser } from '../src/core/compendium/browser';
import type { CompendiumEntry } from '../src/core/compendium/query';
import { CompendiumModal } from '../src/systems/nimble/compendium-modal';
import { Compendium5eModal } from '../src/systems/dnd5e/compendium-modal';

type E = CompendiumEntry & { name: string };
const goblin = { id: 'monster:goblin', name: 'Goblin' } as unknown as E;
const click = new MouseEvent('click');

function calls() {
	const log: string[] = [];
	return { log, done: { close: () => log.push('close'), picked: () => log.push('picked'), refresh: () => log.push('refresh') } };
}

describe("a picker's options", () => {
	it('one tab unless given more, rows pick on click, the lore and the page options passed through', () => {
		const o: PickOptions<E> = { title: 'Add', segment: 'monsters', pickLabel: 'Add', pick: () => undefined };
		const b = pickerOptions(o, true, { extra: 1 }, calls().done);
		expect(b.segments).toEqual(['monsters']);
		expect(b.clickPicks).toBe(true);
		expect(b.lore).toBe(true);
		expect(b.detail).toEqual({ extra: 1 });
		expect(b.secondary).toBeUndefined();
		expect(b.custom).toBeUndefined();
	});

	it('Enter marks it picked and closes before picking, so an editor can take focus back', () => {
		const { log, done } = calls();
		const o: PickOptions<E> = { title: 'Add', segment: 'all', pickLabel: 'Add', pick: (e, n) => log.push(`pick ${e.name} ×${n}`) };
		pickerOptions(o, false, {}, done).primary(goblin)!.run(goblin, click, 3);
		expect(log).toEqual(['picked', 'close', 'pick Goblin ×3']);
	});

	it('Cmd/Ctrl+Enter keeps it open and redraws the list after', () => {
		vi.useFakeTimers();
		const { log, done } = calls();
		const o: PickOptions<E> = { title: 'Add', segment: 'all', pickLabel: 'Add', pick: () => undefined, keep: { label: 'Add and keep open', run: (e) => log.push(`keep ${e.name}`) } };
		const keep = pickerOptions(o, false, {}, done).secondary!(goblin)!;
		expect(keep.label).toBe('Add and keep open');
		keep.run(goblin, click, 1);
		vi.runAllTimers();
		vi.useRealTimers();
		expect(log).toEqual(['keep Goblin', 'refresh']);
	});

	it('"Add what you typed" closes, unless Cmd/Ctrl is held', () => {
		const { log, done } = calls();
		const o: PickOptions<E> = { title: 'Add', segment: 'all', pickLabel: 'Add', pick: () => undefined, custom: { label: (t) => `Add “${t}”`, run: (t) => log.push(`custom ${t}`) } };
		const custom = pickerOptions(o, false, {}, done).custom!;
		expect(custom.label('Torch')).toBe('Add “Torch”');
		custom.run('Torch', new MouseEvent('click', { metaKey: true }));
		custom.run('Rope', click);
		expect(log).toEqual(['custom Torch', 'picked', 'close', 'custom Rope']);
	});
});

describe('the dialog', () => {
	function fakeBrowser() {
		return { load: vi.fn(), focus: vi.fn(), unload: vi.fn(), update: vi.fn(), drawStatus: vi.fn(), registerEvent: vi.fn() };
	}

	function open<D>(o: PickOptions<E>, game: PickerGame<E, string, D>) {
		const m = new CompendiumPickerModal<E, string, D>({} as never, o, () => game);
		const host = m as unknown as { modalEl: HTMLElement; titleEl: HTMLElement; contentEl: HTMLElement };
		host.modalEl = document.body.createDiv();
		host.titleEl = host.modalEl.createDiv();
		host.contentEl = host.modalEl.createDiv();
		m.onOpen();
		return { m, ...host };
	}

	it("wears the game's look, titles itself, and Escape (closing without a pick) cancels", () => {
		const browser = fakeBrowser();
		let seen: BrowserOptions<E, string, unknown> | undefined;
		const onCancel = vi.fn();
		const { m, modalEl, titleEl } = open<unknown>({ title: 'Add a spell', segment: 'spells', pickLabel: 'Add', pick: () => undefined, onCancel }, {
			system: 'dnd5e', cls: ['dnd5e-cmpx-modal'], lore: false, detail: {},
			browser: (_p, o) => { seen = o; return browser as unknown as CompendiumBrowser<E, string, unknown>; },
		});
		expect(modalEl.classList.contains('ev-cmpx-modal')).toBe(true);
		expect(modalEl.classList.contains('dnd5e-cmpx-modal')).toBe(true);
		expect(modalEl.classList.contains('ev-sys-dnd5e')).toBe(true);
		expect(titleEl.textContent).toBe('Add a spell');
		expect(seen?.segment).toBe('spells');
		expect(browser.load).toHaveBeenCalled();
		m.onClose();
		expect(browser.unload).toHaveBeenCalled();
		expect(onCancel).toHaveBeenCalledTimes(1);
	});

	it("doesn't cancel after a pick", () => {
		const browser = fakeBrowser();
		let seen: BrowserOptions<E, string, unknown> | undefined;
		const onCancel = vi.fn();
		const { m } = open<unknown>({ title: 'Add', segment: 'all', pickLabel: 'Add', pick: () => undefined, onCancel }, {
			system: 'nimble', lore: false, detail: {},
			browser: (_p, o) => { seen = o; return browser as unknown as CompendiumBrowser<E, string, unknown>; },
		});
		seen!.primary(goblin)!.run(goblin, click, 1);
		m.onClose();
		expect(onCancel).not.toHaveBeenCalled();
	});
});

describe('both games ask about the note the picker is for', () => {
	const plugin = () => ({ app: {}, hideStats: vi.fn((_m: string, view?: string) => view === 'Players/Session.md') });

	it('Nimble: a note in a campaign you play in looks creatures up as lore', () => {
		const p = plugin();
		const m = new CompendiumModal(p as never, { title: 'Insert', segment: 'all', pickLabel: 'Insert', pick: () => undefined, path: 'Players/Session.md' });
		const game = (m as unknown as { game: () => PickerGame<E, string, unknown> }).game();
		expect(p.hideStats).toHaveBeenCalledWith('', 'Players/Session.md');
		expect(game.lore).toBe(true);
		expect(game.system).toBe('nimble');
	});

	it('5e: the same', () => {
		const p = plugin();
		const rt = { plugin: p, edition: () => '2024' };
		const m = new Compendium5eModal(rt as never, { title: 'Add', segment: 'monsters', pickLabel: 'Add', pick: () => undefined, path: 'Players/Session.md' });
		const game = (m as unknown as { game: () => PickerGame<E, string, unknown> }).game();
		expect(p.hideStats).toHaveBeenCalledWith('', 'Players/Session.md');
		expect(game.lore).toBe(true);
		expect(game.system).toBe('dnd5e');
	});
});
