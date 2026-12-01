// How hard the fight in the tracker is for the party: what everything that adds monsters to it shows
// (the Add dialog, Add several, /add, Omnisearch, the notices). Counts what's still up, so monsters
// beaten in an earlier fight don't make the next one look harder.

import type EmberVaultPlugin from '../../../main';
import type { FightStatus } from '../../core/difficulty';
import { partyLevels } from '../../core/party-levels';
import { isDown, isHero, isMinionGroup } from './encounters';
import { EncounterRating, levelValue, monsterRole, partyPhrase, rateEncounter } from './rules';
import { nimble } from './runtime';
import type { Encounter, NimbleMonster } from './types';

export interface FightGroup { monster: NimbleMonster; count: number }

/** The monsters still up, as rateEncounter takes them. */
export function fightGroups(enc: Encounter | null | undefined): FightGroup[] {
	return (enc?.creatures ?? []).filter(c => !isHero(c) && !isDown(c))
		.map(c => ({ monster: c.monster, count: isMinionGroup(c) ? c.alive ?? 0 : 1 }));
}

/** The current fight, with `extra` in it, against the party; null when there's nothing to rate. */
export function fightRating(plugin: EmberVaultPlugin, extra: FightGroup[] = []): EncounterRating | null {
	const groups = [...fightGroups(nimble().encounters.active), ...extra];
	return groups.length ? rateEncounter(groups, partyLevels(plugin)) : null;
}

/** Whether the rules can count it: a minion is worth half the party's level, anything else needs a level of its own. */
export const counts = (m: NimbleMonster) => monsterRole(m) === 'minion' || levelValue(m.level) !== null;

/** How hard `count` of a monster is on its own; null when it has no level to go by. */
export function foeAlone(plugin: EmberVaultPlugin, monster: NimbleMonster, count = 1): { rating: EncounterRating; what: string } | null {
	if (!counts(monster)) return null;
	return { rating: rateEncounter([{ monster, count }], partyLevels(plugin)), what: `${count} × ${monster.name} for ${partyText(plugin)}` };
}

/** Who fights are rated against: "4 heroes, level 2". */
export function partyText(plugin: EmberVaultPlugin): string {
	const entered = plugin.settings.party.length > 0;
	return `${partyPhrase(partyLevels(plugin), entered)}${entered ? '' : ' (no party set)'}`;
}

/** The Add dialog's line: the fight, and the fight with the selected monster. `close` puts the dialog away
 * before the party opens (a campaign's is a panel behind it). */
export function fightStatus(plugin: EmberVaultPlugin, close: () => void, add?: { name: string } & FightGroup): FightStatus {
	const groups = fightGroups(nimble().encounters.active);
	const levels = partyLevels(plugin);
	return {
		count: groups.reduce((n, g) => n + g.count, 0),
		now: rateEncounter(groups, levels),
		then: add ? { count: add.count, name: add.name, rating: rateEncounter([...groups, add], levels), note: counts(add.monster) ? undefined : 'no level, not counted' } : undefined,
		party: partyText(plugin),
		openParty: () => { close(); plugin.openParty(); },
	};
}
