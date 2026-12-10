// The music queue: what plays next. Pure: no Obsidian imports.
//
// A queue is a list of items (track paths) and an order to play them in. In
// order, the order is the list; shuffled, it's a shuffled pass with no repeats
// until every item has played, reshuffled for the next pass, which never starts
// on the item that just ended. Repeat: off (stop at the end), all (go round), or
// one (the same track again when it ends; Next still moves on).

export type Repeat = 'off' | 'all' | 'one';

export interface Queue {
	items: string[];
	/** Indexes into `items`, in the order they play. */
	order: number[];
	/** Where we are in `order`. */
	pos: number;
	shuffle: boolean;
	repeat: Repeat;
}

export type Random = () => number;

/** Fisher–Yates. */
function shuffled(n: number, rand: Random, first?: number, notFirst?: number): number[] {
	const a = Array.from({ length: n }, (_, i) => i);
	for (let i = n - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	if (first !== undefined && first >= 0 && first < n) {
		const k = a.indexOf(first);
		[a[0], a[k]] = [a[k], a[0]];
	} else if (notFirst !== undefined && n > 1 && a[0] === notFirst) {
		const k = 1 + Math.floor(rand() * (n - 1));
		[a[0], a[k]] = [a[k], a[0]];
	}
	return a;
}

/** A queue over `items`, starting at item `start` (the first, or a random one when shuffled). */
export function makeQueue(items: readonly string[], o: { shuffle?: boolean; repeat?: Repeat; start?: number } = {}, rand: Random = Math.random): Queue {
	const shuffle = !!o.shuffle;
	const n = items.length;
	const order = shuffle ? shuffled(n, rand, o.start) : Array.from({ length: n }, (_, i) => i);
	const pos = !shuffle && o.start !== undefined && o.start >= 0 && o.start < n ? o.start : 0;
	return { items: [...items], order, pos, shuffle, repeat: o.repeat ?? 'all' };
}

/** The item playing now. */
export function current(q: Queue | null | undefined): string | undefined {
	if (!q || !q.items.length) return undefined;
	return q.items[q.order[q.pos]];
}

/** The index in `items` of the item playing now. */
export function currentIndex(q: Queue): number {
	return q.order[q.pos] ?? -1;
}

/**
 * The queue after the current item. `auto` when the track ended on its own (repeat
 * one plays it again); a tap on Next always moves on. Null at the end with repeat off.
 */
export function next(q: Queue, o: { auto?: boolean } = {}, rand: Random = Math.random): Queue | null {
	if (!q.items.length) return null;
	if (o.auto && q.repeat === 'one') return { ...q };
	if (q.pos + 1 < q.order.length) return { ...q, pos: q.pos + 1 };
	if (q.repeat === 'off' && o.auto) return null;
	// Round again: a fresh shuffle that doesn't start on what just played.
	const last = q.order[q.pos];
	const order = q.shuffle ? shuffled(q.items.length, rand, undefined, last) : q.order;
	return { ...q, order, pos: 0 };
}

/** Previous: more than 3 s in, the same track from the start; else the one before (the last, from the first). */
export function previous(q: Queue, elapsed: number): { queue: Queue; restart: boolean } {
	if (elapsed > 3 || !q.items.length) return { queue: q, restart: true };
	if (q.pos > 0) return { queue: { ...q, pos: q.pos - 1 }, restart: false };
	return { queue: { ...q, pos: q.order.length - 1 }, restart: false };
}

/** Shuffle on or off, keeping the item that's playing. */
export function setShuffle(q: Queue, on: boolean, rand: Random = Math.random): Queue {
	if (on === q.shuffle) return q;
	const at = currentIndex(q);
	if (on) return { ...q, shuffle: true, order: shuffled(q.items.length, rand, at), pos: 0 };
	return { ...q, shuffle: false, order: q.items.map((_, i) => i), pos: Math.max(0, at) };
}

/** Play item `index` of the list now (a tap on a playlist's row), keeping shuffle. */
export function jumpTo(q: Queue, index: number, rand: Random = Math.random): Queue {
	if (index < 0 || index >= q.items.length) return q;
	if (q.shuffle) return { ...q, order: shuffled(q.items.length, rand, index), pos: 0 };
	return { ...q, pos: index };
}

/** Off → all → one → off: the Repeat button. */
export function nextRepeat(r: Repeat): Repeat {
	return r === 'off' ? 'all' : r === 'all' ? 'one' : 'off';
}
