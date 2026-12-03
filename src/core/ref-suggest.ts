// Autocomplete for inline references, every game's: typing after "`nimble:" or
// "`5e:" lists what the reference can name, and picking one writes it with its
// closing backtick (over any partial name up to a backtick already there). The
// game gives its prefix, its suggestions and how each reads; where the list
// starts and what it writes are core/inline-ref-def.ts (pure, tested).

import { App, Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo, TFile } from 'obsidian';
import { refInsertion, refTrigger } from './inline-ref-def';

export abstract class RefSuggest<T> extends EditorSuggest<T> {
	/**
	 * `prefix` is the game's ("nimble:", "5e:"); `ignoreCase` when its references take any case.
	 * `kinds` is the hint for naming a kind ("only spells (item:, feature:…)").
	 */
	constructor(app: App, private readonly prefix: string, private readonly o: { ignoreCase?: boolean; kinds: string }) {
		super(app);
		this.limit = 50;
		this.setInstructions([
			{ command: '↑↓', purpose: 'to navigate' },
			{ command: '↵', purpose: 'to insert' },
			{ command: 'spell:', purpose: o.kinds },
		]);
	}

	/** What picking `item` writes after the prefix ("Goblin", "spell:Fireball"); empty for nothing. */
	protected abstract refOf(item: T): string;

	/** A suggestion's two lines: its name, and what it is and where it's from. */
	protected abstract describe(item: T): { name: string; note: string };

	abstract getSuggestions(ctx: EditorSuggestContext): T[] | Promise<T[]>;

	onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null): EditorSuggestTriggerInfo | null {
		const t = refTrigger(editor.getLine(cursor.line).slice(0, cursor.ch), this.prefix, this.o.ignoreCase);
		return t ? { start: { line: cursor.line, ch: t.start }, end: cursor, query: t.query } : null;
	}

	renderSuggestion(item: T, el: HTMLElement): void {
		const { name, note } = this.describe(item);
		el.addClass('ev-suggestion');
		el.createDiv({ text: name, cls: 'ev-suggestion-name' });
		el.createDiv({ text: note, cls: 'ev-suggestion-note' });
	}

	selectSuggestion(item: T): void {
		const ctx = this.context;
		const ref = this.refOf(item);
		if (!ctx || !ref) return;
		const { editor, start, end } = ctx;
		const put = refInsertion(editor.getLine(end.line).slice(end.ch), ref);
		editor.replaceRange(put.text, start, { line: end.line, ch: end.ch + put.consume });
		editor.setCursor({ line: start.line, ch: start.ch + put.cursor });
	}
}
