// The party in a fight, the same in every game: who Add the party still has to add. Pure.

/** A hero in a fight: the party member they came from (`heroId`), and the name they had then. */
export interface HeroInFight { heroId?: string; name: string }

/**
 * The party's heroes not in the fight yet. A hero is matched by their id, so one renamed since they were
 * added isn't added twice; a hero saved before fights kept the id is matched by name.
 */
export function heroesMissing<T extends { id: string; name: string }>(party: readonly T[], inFight: readonly HeroInFight[]): T[] {
	const ids = new Set(inFight.map(h => h.heroId).filter((x): x is string => !!x));
	const names = new Set(inFight.filter(h => !h.heroId).map(h => h.name.toLowerCase()));
	return party.filter(h => !ids.has(h.id) && !names.has(h.name.toLowerCase()));
}

/** What Add the party says: "Added 2 heroes", or that everyone is already in. */
export function partyAddedText(n: number): string {
	return n ? `Added ${n} hero${n === 1 ? '' : 'es'}` : 'The whole party is already here';
}
