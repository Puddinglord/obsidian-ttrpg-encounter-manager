// What every game's ```nimble-encounter block does the same way, as plain logic: which of its
// monsters the game can find, what Run and Add say afterwards, and when a redraw has to wait.
// core/encounter-block.ts draws with it; tests/encounter-block-shared.test.ts tests it.

import type { EncounterDefMonster } from './encounter-def';

/** A block's monsters split by whether the game can find them: each found line with what it found, and the names it couldn't. */
export function splitFound<T>(monsters: readonly EncounterDefMonster[], find: (m: EncounterDefMonster) => T | null | undefined): { found: { m: EncounterDefMonster; fighter: T }[]; missing: string[] } {
	const found: { m: EncounterDefMonster; fighter: T }[] = [];
	const missing: string[] = [];
	for (const m of monsters) {
		const fighter = find(m);
		if (fighter) found.push({ m, fighter });
		else missing.push(m.name);
	}
	return { found, missing };
}

/** ". Not found: Goblin, Ogre", or nothing when everything was found. */
export const notFoundTail = (missing: readonly string[]): string => missing.length ? `. Not found: ${missing.join(', ')}` : '';

/** Run found none of the block's monsters, so nothing was loaded. */
export const NOTHING_FOUND = 'None of these monsters are in the bestiary or your notes yet.';

/** After Run: the encounter is in the tracker, and what wasn't found. */
export const ranNotice = (name: string, missing: readonly string[]): string => `${name} is in the tracker${notFoundTail(missing)}`;

/** Add put nobody in the fight: none were found, or the block has none. */
export const nothingAddedNotice = (missing: readonly string[]): string =>
	missing.length ? `Nothing added. Not found: ${missing.join(', ')}` : 'Nothing added: this encounter has no monsters yet.';

/** After Add: whose monsters went where, how hard the fight is now (difficulty.ts ratingNote), and what wasn't found. */
export const addedNotice = (name: string, into: string, rating: string, missing: readonly string[]): string =>
	`Added ${name}'s monsters to ${into}${rating}${notFoundTail(missing)}`;

/**
 * Holds a block's redraws while something in it is in use (an open count editor), and runs the one it held once
 * that's over. `request` redraws now or, while `isHeld()`, later; `release` runs a held redraw if nothing holds it now.
 */
export function redrawGate(redraw: () => void, isHeld: () => boolean): { request(): void; release(): void } {
	let pending = false;
	return {
		request() {
			if (isHeld()) { pending = true; return; }
			pending = false;
			redraw();
		},
		release() {
			if (!pending || isHeld()) return;
			pending = false;
			redraw();
		},
	};
}
