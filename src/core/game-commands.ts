// The command palette's game commands, registered once for every game: Search the
// compendium…, Add monster to encounter…, Add the party, and the fight's steps (start,
// next turn, next round, end, resume). Each acts on the active campaign's game through
// its `actions` (GameSystem); a game that hasn't got one (5e has no rounds to skip to,
// Nimble no turn order) leaves that command out of the palette and Omnisearch.
// The ids are the ones Nimble registered first, so hotkeys people set still work.

import { Notice } from 'obsidian';
import type EmberVaultPlugin from '../../main';

/** One step of a fight. */
export interface FightStep {
	/** Can it run now (a fight to start, one under way, one paused)? */
	can(): boolean;
	run(): void;
}

/** What the shared commands do in a game's campaigns. Every member is optional. */
export interface GameActions {
	/** The search-everything compendium dialog. */
	searchCompendium?(): void;
	/** The monster picker, adding to the fight. */
	addMonster?(): void;
	/** The party's heroes into the fight, those not in it yet; how many were added. */
	addParty?(): number;
	startCombat?: FightStep;
	nextTurn?: FightStep;
	nextRound?: FightStep;
	endCombat?: FightStep;
	resumeCombat?: FightStep;
}

interface GameCommand {
	id: string;
	name: string;
	icon?: string;
	/** Players may use it too (looking things up); the rest are the GM's. */
	everyone?: boolean;
	step(a: GameActions, plugin: EmberVaultPlugin): FightStep | undefined;
}

const always = (run: () => void): FightStep => ({ can: () => true, run });

export const GAME_COMMANDS: readonly GameCommand[] = [
	{ id: 'search-compendium', name: 'Search the compendium…', icon: 'library', everyone: true, step: a => a.searchCompendium && always(() => a.searchCompendium!()) },
	{ id: 'add-monster', name: 'Add monster to encounter…', icon: 'plus', step: a => a.addMonster && always(() => a.addMonster!()) },
	{ id: 'add-party', name: 'Add the party to the encounter', icon: 'users', step: (a, plugin) => a.addParty && always(() => addParty(plugin, () => a.addParty!())) },
	{ id: 'start-combat', name: 'Start combat', icon: 'play', step: a => a.startCombat },
	{ id: 'next-turn', name: 'Next turn', icon: 'skip-forward', step: a => a.nextTurn },
	{ id: 'next-round', name: 'Next round', icon: 'skip-forward', step: a => a.nextRound },
	{ id: 'end-combat', name: 'End combat', icon: 'square', step: a => a.endCombat },
	{ id: 'resume-combat', name: 'Resume combat', icon: 'play', step: a => a.resumeCombat },
];

/** With no party yet, the party editor; else the heroes in, and how many. */
function addParty(plugin: EmberVaultPlugin, add: () => number): void {
	if (!plugin.settings.party.length) { plugin.openParty(); return; }
	const n = add();
	new Notice(n ? `Added ${n} hero${n === 1 ? '' : 'es'}` : 'The whole party is already in this encounter');
}

/** The step a command takes right now in the active campaign's game, if it can run. */
export function gameCommandStep(plugin: EmberVaultPlugin, c: GameCommand): FightStep | undefined {
	if (!c.everyone && plugin.playerView()) return undefined;
	const actions = plugin.system().actions?.(plugin);
	const step = actions && c.step(actions, plugin);
	return step?.can() ? step : undefined;
}

/** Register the game commands (once, at load). */
export function registerGameCommands(plugin: EmberVaultPlugin): void {
	// Starts a reference in the note's game (`nimble:`, `5e:`); its autocomplete takes over from there.
	plugin.addCommand({
		id: 'insert-reference', name: 'Insert monster reference',
		editorCheckCallback: (checking, editor, ctx) => {
			const prefix = plugin.inlineRefs.prefix(plugin.system(ctx.file?.path).id);
			if (!prefix) return false;
			if (!checking) editor.replaceSelection(`\`${prefix}`);
			return true;
		},
	});
	for (const c of GAME_COMMANDS) {
		plugin.addCommand({
			id: c.id, name: c.name, icon: c.icon,
			checkCallback: (checking) => {
				const step = gameCommandStep(plugin, c);
				if (!step) return false;
				if (!checking) step.run();
				return true;
			},
		});
	}
}
