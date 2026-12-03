// A block in a note that can't be read, the same way in every game: core's
// error box (`.ev-error`), what's wrong in bold, then what to write.

/** The error box in place of a block: `what` ("This spell needs a name."), then how to fix it. */
export function blockError(el: HTMLElement, what: string, fix: string): HTMLElement {
	const err = el.createDiv({ cls: 'ev-error' });
	err.createEl('strong', { text: `${what} ` });
	err.appendText(fix);
	return err;
}

/** A block with no name: "This spell needs a name. Add a line like "name: Ember Lash" to this block." */
export function needsName(el: HTMLElement, what: string, example: string): HTMLElement {
	return blockError(el, `This ${what} needs a name.`, `Add a line like "name: ${example}" to this block.`);
}
