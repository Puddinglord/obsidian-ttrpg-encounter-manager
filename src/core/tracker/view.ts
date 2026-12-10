// A tracker panel's frame, the same in every game: it redraws when the fight changes (never under a finger
// that's down), keeps its scroll and the focused row across a redraw, answers the flow keys (↑↓, Enter,
// Space, Z), shows a note instead of the fight in a campaign you play in (and redraws when you switch), and
// puts its popovers away when it closes. Each game draws the fight itself (`draw`).

import { EventRef, ItemView, WorkspaceLeaf } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { holdRedraws } from '../hold-redraws';
import { applyLook } from '../look';
import { closePopover } from '../popover';
import { flowKeys, FlowKeyHandlers } from './flow';
import { MiniPlayer } from '../music/mini';

export interface TrackerFrame {
	/** The game, for its look. */
	system: string;
	/** The game's class on the panel ("dnd5e-tracker"). */
	cls: string;
}

export abstract class TrackerView extends ItemView {
	/** What Space and the footer's main button do right now: `draw` sets it. */
	protected primaryRun: (() => void) | null = null;
	/** Whether the last render was the player's note. */
	private playerShown = false;
	/** The fight's music, at the top while it plays. */
	private mini: MiniPlayer | null = null;

	constructor(leaf: WorkspaceLeaf, protected readonly plugin: EmberVaultPlugin, private readonly frame: TrackerFrame) {
		super(leaf);
	}

	/** The events that change what the tracker shows: each calls `changed` (or redraws a part itself). */
	protected abstract watch(changed: () => void): EventRef[];
	/** Enter (make this row's participant active) and Z (undo); Space is `primaryRun`. */
	protected abstract keys(): Omit<FlowKeyHandlers, 'done'>;
	/** The fight, into the emptied panel. */
	protected abstract draw(root: HTMLElement): void;

	async onOpen(): Promise<void> {
		// The fight redraws the tracker, but not under a finger that's down (it would lose the tap).
		const changed = holdRedraws(this, this.containerEl, () => this.render());
		for (const ref of this.watch(changed)) this.registerEvent(ref);
		this.registerEvent(this.plugin.campaigns.on('changed', () => { if (this.plugin.playerView() !== this.playerShown) this.render(); }));
		flowKeys(this.contentEl, { ...this.keys(), done: () => this.primaryRun?.() });
		this.mini = new MiniPlayer(this.plugin, this, 'tracker');
		this.render();
	}

	async onClose(): Promise<void> {
		closePopover();
	}

	render(): void {
		const root = this.contentEl;
		const scroll = root.scrollTop;
		const active = root.doc.activeElement;
		const focus = active?.instanceOf(HTMLElement) ? active : null;
		const focusedHp = focus?.dataset.hpFor;
		const focusedRow = focus?.dataset.flowRow;
		root.empty();
		root.addClass(this.frame.cls, 'ev-tracker');
		applyLook(root, this.frame.system);
		this.primaryRun = null;

		// The tracker belongs to campaigns you run. Fights in progress are kept for when you switch back.
		this.playerShown = this.plugin.playerView();
		if (this.playerShown) { renderPlayerNote(root, this.plugin); return; }

		this.draw(root);
		if (this.mini) root.prepend(this.mini.el);
		root.scrollTop = scroll;
		if (focusedHp) root.querySelector<HTMLElement>(`[data-hp-for="${CSS.escape(focusedHp)}"]`)?.focus();
		else if (focusedRow) root.querySelector<HTMLElement>(`[data-flow-row="${CSS.escape(focusedRow)}"]`)?.focus({ preventScroll: true });
	}

	/** Focus a row once the change just made has redrawn (Alt+↑/↓ keeps the moved row under the keys). */
	protected refocusRow(id: string): void {
		this.contentEl.win.requestAnimationFrame(() => this.contentEl.querySelector<HTMLElement>(`[data-flow-row="${CSS.escape(id)}"]`)?.focus());
	}
}

/** In a campaign you play in: what the tracker is for, and the way back to running it. */
export function renderPlayerNote(root: HTMLElement, plugin: EmberVaultPlugin): void {
	const c = plugin.campaigns.active;
	const empty = root.createDiv({ cls: 'empty-message tracker-player-note' });
	empty.createEl('p', { text: `You're playing in ${c?.name ?? 'this campaign'}.` });
	empty.createEl('p', { cls: 'empty-hint', text: 'The encounter tracker is for campaigns you run. Note who you fought with /fought in your session notes.' });
	if (c) {
		const b = empty.createEl('button', { text: 'Switch to GM view' });
		b.addEventListener('click', () => void plugin.campaigns.setRole(c, 'gm'));
	}
}
