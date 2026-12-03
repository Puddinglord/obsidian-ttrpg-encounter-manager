// Content on top of the books, the same way in every game: the packs a campaign
// uses, in order, then the vault's homebrew (the last pack, store.ts). An entry
// named like one already there replaces it where it stands, so the books keep
// their order; a new one goes after the rest, in the order the packs give it.
// A later pack beats an earlier one. Each game says how names match (Nimble
// ignores case and punctuation, 5e only case) and what joins what (a subclass
// its class); the lists themselves merge here.
// Pure: no Obsidian imports.

/** A name as the game compares it: "Fire Bolt" and "fire bolt" are the same entry. */
export type NameKey = (name: string) => string;

/** Names that match ignoring case, unless a game says otherwise. */
export const caseless: NameKey = (name) => String(name ?? '').toLowerCase();

/** Put `v` in `list` (changed in place): over the entry it matches, where that one stood, else at the end. */
export function putBy<T>(list: T[], v: T, keyOf: (x: T) => string): void {
	const k = keyOf(v);
	const i = list.findIndex(x => keyOf(x) === k);
	if (i >= 0) list[i] = v; else list.push(v);
}

/** `putBy` by name: a later pack's entry over an earlier one's of the same name. */
export function putByName<T extends { name: string }>(list: T[], v: T, key: NameKey = caseless): void {
	putBy(list, v, x => key(x.name));
}

/**
 * `base` with `mine` on top. An entry of `mine` named like one in `base` replaces it where it stands (and any more of
 * that name in `base` go); the rest of `mine` follow, in their order. Within `mine` a later entry beats an earlier one
 * of the same name, in the earlier one's place. `base` is never changed; with nothing on top it comes back as it was.
 */
export function onTop<T extends { name: string }>(mine: readonly T[], base: readonly T[] | undefined, key: NameKey = caseless): T[] {
	const books = base ?? [];
	if (!mine.length) return books as T[];
	const top = new Map<string, T>();
	for (const x of mine) top.set(key(x.name), x);
	const placed = new Set<string>();
	const out: T[] = [];
	for (const x of books) {
		const k = key(x.name);
		const over = top.get(k);
		if (!over) { out.push(x); continue; }
		if (placed.has(k)) continue;
		placed.add(k);
		out.push(over);
	}
	for (const [k, x] of top) if (!placed.has(k)) out.push(x);
	return out;
}

type ListOf<V> = NonNullable<V> extends readonly (infer T)[] ? readonly T[] : never;

/**
 * Every list in `add` on top of the same list in `base` (a game's spells, items, backgrounds…), as `onTop` does.
 * Lists `add` doesn't name, or names empty, are `base`'s own. A shallow copy: `base` is never changed.
 */
export function mergeLists<B extends object>(base: B, add: { [K in keyof B]?: ListOf<B[K]> }, key: NameKey = caseless): B {
	const out = { ...base } as Record<string, unknown>;
	for (const [k, mine] of Object.entries(add) as [string, readonly { name: string }[] | undefined][]) {
		if (!mine?.length) continue;
		const was = out[k];
		out[k] = onTop(mine, Array.isArray(was) ? was as { name: string }[] : [], key);
	}
	return out as B;
}
