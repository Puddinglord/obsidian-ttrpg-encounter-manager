// The frame every game's character sheet is drawn in. A sheet reads its note's properties and writes every
// change back to them, so the frame does what any sheet needs around that, the same way in every game:
//
// - redraws when the note's properties change, but not under a finger that's down (holdRedraws);
// - keeps the page where it was across a redraw: whatever scrolls around the sheet, and the field you're typing
//   in (its focus, caret and unsaved text);
// - keeps its UI state (open tab, properties shown…) across redraws, the block being drawn again and a rename;
// - is the page (markSheetPage): the note's title and Properties box step aside, its button shows them again;
// - changes the note's properties through editFrontmatter, and closes any popover it opened when it goes.
//
// A game's sheet extends NoteSheet and draws itself in `draw()`; `sheetBlock` registers its code block.

import { App, Component, MarkdownPostProcessorContext, MarkdownRenderChild, Plugin, setIcon, setTooltip, TFile } from 'obsidian';
import { editFrontmatter } from './edit-frontmatter';
import { holdRedraws } from './hold-redraws';
import { evIcon } from './icons';
import { closePopover } from './popover';
import { markSheetPage, unmarkSheetPage } from './sheet-page';
import { SheetMemory, SheetUi, sheetTarget } from './sheet-def';

export { SheetMemory } from './sheet-def';
export type { SheetUi } from './sheet-def';

export interface SheetFrameOptions {
	/** Drawn somewhere other than its own note (a side panel, another note's block): it doesn't take that page. */
	inPanel?: boolean;
}

export abstract class NoteSheet<S extends SheetUi = SheetUi> extends Component {
	/** The note's UI state, kept across redraws (from the game's SheetMemory). */
	protected state: S;
	/** The note view this sheet marked as its page, to unmark when the sheet goes. */
	private pageView: HTMLElement | null = null;

	constructor(protected readonly app: App, protected readonly root: HTMLElement, protected file: TFile, private readonly memory: SheetMemory<S>, protected readonly opts: SheetFrameOptions = {}) {
		super();
		this.state = memory.of(file.path);
	}

	/** The note's path; follows a rename. */
	protected get path(): string { return this.file.path; }

	/** The note's properties, as the metadata cache has them (a copy). */
	protected frontmatter<F extends Record<string, unknown> = Record<string, unknown>>(): F {
		const fm = this.app.metadataCache.getFileCache(this.file)?.frontmatter;
		return (fm ? { ...fm } : {}) as F;
	}

	/** Draw the sheet into `root` (the frame has emptied nothing: empty what you redraw). */
	protected abstract draw(): void;

	onload(): void {
		this.root.addClass('ev-sheet-frame');
		this.render();
		// A change to the note redraws the sheet, but not under a finger that's down (it would lose the tap).
		const changed = holdRedraws(this, this.root, () => this.render());
		this.registerEvent(this.app.metadataCache.on('changed', (f) => { if (f.path === this.file.path) changed(); }));
		this.registerEvent(this.app.vault.on('rename', (f, old) => {
			if (old !== this.file.path || !(f instanceof TFile)) return;
			this.memory.move(old, f.path);
			this.file = f;
			this.render();
		}));
		// A popover a sheet opened (a picker, the HP keypad) goes with it.
		this.register(() => closePopover());
	}

	onunload(): void {
		if (!this.opts.inPanel) unmarkSheetPage(this.root, this.pageView);
	}

	/**
	 * Redraw. Redrawing empties the sheet for a moment; the panel or note around it mustn't scroll because of that,
	 * and the field you're typing in mustn't lose focus or text.
	 */
	render(): void {
		const keep = holdScroll(this.root);
		const focus = holdFocus(this.root);
		try {
			this.draw();
			// What each field was drawn with, so a redraw can tell text you've typed from what the note says.
			this.root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach(f => { f.dataset.drawn = f.value; });
		} finally {
			keep();
			focus();
		}
		this.markPage();
		// A block is drawn before it's attached to the note; mark the page again once it is.
		window.requestAnimationFrame(() => this.markPage());
	}

	/** The sheet is the page (core/sheet-page.ts): the note's title and Properties box step aside, unless shown. */
	private markPage(): void {
		if (this.opts.inPanel) return;
		this.pageView = markSheetPage(this.root, this.state.propsShown) ?? this.pageView;
	}

	/** Change the note's properties; the metadata cache's 'changed' redraws. False when they couldn't be changed. */
	protected editNote<F extends Record<string, unknown> = Record<string, unknown>>(fn: (fm: F) => void): Promise<boolean> {
		return editFrontmatter<F>(this.app, this.file, fn);
	}

	/** The button that shows or hides the note's properties. None in a panel. `cls` gives it the game's look. */
	protected propsButton(parent: HTMLElement, cls: string): HTMLButtonElement | null {
		if (this.opts.inPanel) return null;
		const shown = this.state.propsShown;
		const label = shown ? 'Hide properties' : 'Show properties';
		const b = parent.createEl('button', { cls: `${cls}${shown ? ' is-active' : ''}`, attr: { 'aria-label': label, 'aria-pressed': String(shown) } });
		setIcon(b, evIcon('list'));
		setTooltip(b, label, { delay: 350 });
		b.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			this.state.propsShown = !shown;
			this.render();
		});
		return b;
	}

	/** In a panel (or another note), the hero's name opens their note; Cmd/Ctrl opens it in a new tab. */
	protected linkToNote(el: HTMLElement): void {
		if (!this.opts.inPanel) return;
		el.addClass('is-link', 'ev-sheet-note-link');
		el.setAttr('role', 'link');
		el.setAttr('tabindex', '0');
		const open = (e: MouseEvent | KeyboardEvent) => { e.preventDefault(); void this.app.workspace.openLinkText(this.file.path, '', e.metaKey || e.ctrlKey); };
		el.addEventListener('click', open);
		el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
	}
}

/**
 * Keep whatever scrolls around `root` where it is across a redraw: `root` holds its height while it's rebuilt
 * (`--ev-held-height`, read by `.ev-sheet-frame`), then the scroll positions go back.
 */
export function holdScroll(root: HTMLElement): () => void {
	const scrollers: { el: HTMLElement; top: number }[] = [];
	for (let el = root.parentElement; el; el = el.parentElement) {
		if (el.scrollTop > 0) scrollers.push({ el, top: el.scrollTop });
	}
	const height = root.offsetHeight;
	if (height) root.setCssProps({ '--ev-held-height': `${height}px` });
	return () => {
		root.setCssProps({ '--ev-held-height': '' });
		for (const x of scrollers) if (x.el.scrollTop !== x.top) x.el.scrollTop = x.top;
	};
}

/**
 * Keep the field you're in across a redraw: its focus, the caret, and anything typed that isn't saved yet. Fields
 * are found again by their place among `root`'s fields (the layout doesn't change between redraws of the same mode).
 */
export function holdFocus(root: HTMLElement): () => void {
	type Field = HTMLInputElement | HTMLTextAreaElement;
	const isField = (el: Element | null): el is Field => !!el && (el.instanceOf(HTMLInputElement) || el.instanceOf(HTMLTextAreaElement));
	const active = root.ownerDocument.activeElement;
	if (!isField(active) || !root.contains(active)) return () => undefined;
	const fields = (): Field[] => [...root.querySelectorAll<Field>('input, textarea')];
	const index = fields().indexOf(active);
	const kind = active.getAttribute('type') ?? active.tagName;
	const typed = active.value !== (active.dataset.drawn ?? active.value) ? active.value : null;
	const caret = selectionOf(active);
	return () => {
		const next = fields()[index];
		if (!next || (next.getAttribute('type') ?? next.tagName) !== kind) return;
		if (typed !== null) next.value = typed;
		next.focus({ preventScroll: true });
		if (caret) {
			try { next.setSelectionRange(caret[0], caret[1]); } catch { /* number inputs have no caret */ }
		}
	};
}

/** Where the caret is in a field, or null for fields without one (number inputs). */
function selectionOf(el: HTMLInputElement | HTMLTextAreaElement): [number, number] | null {
	try {
		return el.selectionStart !== null && el.selectionEnd !== null ? [el.selectionStart, el.selectionEnd] : null;
	} catch {
		return null;
	}
}

class SheetBlock extends MarkdownRenderChild {
	constructor(private app: App, el: HTMLElement, private source: string, private ctx: MarkdownPostProcessorContext, private make: (host: HTMLElement, file: TFile, opts: SheetFrameOptions) => Component) {
		super(el);
	}

	onload(): void {
		const link = sheetTarget(this.source);
		const file = link ? this.app.metadataCache.getFirstLinkpathDest(link, this.ctx.sourcePath) : this.app.vault.getFileByPath(this.ctx.sourcePath);
		if (!file) {
			const err = this.containerEl.createDiv({ cls: 'ev-error' });
			err.createEl('strong', { text: 'Character sheet: ' });
			err.appendText(link ? `no note called "${link}".` : 'save this note first.');
			return;
		}
		this.addChild(this.make(this.containerEl.createDiv(), file, { inPanel: !!link }));
	}
}

/**
 * Register a game's sheet block (```nimble-sheet, ```5e-sheet): it shows its note's sheet, or another note's with
 * `character: [[Other note]]` (drawn as in a panel: it doesn't take this page).
 */
export function sheetBlock(plugin: Plugin, lang: string, make: (host: HTMLElement, file: TFile, opts: SheetFrameOptions) => Component): void {
	plugin.registerMarkdownCodeBlockProcessor(lang, (source, el, ctx) => {
		ctx.addChild(new SheetBlock(plugin.app, el, source, ctx, make));
	});
}
