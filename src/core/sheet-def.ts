// The parts of core's sheet frame (sheet-frame.ts) that need no Obsidian, so they're unit-tested: what a sheet
// remembers about its note between redraws, and which note a sheet block shows.
//
// A sheet remembers the open tab, whether the note's properties show, which rows are open. A frontmatter change
// can draw the block again from scratch, so that lives here, by path, and moves with the note when it's renamed.

/** What every sheet remembers; a game adds its own. */
export interface SheetUi {
	/** The note's Properties box shows (the sheet's button). */
	propsShown: boolean;
}

export class SheetMemory<S extends SheetUi> {
	private byPath = new Map<string, S>();

	constructor(private readonly init: () => S) {}

	/** The note's state, made the first time it's asked for. */
	of(path: string): S {
		let s = this.byPath.get(path);
		if (!s) this.byPath.set(path, s = this.init());
		return s;
	}

	/** The note was renamed: its state goes with it. */
	move(from: string, to: string): void {
		const s = this.byPath.get(from);
		if (!s || from === to) return;
		this.byPath.set(to, s);
		this.byPath.delete(from);
	}
}

/** The note a sheet block shows: `character: [[Other note]]` (or `note:`) in the block, else null (the note it's in). */
export function sheetTarget(source: string): string | null {
	const link = source.match(/^\s*(?:character|note)\s*:\s*(.+?)\s*$/im)?.[1];
	if (!link) return null;
	return link.replace(/^"|"$/g, '').replace(/^\[\[|\]\]$/g, '').replace(/\|.*$/, '').trim() || null;
}
