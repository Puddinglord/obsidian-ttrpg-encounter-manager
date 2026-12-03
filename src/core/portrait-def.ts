// The parts of a portrait that need no Obsidian (portrait.ts draws it): where the picture sits in its frame, and
// the initials shown when there's no picture. Pure, so it's unit-tested.

import { fmText } from './campaign-model';

/** The note's `portrait-position` (a CSS object-position, "center 20%"), or '' for the frame's own. */
export function portraitPosition(fm: Record<string, unknown> | undefined): string {
	return fmText(fm?.['portrait-position']).trim();
}

/**
 * A name's initials, for a portrait frame without a picture: the first letter of its first two words that start
 * with a letter (any alphabet), in capitals. "Ilse Vane" → "IV", "[[Tobren Kask]]" → "TK", "Émile 2nd" → "É".
 * "?" when there are none.
 */
export function initialsOf(name: string): string {
	return name.replace(/[[\]]/g, '').split(/\s+/)
		.filter(w => /^\p{L}/u.test(w))
		.slice(0, 2)
		.map(w => String.fromCodePoint(w.codePointAt(0) ?? 63).toUpperCase())
		.join('') || '?';
}
