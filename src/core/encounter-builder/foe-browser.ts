// A game's compendium as the encounter builder's list of monsters: core's browser with the game's entries, a click
// or Enter adding one ("3 goblin" adds three), and each row saying how many are in. A game's guide returns this from
// `picker`.

import { Component, setIcon } from 'obsidian';
import { BrowserOptions, CompendiumBrowser, CompendiumSource } from '../compendium/browser';
import type { CompendiumEntry } from '../compendium/query';
import { evIcon } from '../icons';
import { drawMakes, makes } from './makes';
import type { EncounterHost, FoePicker } from './guide';

export interface FoeBrowserOptions<E extends CompendiumEntry, S extends string> {
	segment: S;
	only: (e: E) => boolean;
	/** The name that goes in the block. */
	name: (e: E) => string;
	placeholder?: string;
}

class FoeBrowser<E extends CompendiumEntry, S extends string, D> extends Component implements FoePicker {
	private browser: CompendiumBrowser<E, S, D>;
	/** What each row would add, for what it makes of the encounter. */
	private rows = new WeakMap<Element, { name: string; count: number }>();

	constructor(private el: HTMLElement, source: CompendiumSource<E, S, D>, private host: EncounterHost, private o: FoeBrowserOptions<E, S>) {
		super();
		const options: BrowserOptions<E, S, D> = {
			segments: [o.segment], segment: o.segment, only: o.only, lore: false, clickPicks: true, counts: true, detail: false, hints: false, placeholder: o.placeholder,
			primary: () => ({ label: 'Add', run: (e, _ev, n) => host.add({ name: o.name(e) }, n) }),
			decorate: (e, row, count) => {
				this.rows.set(row, { name: o.name(e), count });
				const line = row.querySelector<HTMLElement>('.nimble-cmpx-row-pills');
				line?.prepend(line.createSpan({ cls: 'ev-rate xb-makes' }));
				line?.addClass('is-rated');
				row.createDiv({ cls: 'xb-row-in', attr: { 'data-foe': o.name(e) } });
				this.mark(row);
			},
			rowButton: (e) => ({ icon: evIcon('eye'), label: 'Stat block  ⌥↵', run: () => host.peek({ name: o.name(e) }) }),
			// With a stat block open, the keys walk through them.
			onMove: (e) => { if (host.peeked() !== undefined && host.peeked() !== o.name(e)) host.peek({ name: o.name(e) }); },
		};
		const browser = this.browser = this.addChild(new CompendiumBrowser<E, S, D>(el, source, options));
		// Alt+Enter: the stat block of the row the keys are on.
		this.registerDomEvent(el, 'keydown', (ev) => {
			if (ev.key !== 'Enter' || !ev.altKey || ev.isComposing) return;
			ev.preventDefault();
			ev.stopPropagation();
			const e = browser.current;
			if (e) host.peek({ name: o.name(e) });
		}, { capture: true });
	}

	focus(): void { this.browser.focus(); }

	/** Only the counts and what each row makes of the encounter are drawn again, so the list stays where it's scrolled. */
	update(): void { this.mark(this.el); }

	private mark(root: HTMLElement): void {
		const host = this.host;
		const now = host.difficulty();
		const rows = root.matches('.nimble-cmpx-row') ? [root] : [...root.querySelectorAll<HTMLElement>('.nimble-cmpx-row')];
		for (const row of rows) {
			const r = this.rows.get(row);
			const el = row.querySelector<HTMLElement>('.xb-makes');
			if (!r || !el) continue;
			const then = host.withAdded(r, r.count);
			drawMakes(el, then && makes(then, now, `${r.count} × ${r.name}`));
		}
		root.querySelectorAll<HTMLElement>('.xb-row-in').forEach((el) => {
			const name = el.dataset.foe ?? '';
			const n = this.host.countOf(name);
			const row = el.closest('.nimble-cmpx-row');
			row?.toggleClass('is-peeked', this.host.peeked()?.toLowerCase() === name.toLowerCase());
			if (el.dataset.n === String(n)) return;
			el.dataset.n = String(n);
			el.empty();
			row?.toggleClass('is-in', n > 0);
			if (!n) return;
			const less = el.createEl('button', { cls: 'xb-key', attr: { 'aria-label': `One fewer ${name}`, tabindex: '-1' } });
			setIcon(less, evIcon('minus'));
			less.addEventListener('mousedown', (ev) => ev.preventDefault());
			less.addEventListener('click', (ev) => { ev.stopPropagation(); this.host.add({ name }, -1); });
			el.createSpan({ cls: 'xb-row-n', text: String(n) });
		});
	}
}

export function foeBrowser<E extends CompendiumEntry, S extends string, D>(el: HTMLElement, source: CompendiumSource<E, S, D>, host: EncounterHost, o: FoeBrowserOptions<E, S>): FoePicker {
	return new FoeBrowser(el, source, host, o);
}
