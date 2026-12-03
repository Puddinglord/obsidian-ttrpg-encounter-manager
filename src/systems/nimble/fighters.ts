// What a line of an encounter block fights with: a monster from the index, or one of the campaign's
// NPC notes with stats, made into a monster the way Add to fight on the NPC's card makes it (its
// stat block under its own name, its own level, armor and HP on top). The block, its balance, the
// builder and Run all read lines through here, so an NPC counts wherever a monster does. The
// lookup is core's (core/fighters.ts, 5e's too); Nimble supplies its index and npcMonster.

import type EmberVaultPlugin from '../../../main';
import type { EncounterDefMonster } from '../../core/encounter-def';
import * as core from '../../core/fighters';
import type { NpcInfo } from '../../core/campaigns';
import { npcMonster, statblockName } from './npc';
import { nimble } from './runtime';
import type { MonsterIndexEntry, NimbleMonster } from './types';

export interface Fighter {
	/** The monster (for an NPC: its note's path, its name, its numbers). */
	entry: MonsterIndexEntry;
	/** Set when the line is an NPC note. */
	npc?: NpcInfo;
}

/** Nimble's part of the lookup: its index, its `statblock:` names, its NPC-as-monster. */
export const NIMBLE_FIGHTERS: core.FighterGame<NimbleMonster> = {
	monster: (name, from) => nimble().index.get(name, from),
	statblock: statblockName,
	npc: (name, props, base) => { const monster = npcMonster(name, props, base?.monster); return monster ? { monster } : undefined; },
};

/** An NPC note seen from `from`, as a monster; undefined when there's no such NPC or nothing to fight with. */
export function npcFighter(plugin: EmberVaultPlugin, name: string, from?: string): Fighter | undefined {
	return core.npcFighter(plugin.campaigns, NIMBLE_FIGHTERS, name, from);
}

/** A line of a block: a [[link]] to an NPC means the NPC; any other name is a monster first, then an NPC. */
export function fighterFor(plugin: EmberVaultPlugin, m: Pick<EncounterDefMonster, 'name' | 'written'>, from?: string): Fighter | undefined {
	return core.fighterFor(plugin.campaigns, NIMBLE_FIGHTERS, m, from);
}
