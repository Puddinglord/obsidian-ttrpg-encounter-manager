// Nimble's part of the palette's game commands (core/game-commands.ts): search the
// compendium, add a monster or the party, and the active encounter's steps. Nimble
// takes turns by side, so it has rounds and no "next turn".

import type EmberVaultPlugin from '../../../main';
import type { FightStep, GameActions } from '../../core/game-commands';
import { openCompendiumSearch } from './compendium-modal';
import { nimble } from './runtime';

export function nimbleActions(plugin: EmberVaultPlugin): GameActions {
	const store = () => nimble().encounters;
	/** A step on the active encounter. */
	const onActive = (run: (encId: string) => void, can: (paused: boolean) => boolean = () => true): FightStep => ({
		can: () => { const enc = store().active; return !!enc && can(!!enc.paused); },
		run: () => { const enc = store().active; if (enc) run(enc.id); },
	});
	return {
		searchCompendium: () => { openCompendiumSearch(plugin); },
		addMonster: () => nimble().openAddMonsterModal(),
		addParty: () => store().addParty(),
		startCombat: onActive(id => store().start(id)),
		nextRound: onActive(id => store().nextRound(id)),
		endCombat: onActive(id => { store().end(id); }),
		resumeCombat: onActive(id => store().resume(id), paused => paused),
	};
}
