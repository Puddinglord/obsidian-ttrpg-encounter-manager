// How hard the fight in the tracker is for the party, by the campaign's edition: what everything that
// adds monsters to it shows (the Add dialog, /add, Omnisearch, the notices). Counts what's still up.

import { FightStatus, notCounted } from '../../core/difficulty';
import { partyEntered, partyLine } from '../../core/party-levels';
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

/** Who fights are rated against: "4 heroes, level 2", "3 heroes, levels 2/3" (core's partyLine, as Nimble says it). */
export function partyText5e(rt: Dnd5eRuntime): string {
	return partyLine(rt.partyLevels(), partyEntered(rt.plugin));
}

/** The current fight, with `extra` in it, against the party; null when there's nothing to rate. */
export function fightRating5e(rt: Dnd5eRuntime, extra: FightGroup5e[] = []): Rating5e | null {
	const groups = [...fightGroups5e(rt.fights.fight), ...extra];
	return groups.length ? rateEncounter5e(groups, rt.partyLevels(), rt.fightEdition()) : null;
}

/** Whether the rules can count it: it needs a CR or XP to go by. */
export const counts5e = (m: Dnd5eMonster) => !!m.cr || m.xp !== undefined;

/** How hard `count` of a monster is on its own, by the rules given; null when it has no CR or XP to go by. */
export function foeAlone5e(rt: Dnd5eRuntime, monster: Dnd5eMonster, edition: Dnd5eEdition, count = 1): { rating: Rating5e; what: string } | null {
	if (!counts5e(monster)) return null;
	return { rating: rateEncounter5e([{ monster, count }], rt.partyLevels(), edition), what: `${count} × ${monster.name} for ${partyText5e(rt)}` };
}

/** The Add dialog's line: the fight, and the fight with the selected monster. `close` puts the dialog away
 * before the party opens (a campaign's is a panel behind it). */
export function fightStatus5e(rt: Dnd5eRuntime, close: () => void, add?: { name: string } & FightGroup5e): FightStatus {
	const groups = fightGroups5e(rt.fights.fight);
	const levels = rt.partyLevels();
	const edition = rt.fightEdition();
	return {
		count: groups.length,
		now: rateEncounter5e(groups, levels, edition),
		then: add ? { count: add.count, name: add.name, rating: rateEncounter5e([...groups, add], levels, edition), note: counts5e(add.monster) ? undefined : notCounted('CR') } : undefined,
		party: partyText5e(rt),
		openParty: () => { close(); rt.plugin.openParty(); },
	};
}
