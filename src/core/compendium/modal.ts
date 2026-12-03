// The compendium as a dialog, already set to what the caller needs (a monster
// for the fight, a spell for a sheet, the search-everything command), in every
// game. The same browser as the Compendium tab: smart search, typed filters,
// sorting, the page of the selected entry beside the list, the search focused
// the moment it opens and Enter (or a click on a row) doing the job. A game
// gives its browser and look; see "The compendium is the picker" in
// CLAUDE_CODE_GUIDE.md.

import { App, EventRef, Modal } from 'obsidian';
import { applyLook } from '../look';
import type { BrowserOptions, CompendiumBrowser } from './browser';
import type { CompendiumEntry } from './query';

export interface PickOptions<E extends CompendiumEntry, S extends string = string> {
	/** Heading over the search: "Add to the encounter", "Add a spell". */
	title: string;
	segment: S;
	/** More than one tab: a segmented control. */
	segments?: S[];
	/** Only these entries, on top of the tab. */
	only?: (e: E) => boolean;
	/** Enter, or a click on a row. The dialog closes first, so an editor can take focus back. `count` is a leading "3 goblin" when `counts`. */
	pick: (e: E, count: number, ev: KeyboardEvent | MouseEvent) => void;
	pickLabel: string;
	/** Cmd/Ctrl+Enter: pick and keep the dialog open (several at once). */
	keep?: { label: string; run: (e: E, count: number) => void };
	/** Listed first, with a chip for just them (a caster's own class list). */
	prefer?: BrowserOptions<E, S>['prefer'];
	/** Already chosen: tagged and listed last. */
	isTaken?: BrowserOptions<E, S>['isTaken'];
	/** "Add “what you typed”" for things not in the compendium. */
	custom?: { label: (text: string) => string; run: (text: string) => void };
	counts?: boolean;
	/** A trailing button on each row (Add and keep going). */
	rowButton?: BrowserOptions<E, S>['rowButton'];
	/** Extra bits on a row. */
	decorate?: BrowserOptions<E, S>['decorate'];
	/** The line over the list, and what else redraws it. */
	status?: { draw: NonNullable<BrowserOptions<E, S>['status']>; watch: (redraw: () => void) => EventRef[] };
	query?: string;
	placeholder?: string;
	/** The note it's for: in a campaign you play in, creatures are lore. */
	path?: string;
	/** Runs when the dialog closes without a pick (Escape). */
	onCancel?: () => void;
}

/** What a game gives the dialog. */
export interface PickerGame<E extends CompendiumEntry, S extends string, D> {
	/** Its look (`applyLook`). */
	system: string;
	/** Classes on the modal beside `ev-cmpx-modal`. */
	cls?: string[];
	/** Players' view: creatures as lore. */
	lore: boolean;
	/** The game's browser, with the dialog's options. */
	browser(parent: HTMLElement, o: BrowserOptions<E, S, D>): CompendiumBrowser<E, S, D>;
	/** The game's options for an entry's page. */
	detail: D;
}

/** The options a picker gives the browser: one tab or several, Enter picks and closes, Cmd/Ctrl+Enter keeps it open. Pure. */
export function pickerOptions<E extends CompendiumEntry, S extends string, D>(
	o: PickOptions<E, S>, lore: boolean, detail: D,
	done: { close: () => void; picked: () => void; refresh: () => void },
): BrowserOptions<E, S, D> {
	const custom = o.custom;
	const keep = o.keep;
	return {
		segments: o.segments ?? [o.segment],
		segment: o.segment,
		only: o.only,
		lore,
		clickPicks: true,
		counts: o.counts,
		prefer: o.prefer,
		isTaken: o.isTaken,
		rowButton: o.rowButton,
		decorate: o.decorate,
		status: o.status?.draw,
		query: o.query,
		placeholder: o.placeholder,
		primary: () => ({ label: o.pickLabel, run: (e, ev, n) => { done.picked(); done.close(); o.pick(e, n, ev); } }),
		secondary: keep ? () => ({ label: keep.label, run: (e, _ev, n) => { keep.run(e, n); window.setTimeout(done.refresh, 250); } }) : undefined,
		custom: custom ? {
			label: custom.label,
			run: (text, ev) => {
				if (ev.metaKey || ev.ctrlKey) { custom.run(text); return; }
				done.picked();
				done.close();
				custom.run(text);
			},
		} : undefined,
		detail,
	};
}

export class CompendiumPickerModal<E extends CompendiumEntry, S extends string = string, D = unknown> extends Modal {
	private browser: CompendiumBrowser<E, S, D> | null = null;
	private picked = false;

	constructor(app: App, protected o: PickOptions<E, S>, private game: () => PickerGame<E, S, D>) {
		super(app);
	}

	onOpen(): void {
		const o = this.o;
		const game = this.game();
		this.modalEl.addClass('ev-cmpx-modal', ...(game.cls ?? []));
		applyLook(this.modalEl, game.system);
		this.titleEl.setText(o.title);
		const browser = game.browser(this.contentEl, pickerOptions(o, game.lore, game.detail, {
			close: () => this.close(),
			picked: () => { this.picked = true; },
			refresh: () => this.browser?.update(),
		}));
		this.browser = browser;
		browser.load();
		for (const ref of o.status?.watch(() => browser.drawStatus()) ?? []) browser.registerEvent(ref);
		// Focused and ready to type, whatever opened it.
		window.setTimeout(() => browser.focus(), 0);
	}

	onClose(): void {
		this.browser?.unload();
		this.browser = null;
		this.contentEl.empty();
		if (!this.picked) this.o.onCancel?.();
	}
}
