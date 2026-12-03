// A new note's text, the same in every game: its properties, a blank line, its
// block, then what follows the block. The builder writes every note it makes this
// way (builder/frame.ts createBuiltNote) and so does every game's character note
// (character-note.ts). Pure, so it's tested in plain Node.

import { titleFor } from './campaign-model';

/**
 * A new note's properties with `title:` only when its file can't be called by the name. A title the
 * properties already hold is tidied where it is (or dropped when the file has that name); else it goes first.
 */
export function withTitle(props: Record<string, unknown>, name: string, path: string): Record<string, unknown> {
	if (props.title !== undefined) {
		const title = titleFor(typeof props.title === 'string' ? props.title : name, path);
		const out = { ...props };
		if (title) out.title = title; else delete out.title;
		return out;
	}
	const title = titleFor(name, path);
	return title ? { title, ...props } : props;
}

/**
 * The note: `yaml` (its properties, each line ending in a newline; empty for none) between `---` lines, a blank
 * line (a cursor on the first line after the properties would otherwise sit on the fence and show its source),
 * the block, and `after` set off by a blank line.
 */
export function newNoteText(yaml: string, block: string, after?: string): string {
	return `${yaml ? `---\n${yaml}---\n\n` : ''}${block}\n${after ? `\n${after}\n` : ''}`;
}
