// Who an encounter is rated against, in every game.

import type EmberVaultPlugin from '../../main';

/** A level per hero: the party's, or with no heroes entered, the campaign's starting level and hero count. */
export function partyLevels(plugin: EmberVaultPlugin): number[] {
	const party = plugin.settings.party;
	if (party.length) return party.map(p => p.level || 1);
	const d = plugin.campaigns?.defaults() ?? { level: 1, heroes: plugin.settings.defaultPartySize || 4 };
	return Array.from({ length: d.heroes }, () => d.level);
}
