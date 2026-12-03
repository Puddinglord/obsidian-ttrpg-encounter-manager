// Who an encounter is rated against, in every game.

import type EmberVaultPlugin from '../../main';

/** A level per hero: the party's, or with no heroes entered, the campaign's starting level and hero count. */
export function partyLevels(plugin: EmberVaultPlugin): number[] {
	const party = plugin.settings.party;
	if (party.length) return party.map(p => p.level || 1);
	const d = plugin.campaigns?.defaults() ?? { level: 1, heroes: plugin.settings.defaultPartySize || 4 };
	return Array.from({ length: d.heroes }, () => d.level);
}

/**
 * Who a fight is rated against, as every game says it: "4 heroes, level 2", "1 hero, level 3"; mixed levels are
 * listed, lowest first: "3 heroes, levels 2/3". With no party entered (the campaign's level and count): "4 level-1 heroes".
 */
export function partyPhrase(levels: readonly number[], entered: boolean): string {
	const n = levels.length;
	const heroes = n === 1 ? 'hero' : 'heroes';
	const distinct = [...new Set(levels)].sort((a, b) => a - b);
	if (distinct.length > 1) return `${n} ${heroes}, levels ${distinct.join('/')}`;
	const level = distinct[0] ?? 1;
	return entered ? `${n} ${heroes}, level ${level}` : `${n} level-${level} ${heroes}`;
}

/** The party as the Add dialogs, a monster's rating and the encounter block say it: the phrase, and "(no party set)" when none is entered. */
export function partyLine(levels: readonly number[], entered: boolean): string {
	return `${partyPhrase(levels, entered)}${entered ? '' : ' (no party set)'}`;
}

/** Whether any heroes are entered for the active campaign (else levels come from its defaults). */
export const partyEntered = (plugin: EmberVaultPlugin): boolean => plugin.settings.party.length > 0;
