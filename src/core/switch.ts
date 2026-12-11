// A switch: one thing that's on or off (a class's Skilled Hero, say), the same in every game's dialogs.
// It doesn't redraw itself: onChange gets the new state and the dialog redraws what depends on it.

export interface SwitchOptions {
	on: boolean;
	/** What it turns on, for screen readers (the visible label sits beside it). */
	label: string;
	/** data-k, for tests. */
	key?: string;
	onChange: (on: boolean) => void;
}

export function renderSwitch(parent: HTMLElement, o: SwitchOptions): HTMLButtonElement {
	const b = parent.createEl('button', {
		cls: `ev-switch${o.on ? ' is-on' : ''}`,
		attr: { type: 'button', role: 'switch', 'aria-checked': String(o.on), 'aria-label': o.label, ...(o.key ? { 'data-k': o.key } : {}) },
	});
	b.createSpan({ cls: 'ev-switch-knob' });
	b.addEventListener('click', () => o.onChange(!o.on));
	return b;
}
