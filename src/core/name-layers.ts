// Named things in layers, nearest first: what's written in the vault, then the
// content packs a campaign uses, then the books the game ships. A name in a
// nearer layer hides the same name further out (that's how a GM customises a
// book monster). Both games' monster indexes look things up this way; what each
// layer holds, and any layer a game adds (5e's other edition), is the game's.
// Pure: no Obsidian imports.

/** A name as the layers compare it: trimmed, any case. */
export const layerKey = (name: string): string => String(name ?? '').trim().toLowerCase();

/** The nearest layer's entry for `name`. Each layer is asked by key (`layerKey`), in order, until one has it. */
export function nearest<T>(name: string, layers: readonly ((key: string) => T | undefined)[]): T | undefined {
	const key = layerKey(name);
	for (const find of layers) {
		const found = find(key);
		if (found) return found;
	}
	return undefined;
}

/** Each name once, from the nearest layer that has it (the first of a name within a layer), sorted by name. */
export function layered<T extends { name: string }>(layers: readonly Iterable<T>[]): T[] {
	const seen = new Set<string>();
	const out: T[] = [];
	for (const layer of layers) for (const e of layer) {
		const key = layerKey(e.name);
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(e);
	}
	return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** How many different names the layers hold between them. */
export function countNames(layers: readonly Iterable<{ name: string }>[]): number {
	const seen = new Set<string>();
	for (const layer of layers) for (const e of layer) seen.add(layerKey(e.name));
	return seen.size;
}

/** A layer's entries by key, a later one over an earlier one of the same name (a later pack wins). */
export function byName<T extends { name: string }>(items: Iterable<T>): Map<string, T> {
	const out = new Map<string, T>();
	for (const e of items) out.set(layerKey(e.name), e);
	return out;
}
