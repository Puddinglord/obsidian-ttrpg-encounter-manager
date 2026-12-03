// Asking before something replaces the fight in a tracker, the same way in every game.
// Each game says whether its fight is worth asking about (started, stopped part-way, or
// someone already hurt); the question and its words live here.

import type { App } from 'obsidian';
import { confirmAction } from '../touch';

/** The fight a tracker holds, as the question describes it. */
export interface HeldFight {
	name: string;
	combatants: number;
	/** The round it's in (or was stopped at). */
	round: number;
	/** Combat has started (turns are running). */
	started: boolean;
	/** Combat was stopped part-way. */
	paused?: boolean;
	/** The game's tracker can save a fight to a note (then the question says so). */
	canSave?: boolean;
}

/** Where the held fight is, in words: "in round 3", "stopped at round 2", "already has damage on it". */
export function heldFightState(f: HeldFight): string {
	if (f.started) return `in round ${f.round}`;
	if (f.paused) return `stopped at round ${f.round}`;
	return 'already has damage on it';
}

/**
 * Ask before `incoming` replaces `held`. Pass null when nothing would be lost (no fight, or one
 * that hasn't begun); then it's true straight away. True means go ahead.
 */
export function confirmReplaceFight(app: App, held: HeldFight | null, incoming: string): Promise<boolean> {
	if (!held) return Promise.resolve(true);
	const n = held.combatants;
	return confirmAction(app, `Replace "${held.name}"?`,
		`The tracker holds "${held.name}" (${n} combatant${n === 1 ? '' : 's'}), which is ${heldFightState(held)}. Loading "${incoming}" replaces it, along with its HP, conditions and log.${held.canSave ? ' To keep it, cancel and save the fight to a note from the tracker first.' : ''}`,
		'Replace', true);
}

/** Ask before clearing a fight. True means go ahead. */
export function confirmClearFight(app: App, name: string, verb: 'Clear' | 'Delete' = 'Clear'): Promise<boolean> {
	return confirmAction(app, `${verb} "${name}"?`, 'Everyone in it and its combat log will be removed.', verb, true);
}
