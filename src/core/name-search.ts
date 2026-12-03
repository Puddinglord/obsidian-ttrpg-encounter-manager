// Finding things by name, for every game: the one ranking behind every monster
// search (the slash menu, `nimble:` and `5e:` autocomplete, Omnisearch, the
// battle notes and builder pickers). Pure: no Obsidian imports.
//
//   goblin      Goblin, Goblin Boss, Goblin Minion, Bog Goblin, Hobgoblin
//   gobiln      Goblin… (a typo, when nothing is spelled that way)
//   undead      monsters whose type or group says so, after any named that way
//
// The word-by-word scoring (prefix, word start, anywhere, close misspellings)
// is the compendium's `nameMatch` (compendium/query.ts), so a name ranks the
// same in a slash menu as in the compendium.

import { nameMatch } from './compendium/query';

/** What a thing is found by: its names (the main one first, aliases after), and secondary text that ranks below them (a monster's type or group). */
export interface NameTexts<T> {
	names: (item: T) => string[];
	others?: (item: T) => string[];
}

/** One match: lower scores rank first. `fuzzy` when a word only matched spelled differently ("gobiln"). */
export interface NameScore { score: number; fuzzy: boolean }

/** How far a match only in secondary text sits below the names. */
const OTHERS = 8;
/** How far a typo sits below anything spelled right. */
const TYPO = 100;

/**
 * How well `query` matches a thing's names, or failing that its other text
 * (words may be split between the two: "goblin shaman" finds a Shaman of the
 * Goblins), ranked below any name match. Null when nothing matches.
 */
export function nameScore(names: string[], others: string[], query: string): NameScore | null {
	const m = nameMatch(names, query);
	const own = m && { score: m.score + (m.fuzzy ? TYPO : 0), fuzzy: m.fuzzy };
	const rest = others.filter(Boolean);
	if ((own && !own.fuzzy) || !rest.length) return own;
	// A name only matched by a typo loses to the other text spelled right.
	const x = nameMatch([...names, ...rest], query);
	const mixed = x && { score: x.score + OTHERS + (x.fuzzy ? TYPO : 0), fuzzy: x.fuzzy };
	return own && (!mixed || own.score <= mixed.score) ? own : mixed;
}

/**
 * Things ranked by name: an exact name first, then names that start with what
 * was typed, then a word that does, then anywhere in the name, then close
 * misspellings; matches only in the other text after those. Ties go to the
 * shorter name, then the alphabet. Typo matches only show when nothing matches
 * for real, unless `keepFuzzy` (they still come last). With nothing typed, the
 * first `limit`, in the order given.
 */
export function rankNames<T>(items: T[], query: string, by: NameTexts<T> | ((item: T) => string[]), limit: number, keepFuzzy = false): { item: T; fuzzy: boolean }[] {
	const texts: NameTexts<T> = typeof by === 'function' ? { names: by } : by;
	if (!query.trim()) return items.slice(0, limit).map(item => ({ item, fuzzy: false }));
	const scored: { item: T; name: string; score: number; fuzzy: boolean }[] = [];
	for (const item of items) {
		const names = texts.names(item);
		const m = nameScore(names, texts.others?.(item) ?? [], query);
		if (m) scored.push({ item, name: names[0] ?? '', score: m.score, fuzzy: m.fuzzy });
	}
	scored.sort((a, b) => (Math.abs(a.score - b.score) > 1e-9 ? a.score - b.score : 0) || a.name.length - b.name.length || a.name.localeCompare(b.name));
	const real = scored.filter(x => !x.fuzzy);
	return (real.length && !keepFuzzy ? real : scored).slice(0, limit).map(x => ({ item: x.item, fuzzy: x.fuzzy }));
}

/** rankNames, just the things. */
export function rankByName<T>(items: T[], query: string, by: NameTexts<T> | ((item: T) => string[]), limit: number, keepFuzzy = false): T[] {
	return rankNames(items, query, by, limit, keepFuzzy).map(x => x.item);
}
