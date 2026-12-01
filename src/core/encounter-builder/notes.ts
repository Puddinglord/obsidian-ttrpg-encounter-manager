// An encounter's notes, drawn the same in every game's block: a paragraph a line, bullets as a list, bold
// labels and [[links]] working.

import type { App } from 'obsidian';
import { appendRichText } from '../markdown';
import { wireWikiLinks } from '../wiki-links';
import { noteLines } from './model';

export function renderEncounterNotes(parent: HTMLElement, app: App, notes: string | undefined, sourcePath: string, cls: string): void {
	const lines = noteLines(notes ?? '');
	if (!lines.length) return;
	const el = parent.createDiv({ cls: `${cls} ev-enc-notes` });
	let list: HTMLElement | null = null;
	for (const l of lines) {
		if (l.bullet) appendRichText((list ??= el.createEl('ul')).createEl('li'), l.text);
		else { list = null; appendRichText(el.createEl('p'), l.text); }
	}
	wireWikiLinks(el, app, sourcePath);
}
