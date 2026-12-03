// How hard the fight in the tracker is for the party: what everything that adds monsters to it shows
// (the Add dialog, Add several, /add, Omnisearch, the notices). Counts what's still up, so monsters
// beaten in an earlier fight don't make the next one look harder. Nimble's rule (monster levels against
// the party's levels) in core's fightRatings, which shows it.

import type EmberVaultPlugin from '../../../main';
import { fightRatings, FightStatus } from '../../core/difficulty';
import { FightGroup, fightGroups } from './encounters';
import { EncounterRating, levelValue, monsterRole, rateEncounter } from './rules';
import { nimble } from './runtime';
import type { NimbleMonster } from './types';

export type { FightGroup } from './encounters';
export { fightGroups } from './encounters';

/** Whether the rules can count it: a minion is worth half the party's level, anything else needs a level of its own. */
export const counts = (m: NimbleMonster) => monsterRole(m) === 'minion' || levelValue(m.level) !== null;

const ratings = (plugin: EmberVaultPlugin) => fightRatings({
	plugin,
	fight: () => fightGroups(nimble().encounters.active),
	rate: rateEncounter,
	counts,
	measure: 'level',
});

/** The current fight, with `extra` in it, against the party; null when there's nothing to rate. */
export function fightRating(plugin: EmberVaultPlugin, extra: FightGroup[] = []): EncounterRating | null {
	return ratings(plugin).fightRating(extra);
}

/** How hard `count` of a monster is on its own; null when it has no level to go by. */
export function foeAlone(plugin: EmberVaultPlugin, monster: NimbleMonster, count = 1): { rating: EncounterRating; what: string } | null {
	return ratings(plugin).foeAlone(monster, count);
}

/** Who fights are rated against: "4 heroes, level 2" (core's partyLine, as 5e says it). */
export function partyText(plugin: EmberVaultPlugin): string {
	return ratings(plugin).partyText();
}

/** The Add dialog's line: the fight, and the fight with the selected monster. */
export function fightStatus(plugin: EmberVaultPlugin, close: () => void, add?: { name: string } & FightGroup): FightStatus {
	return ratings(plugin).fightStatus(close, add);
}
