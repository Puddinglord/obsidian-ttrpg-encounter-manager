// A compendium tab's place, as the workspace saves it and back/forward replays
// it: the tab, the search, the sorts and the entry shown. Read defensively,
// because it comes back from workspace.json written by any earlier version.
// Pure: no obsidian.

import type { BrowserSnapshot } from './browser';
import type { SortSpec } from './query';

/** A saved state as a place in the compendium; null when it holds none (an empty or older state). */
export function readSnapshot<S extends string>(state: unknown, fallback: S): BrowserSnapshot<S> | null {
	if (!state || typeof state !== 'object' || !('selected' in state)) return null;
	const s = state as Record<string, unknown>;
	const sorts = Array.isArray(s.sorts)
		? s.sorts.filter((x): x is SortSpec => !!x && typeof x === 'object' && typeof (x as { key?: unknown }).key === 'string')
		: [];
	return {
		segment: typeof s.segment === 'string' && s.segment ? s.segment as S : fallback,
		query: typeof s.query === 'string' ? s.query : '',
		sorts,
		selected: typeof s.selected === 'string' && s.selected ? s.selected : null,
	};
}

/** Too narrow for the list and the page side by side (0: not laid out yet). */
export function isNarrow(width: number, min: number): boolean {
	return width > 0 && width < min;
}
