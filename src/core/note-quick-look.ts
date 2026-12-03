// A quick look, in every game: a modal over whatever you're doing with a
// header (portrait, name, a line about it, its buttons) over a body. The pieces
// are shared: `quickLookHead` for any quick look (a game's monster, a
// combatant), `renderNoteBody` for a note's page in one, and the whole quick
// look on a note, `openNoteQuickLook`, with Open page.

import { App, Component, MarkdownRenderer, Modal, TFile } from 'obsidian';
import { portraitOf, renderAvatar } from './portrait';
import { closePopover } from './popover';
import { pill } from './pill';
import { applyLook } from './look';
import { gameIcon } from './icons';

/** A button in a quick look's header. `icon` is drawn as given (pass the game's icon). */
export interface QuickLookAction {
	label: string;
	icon?: string;
	/** `mod-cta` for the main one. */
	cls?: string;
	onClick: (ev: MouseEvent) => void;
}

export interface QuickLookHead {
	title: string;
	/** The line under the name (a role, "CR 3", "Level 2 · Heavy armor"). */
	sub?: string;
	/** A note whose portrait shows beside the name. */
	portrait?: string;
	actions?: QuickLookAction[];
}

/** A quick look's header: portrait, name, a line about it, and its buttons. */
export function quickLookHead(app: App, parent: HTMLElement, o: QuickLookHead): HTMLElement {
	const head = parent.createDiv({ cls: 'record-head' });
	const portrait = o.portrait ? portraitOf(app, o.portrait) : null;
	if (portrait) renderAvatar(head, portrait, 'record-avatar');
	const titles = head.createDiv({ cls: 'record-titles' });
	titles.createDiv({ cls: 'record-title', text: o.title });
	if (o.sub) titles.createDiv({ cls: 'record-sub', text: o.sub });
	const bar = head.createDiv({ cls: 'record-actions' });
	for (const a of o.actions ?? []) {
		const b = pill(bar, { tag: 'button', cls: `record-btn ${a.cls ?? ''}`.trim(), icon: a.icon, text: a.label });
		b.addEventListener('click', (e) => a.onClick(e));
	}
	return head;
}

/** The line under a note's name: the caller's, else the note's `role:`. */
export function noteSubtitle(app: App, file: TFile, subtitle?: string): string {
	if (subtitle !== undefined) return subtitle;
	const role: unknown = app.metadataCache.getFileCache(file)?.frontmatter?.role;
	return typeof role === 'string' ? role : '';
}

/** A note's text without its properties, or the line an empty page shows. Pure. */
export function notePageText(text: string): string {
	return text.replace(/^---\n[\s\S]*?\n---\n?/, '').trim() || '*This page is empty.*';
}

/** A note's page in a quick look's body, rendered by Obsidian (its links and embeds work). */
export async function renderNoteBody(app: App, file: TFile, body: HTMLElement, component: Component): Promise<void> {
	const text = await app.vault.cachedRead(file);
	await MarkdownRenderer.render(app, notePageText(text), body.createDiv({ cls: 'record-note markdown-rendered' }), file.path, component);
}

export interface NoteQuickLookTarget {
	file: TFile;
	sourcePath?: string;
	subtitle?: string;
	/** The game whose look the sheet takes (core/look.ts). */
	system?: string;
}

export function openNoteQuickLook(app: App, target: NoteQuickLookTarget): Modal {
	closePopover();
	const m = new NoteQuickLook(app, target);
	m.open();
	return m;
}

class NoteQuickLook extends Modal {
	private component = new Component();

	constructor(app: App, private target: NoteQuickLookTarget) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('ev-record-modal');
		applyLook(this.modalEl, this.target.system);
		this.component.load();
		void this.render();
	}

	onClose(): void {
		this.component.unload();
		this.contentEl.empty();
	}

	private async render(): Promise<void> {
		const { file, sourcePath = '' } = this.target;
		const el = this.contentEl;
		el.empty();
		quickLookHead(this.app, el, {
			title: file.basename,
			sub: noteSubtitle(this.app, file, this.target.subtitle),
			portrait: file.path,
			actions: [{
				label: 'Open page', cls: 'mod-cta', icon: this.target.system ? gameIcon('file-symlink') : 'file-symlink',
				onClick: (e) => { this.close(); void this.app.workspace.openLinkText(file.path, sourcePath, e.metaKey || e.ctrlKey); },
			}],
		});
		await renderNoteBody(this.app, file, el.createDiv({ cls: 'record-body' }), this.component);
	}
}
