// A note whose page is a character sheet: the sheet is the page's title and
// its properties, so the note's inline title and Properties box step aside
// (src/styles/85-core-sheet-page-content-packs.css). A sheet marks the view it's
// drawn in, so this works for notes written before `cssclasses:
// [nimble-sheet-note]` existed and for notes that never had it. The sheet's
// own button shows the properties again (`ev-show-props`, the class
// Nimble's sheet uses for the same thing).

const PAGE = 'ev-sheet-page';
const SHOWN = 'ev-show-props';
const HOST = 'ev-sheet-host';
/** The cssclass character notes are written with (saved in users' notes: never rename). */
const LEGACY_NOTE = 'nimble-sheet-note';

/** Mark the note view around `host` as a sheet's page. Call on every draw (the block may not be attached on the first). */
export function markSheetPage(host: HTMLElement, propsShown: boolean): HTMLElement | null {
	host.addClass(HOST);
	const view = host.closest<HTMLElement>('.markdown-preview-view, .markdown-source-view');
	if (!view) return null;
	view.addClass(PAGE);
	view.toggleClass(SHOWN, propsShown);
	// Character notes of every game are written with `cssclasses: [nimble-sheet-note]` (a saved name), which
	// hides the properties in both the reading and editing views of the tab: show or hide them in both.
	view.closest('.workspace-leaf-content')?.querySelectorAll(`.${LEGACY_NOTE}`).forEach(el => el.toggleClass(SHOWN, propsShown));
	return view;
}

/** The sheet is gone: unmark its view, unless another sheet is still drawn in it. */
export function unmarkSheetPage(host: HTMLElement, view: HTMLElement | null): void {
	host.removeClass(HOST);
	if (!view) return;
	const others = Array.from(view.querySelectorAll(`.${HOST}`)).some(el => el !== host);
	if (others) return;
	view.removeClass(PAGE);
	view.removeClass(SHOWN);
}
