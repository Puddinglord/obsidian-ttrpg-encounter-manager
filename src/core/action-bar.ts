// The row of buttons under a stat block, a lore card or a compendium page, in
// every game: Add, Open note, Copy to vault, Copy reference… Each a pill, with an
// accessible label (and a tooltip when the action says more than its label),
// and a ▾ beside any that offers more ways to do it (Nimble's Add: several,
// tougher, weaker). The game's look comes from where the bar sits.

import { setIcon } from 'obsidian';
import { pill } from './pill';

export interface StatblockAction {
	label: string;
	/** Drawn as given: a Lucide name or one of ours (`ev-…`). */
	icon?: string;
	/** A tooltip, when the action does more than its label says ("Copy `nimble:Name` to paste into any note"). */
	title?: string;
	/** `mod-cta` for the main one; also on its ▾. */
	cls?: string;
	onClick: (ev: MouseEvent) => void;
	/** A chevron beside the button that opens more choices. */
	menu?: (ev: MouseEvent) => void;
}

/** The buttons in a `.statblock-actions` row at the end of `parent`; nothing when there are none. */
export function renderActionBar(parent: HTMLElement, actions: StatblockAction[] | undefined): HTMLElement | null {
	if (!actions?.length) return null;
	const bar = parent.createDiv({ cls: 'statblock-actions' });
	for (const a of actions) {
		const cls = a.cls ? ` ${a.cls}` : '';
		const host = a.menu ? bar.createDiv({ cls: `statblock-split${cls}` }) : bar;
		const b = pill(host, { tag: 'button', cls: `statblock-action${cls}`, icon: a.icon, text: a.label, title: a.title, attr: { 'aria-label': a.title ?? a.label } });
		b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); a.onClick(ev); });
		if (a.menu) {
			const menu = a.menu;
			const more = host.createEl('button', { cls: `statblock-action statblock-action-more${cls}`, attr: { 'aria-label': `More ways to ${a.label.toLowerCase()}` } });
			setIcon(more, 'chevron-down');
			more.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); menu(ev); });
		}
	}
	return bar;
}
