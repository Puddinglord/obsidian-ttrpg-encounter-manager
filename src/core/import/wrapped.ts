// Text copied from a book: lines a page wrapped, joined back onto what they
// belong to. The hard part is telling a new feature ("Nimble Escape. The
// goblin can…") from the middle of one ("Wisdom saving throw or be charmed for
// 1 minute. The target can…").
// Pure: no Obsidian imports.

const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'vs', 'with']);

/** "Breath of the Deep", "Legendary Resistance (3/Day)": every word that matters has a capital. */
export function titled(name: string): boolean {
	const words = name.replace(/\([^)]*\)/g, ' ').split(/[\s/]+/).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
	return words.length > 0 && words.length <= 8 && words.every(w => /^[\p{Lu}\p{N}]/u.test(w) || SMALL.has(w));
}

/** How wide the page's lines run: a line well short of this ends its paragraph, so what follows isn't the rest of it. */
export const pageWidth = (lines: readonly string[]): number => Math.max(0, ...lines.map(l => l.length));

/**
 * Can a line that reads "Name. text" start a new feature after `before` (the line above, when it's part of a feature)?
 * `width`: pageWidth of the whole text.
 */
export function startsFeature(name: string, before: string | undefined, width = 0): boolean {
	// Nothing above it to be part of; or lines no page is wide enough for, so each is a paragraph.
	if (before === undefined || width > 160) return true;
	const short = before.length < width * 0.75;
	const ended = /[.!?:)\]"'”’]$/.test(before);
	if (titled(name)) return ended || short;
	// "Hit: 5 (1d6 + 2)" then "Piercing damage. …": a bracket doesn't end a sentence for a name this plain.
	return (/[.!?]$/.test(before) || short) && !/\bdamage$/i.test(name) && name.trim().split(/\s+/).length <= 2;
}

/** A pasted page's lines: Windows line ends read, runs of spaces made one, blank lines gone. */
export const printedLines = (text: string): string[] => text.replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

/**
 * Several stat blocks pasted one after another, one text each: `startAt` says, for each line, the line its stat block
 * starts on (its name, often the line above), or undefined. With one start or none, the whole text is one.
 */
export function splitAtStarts(text: string, startAt: (line: string, i: number, lines: readonly string[]) => number | undefined): string[] {
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	const starts: number[] = [];
	lines.forEach((l, i) => { const s = startAt(l, i, lines); if (s !== undefined) starts.push(s); });
	if (starts.length <= 1) return [text];
	return starts.map((s, k) => lines.slice(s, starts[k + 1] ?? lines.length).join('\n'));
}

/**
 * `line`, the page's next line, joined onto the `text` it continues. A word the page broke with a hyphen comes back
 * whole ("hyphen-" "ated"); a hyphen after a number or before a capital is the word's own and stays ("10-" "foot",
 * "Half-" "Orc"); after a dash the words run on ("20–" "40 feet"); else a space. Hyphens inside the text are left alone
 * ("a 1- or 2-handed weapon").
 */
export function joinWrapped(text: string, line: string): string {
	if (!text) return line;
	if (!line) return text;
	if (/[–—]$/.test(text)) return text + line;
	if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(line)) return text.slice(0, -1) + line;
	if (/-$/.test(text)) return text + line;
	return `${text} ${line}`;
}
