// How hard the fight in the tracker is for the party, by the campaign's edition: what everything that
// adds monsters to it shows (the Add dialog, /add, Omnisearch, the notices). Counts what's still up.

import type { FightStatus } from '../../core/difficulty';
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

/** "4 heroes, level 2". */
export function partyText5e(levels: number[]): string {
	return `${levels.length} hero${levels.length === 1 ? '' : 'es'}, level ${[...new Set(levels)].join('/')}`;
}

/** The current fight, with `extra` in it, against the party; null when there's nothing to rate. */
export function fightRating5e(rt: Dnd5eRuntime, extra: FightGroup5e[] = []): Rating5e | null {
	const groups = [...fightGroups5e(rt.fights.fight), ...extra];
	return groups.length ? rateEncounter5e(groups, rt.partyLevels(), rt.fightEdition()) : null;
}

/** How hard `count` of a monster is on its own, by the rules given; null when it has no CR or XP to go by. */
export const counts5e = (m: Dnd5eMonster) => !!m.cr || m.xp !== undefined;

export function foeAlone5e(rt: Dnd5eRuntime, monster: Dnd5eMonster, edition: Dnd5eEdition, count = 1): { rating: Rating5e; what: string } | null {
	if (!counts5e(monster)) return null;
	const levels = rt.partyLevels();
	return { rating: rateEncounter5e([{ monster, count }], levels, edition), what: `${count} × ${monster.name} for ${partyText5e(levels)}` };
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
		then: add ? { count: add.count, name: add.name, rating: rateEncounter5e([...groups, add], levels, edition) } : undefined,
		party: `${partyText5e(levels)}${rt.plugin.settings.party.length ? '' : ' (no party set)'}`,
		openParty: () => { close(); rt.plugin.openParty(); },
	};
}
