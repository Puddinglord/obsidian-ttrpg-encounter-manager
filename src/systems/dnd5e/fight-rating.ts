// How hard the fight in the tracker is for the party, by the campaign's edition: what everything that
// adds monsters to it shows (the Add dialog, /add, Omnisearch, the notices). Counts what's still up.
// 5e's rule (the monsters' XP against the party's thresholds) in core's fightRatings, which shows it.

import { fightRatings, FightStatus } from '../../core/difficulty';
import { Fight5e, isDefeated } from './combat';
import type { Dnd5eEdition } from './editions';
import { Rating5e, rateEncounter5e } from './rules';
import type { Dnd5eRuntime } from './runtime';
import type { Dnd5eMonster } from './types';

export interface FightGroup5e { monster: Dnd5eMonster; count: number }

/** The monsters still up, as rateEncounter5e takes them. */
export function fightGroups5e(f: Fight5e): FightGroup5e[] {
	return f.combatants.filter(c => c.side === 'monster' && c.monster && !isDefeated(c)).map(c => ({ monster: c.monster!, count: 1 }));
}

/** Whether the rules can count it: it needs a CR or XP to go by. */
export const counts5e = (m: Dnd5eMonster) => !!m.cr || m.xp !== undefined;

/** Rated by `edition`'s rules, else the fight's (its note's campaign's). */
const ratings5e = (rt: Dnd5eRuntime, edition?: Dnd5eEdition) => fightRatings({
	plugin: rt.plugin,
	fight: () => fightGroups5e(rt.fights.fight),
	rate: (groups, levels) => rateEncounter5e(groups, levels, edition ?? rt.fightEdition()),
	counts: counts5e,
	measure: 'CR',
});

/** Who fights are rated against: "4 heroes, level 2", "3 heroes, levels 2/3" (core's partyLine, as Nimble says it). */
export function partyText5e(rt: Dnd5eRuntime): string {
	return ratings5e(rt).partyText();
}

/** The current fight, with `extra` in it, against the party; null when there's nothing to rate. */
export function fightRating5e(rt: Dnd5eRuntime, extra: FightGroup5e[] = []): Rating5e | null {
	return ratings5e(rt).fightRating(extra);
}

/** How hard `count` of a monster is on its own, by the rules given; null when it has no CR or XP to go by. */
export function foeAlone5e(rt: Dnd5eRuntime, monster: Dnd5eMonster, edition: Dnd5eEdition, count = 1): { rating: Rating5e; what: string } | null {
	return ratings5e(rt, edition).foeAlone(monster, count);
}

/** The Add dialog's line: the fight, and the fight with the selected monster. */
export function fightStatus5e(rt: Dnd5eRuntime, close: () => void, add?: { name: string } & FightGroup5e): FightStatus {
	return ratings5e(rt).fightStatus(close, add);
}
