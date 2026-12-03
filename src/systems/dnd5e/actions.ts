// 5e's part of what every game does from the command palette, Omnisearch, the
// "/" menu and the tracker: search the compendium in a dialog, pick monsters to
// add to the fight.

import { insertReference } from '../../core/compendium/refs';
import { rateRow, renderFightStatus } from '../../core/difficulty';
import type { GameActions } from '../../core/game-commands';
import { addMonster, addParty5e, end, isRunning, nextTurn, startCombat } from './combat';
import { startRolls5e } from './settings';
import { Compendium5eModal, openCompendium5eModal, pickMonster5e } from './compendium-modal';
import { entryReference5e, SEGMENTS_5E, type Entry5e } from './compendium-entries';
import { fightStatus5e, foeAlone5e } from './fight-rating';
import type { Dnd5eRuntime } from './runtime';

/**
 * Add monsters to the fight from the compendium (the tracker's Add monster, Add monster to encounter…,
 * /add with nothing after it): "3 goblin" for three, Cmd/Ctrl+Enter to add and keep going, each row
 * rated for the party and the fight's state over the list.
 */
export function pickMonsterToAdd5e(rt: Dnd5eRuntime): Compendium5eModal {
	const fight = rt.fights.fight;
	const add = (e: Entry5e, n: number) => rt.fights.change(f => addMonster(f, e.monster!.monster, n, { sourceFile: e.monster!.filePath || undefined }));
	const modal = pickMonster5e(rt, {
		title: 'Add to the fight', pickLabel: 'Add and close', path: fight.sourcePath ?? rt.plugin.campaigns.active?.home.path, edition: rt.fightEdition(), counts: true,
		placeholder: 'Search monsters… try 3 goblin, type:undead cr:1-4',
		pick: (e, n) => void rt.addToFight(e.monster!, n),
		keep: { label: 'Add and keep open', run: (e, n) => add(e, n) },
		decorate: (e, row, n) => {
			const alone = e.monster ? foeAlone5e(rt, e.monster.monster, rt.fightEdition(), n) : null;
			if (alone) rateRow(row, alone.rating, alone.what);
		},
		status: {
			draw: (el, e, n) => renderFightStatus(el, fightStatus5e(rt, () => modal.close(), e?.monster ? { name: e.name, monster: e.monster.monster, count: n } : undefined)),
			watch: (redraw) => [rt.fights.on('changed', redraw), rt.plugin.events.on('party-changed', redraw)],
		},
	});
	return modal;
}

/**
 * The search-everything dialog (Search the compendium…, Omnisearch's "Search the compendium for …"), as
 * Nimble's: every tab, Enter opens the entry (a monster's quick look, anything else's card),
 * Cmd/Ctrl+Enter inserts its reference in the note. For the active campaign's edition.
 */
export function searchCompendium5e(rt: Dnd5eRuntime, query = ''): Compendium5eModal {
	const path = rt.plugin.campaigns.active?.home.path;
	return openCompendium5eModal(rt, {
		title: 'Compendium',
		segment: 'all',
		segments: SEGMENTS_5E.map(s => s.id),
		query,
		path,
		pickLabel: 'Open',
		pick: (e) => { if (e.monster) rt.quickLook(e.monster, path ?? ''); else if (e.hit) rt.openCard(e.hit, path ?? ''); },
		keep: { label: 'Insert reference', run: (e) => insertReference(rt.plugin.app, entryReference5e(e), e.name) },
	});
}

/** Every hero in the party not in the fight yet (matched by their id), with their HP and AC; how many. */
export function addPartyToFight5e(rt: Dnd5eRuntime): number {
	return rt.fights.change(f => addParty5e(f, rt.plugin.settings.party));
}

/** 5e's part of the palette's game commands (core/game-commands.ts). 5e takes turns in initiative order: Next turn, no rounds to skip to. */
export function dnd5eActions(rt: Dnd5eRuntime): GameActions {
	const fight = () => rt.fights.fight;
	return {
		searchCompendium: () => { searchCompendium5e(rt); },
		addMonster: () => { pickMonsterToAdd5e(rt); },
		addParty: () => addPartyToFight5e(rt),
		startCombat: {
			can: () => !isRunning(fight()) && fight().combatants.length > 0,
			run: () => { rt.fights.turn(f => startCombat(f, Math.random, startRolls5e(rt.plugin))); },
		},
		nextTurn: { can: () => isRunning(fight()), run: () => { rt.fights.turn(f => nextTurn(f)); } },
		endCombat: { can: () => isRunning(fight()), run: () => { rt.fights.change(f => end(f)); } },
	};
}
