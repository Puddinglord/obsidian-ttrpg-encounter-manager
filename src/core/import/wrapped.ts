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

/** Can a line that reads "Name. text" start a new feature after `before` (the line above, when it's part of a feature)? */
export function startsFeature(name: string, before: string | undefined): boolean {
	if (before === undefined) return true;
	// A list of spells ("3/day each: fly, light") ends with no full stop.
	const ended = /[.!?:)\]"'”’]$/.test(before) || /^(?:\d+\/day|at will|cantrips?|\d(?:st|nd|rd|th)[- ]level)\b.*:/i.test(before);
	return ended && (titled(name) || name.trim().split(/\s+/).length <= 2);
}
