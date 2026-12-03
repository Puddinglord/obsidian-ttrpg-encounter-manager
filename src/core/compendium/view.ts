// A game's Compendium tab: core's browser in a workspace tab. Everything the
// games' tabs share lives here: the narrow layout (the list or the page, never
// both, below COMPENDIUM_SPLIT_MIN), a debounced refresh when the game's data
// changes, a rebuild when the active campaign switches between running and
// playing, back/forward through the leaf's history, and the place the tab was
// at when the workspace is saved and loaded again.
//
// A game extends CompendiumTabView with what's its own: its view type, title
// and icon, its look and classes, the browser (its source and actions), the
// events it refreshes on, and any state of its own (5e's edition).

import { debounce, ItemView, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { applyLook } from '../look';
import { BrowserSnapshot, COMPENDIUM_SPLIT_MIN, CompendiumBrowser } from './browser';
import type { CompendiumEntry } from './query';
import { isNarrow, readSnapshot } from './view-state';

/** What the tab hands the game's browser: the game adds its source and actions. */
export interface TabBrowserOptions<S extends string> {
	segment: S;
	lore: boolean;
	onNarrowShow: (detail: boolean) => void;
	navigate: (to: BrowserSnapshot<S>) => void;
}

export abstract class CompendiumTabView<E extends CompendiumEntry, S extends string = string, D = unknown> extends ItemView {
	protected browser: CompendiumBrowser<E, S, D> | null = null;
	protected layout: HTMLElement | null = null;
	protected narrow = false;
	/** Players see creatures as lore; the tab is rebuilt when that changes. */
	protected lore = false;
	/** The next setState is our own move to an entry: record it in back/forward history. */
	private recording = false;
	/** Where to go once the browser exists (a tab restored with the workspace). */
	private pendingState: BrowserSnapshot<S> | null = null;

	/** The game's look (`applyLook`). */
	protected abstract readonly look: string;
	/** The tab a new tab opens on. */
	protected abstract readonly defaultSegment: S;
	/** Classes on the tab's content, beside the shared `ev-bestiary ev-compendium`. */
	protected readonly rootClasses: string[] = [];

	/** The game's browser in the layout, with the tab's options. */
	protected abstract createBrowser(layout: HTMLElement, o: TabBrowserOptions<S>): CompendiumBrowser<E, S, D>;
	/** Register the events that change the game's entries; `refresh` is debounced. */
	protected abstract watch(refresh: () => void): void;
	/** Forget built entries before a refresh. */
	protected abstract invalidate(): void;
	/** Above the layout (5e's edition picker). */
	protected drawTop(_root: HTMLElement): void { /* nothing by default */ }
	/** After the browser is built (Nimble's attribution in the side). */
	protected drawAfter(_layout: HTMLElement): void { /* nothing by default */ }
	/** The game's own part of the saved state (5e's edition). */
	protected extraState(): Record<string, unknown> { return {}; }
	/** Take the game's own part of a saved state; true when the tab must be rebuilt for it. */
	protected applyExtraState(_state: Record<string, unknown>): boolean { return false; }

	constructor(leaf: WorkspaceLeaf, protected plugin: EmberVaultPlugin) {
		super(leaf);
		// Not a navigation view: notes opened from here go to their own tab instead of replacing the compendium.
		// Back/forward still work: setState records our own moves in the leaf's history.
		this.navigation = false;
	}

	getState(): Record<string, unknown> {
		const snap = this.browser?.snapshot();
		return { ...super.getState(), ...this.extraState(), ...(snap ?? {}) };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const snap = readSnapshot<S>(state, this.defaultSegment);
		const rebuild = !!state && typeof state === 'object' && this.applyExtraState(state as Record<string, unknown>);
		if (rebuild && this.browser) {
			if (snap) this.pendingState = snap;
			this.build();
		} else if (snap) {
			if (this.browser) this.browser.restore(snap);
			else this.pendingState = snap;
		}
		if (this.recording) { result.history = true; this.recording = false; }
		await super.setState(state, result);
	}

	/** Go to a place in the compendium through the leaf, so Back returns to where we were. */
	protected navigate(to: BrowserSnapshot<S>): void {
		// Obsidian keeps history only for navigable views, but a navigable view is also where it opens
		// notes ("Open note", a link in an NPC's page). So the tab is navigable just while it records a move.
		this.recording = true;
		this.navigation = true;
		void this.leaf.setViewState({ type: this.getViewType(), state: { ...this.extraState(), ...to }, active: true })
			.finally(() => { this.navigation = false; });
	}

	async onOpen(): Promise<void> {
		const refresh = debounce(() => { this.invalidate(); this.browser?.update(); }, 300, true);
		this.watch(refresh);
		// Switching between a campaign you run and one you play in changes what's shown.
		this.registerEvent(this.plugin.campaigns.on('changed', () => { if (this.plugin.hideStats() !== this.lore) this.build(); else refresh(); }));
		this.build();
		const ro = new ResizeObserver(() => this.checkWidth());
		ro.observe(this.containerEl);
		this.register(() => ro.disconnect());
	}

	async onClose(): Promise<void> {
		if (this.browser) this.removeChild(this.browser);
		this.browser = null;
	}

	private checkWidth(): void {
		const narrow = isNarrow(this.containerEl.clientWidth, COMPENDIUM_SPLIT_MIN);
		if (narrow === this.narrow) return;
		this.narrow = narrow;
		this.layout?.toggleClass('is-narrow', narrow);
	}

	/** Narrow layout: the list or the selected entry. */
	private showPane(detail: boolean): void {
		this.layout?.toggleClass('show-detail', detail);
		if (detail) this.layout?.querySelector('.ev-cmpx-detail')?.scrollTo({ top: 0 });
	}

	/** Show one entry by id ("monster:goblin", "spell:Fireball"). */
	select(id: string): void {
		this.browser?.select(id);
	}

	/** Switch tab and search, as if typed. */
	search(segment?: S, query?: string): void {
		if (!this.browser) return;
		if (segment) this.browser.setSegment(segment, false);
		this.browser.setQuery(query ?? '');
		this.browser.update();
		this.browser.focus();
	}

	/** Draw the tab again where it was (its tab, search, sorts and entry), for a change of the game's own (5e's edition). */
	protected rebuildInPlace(): void {
		const snap = this.browser?.snapshot();
		if (snap) this.pendingState = snap;
		this.build();
	}

	/** Draw the tab again, keeping the tab it's on (and going where a restored state says). */
	protected build(): void {
		const root = this.contentEl;
		root.empty();
		root.addClass('ev-bestiary', 'ev-compendium', ...this.rootClasses);
		applyLook(root, this.look);
		const prev = this.browser?.currentSegment;
		if (this.browser) this.removeChild(this.browser);
		this.browser = null;
		this.lore = this.plugin.hideStats();
		root.toggleClass('is-lore', this.lore);
		this.drawTop(root);
		const layout = this.layout = root.createDiv({ cls: 'ev-cmpx-layout' });
		layout.toggleClass('is-narrow', this.narrow);
		const browser = this.createBrowser(layout, {
			segment: prev ?? this.defaultSegment,
			lore: this.lore,
			onNarrowShow: (d) => this.showPane(d && this.narrow),
			navigate: (to) => this.navigate(to),
		});
		this.browser = this.addChild(browser);
		this.drawAfter(layout);
		if (this.pendingState) { browser.restore(this.pendingState); this.pendingState = null; }
		window.setTimeout(() => browser.focus(), 0);
	}
}

/**
 * Show a game's Compendium tab, the one way every game opens it: the open tab where it was (its place and
 * search kept), else a new tab; on a tab and with a search only when they're asked for.
 */
export async function openCompendiumTab<S extends string>(plugin: EmberVaultPlugin, type: string, o: { segment?: S; query?: string } = {}): Promise<WorkspaceLeaf> {
	const ws = plugin.app.workspace;
	let leaf = ws.getLeavesOfType(type)[0];
	if (!leaf) {
		leaf = ws.getLeaf('tab');
		await leaf.setViewState({ type, active: true });
	}
	await ws.revealLeaf(leaf);
	const view = leaf.view;
	if (view instanceof CompendiumTabView && (o.segment || o.query !== undefined)) (view as CompendiumTabView<CompendiumEntry, S>).search(o.segment, o.query);
	return leaf;
}
