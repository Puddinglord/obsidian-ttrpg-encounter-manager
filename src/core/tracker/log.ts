// A fight's log, kept the same length in every game. Nimble saves it newest first, 5e oldest first
// (saved fights keep their order); either way only the last FIGHT_LOG_LIMIT lines are kept. Pure.

import { conditionLabel } from './conditions';

export interface FightLogLine { round: number; text: string; time: number }

export const FIGHT_LOG_LIMIT = 200;

/** A line onto a log kept oldest first, in place; the oldest drop off past the limit. */
export function appendLogLine(log: FightLogLine[], line: FightLogLine): void {
	log.push(line);
	if (log.length > FIGHT_LOG_LIMIT) log.splice(0, log.length - FIGHT_LOG_LIMIT);
}

/** A line onto a log kept newest first: the new log; the oldest drop off past the limit. */
export function prependLogLine(log: readonly FightLogLine[] | undefined, line: FightLogLine): FightLogLine[] {
	return [line, ...(log ?? [])].slice(0, FIGHT_LOG_LIMIT);
}

// The lines both games write the same way.

/** "Goblin, Goblin 2 join the fight". */
export function joinLine(labels: readonly string[]): string {
	return `${labels.join(', ')} join${labels.length === 1 ? 's' : ''} the fight`;
}

/** "Ogre is Poisoned", "Ogre is Bleeding 2 (3 rounds)". */
export function conditionOnLine(who: string, name: string, value?: number, rounds?: number): string {
	return `${who} is ${conditionLabel({ name, value })}${rounds ? ` (${rounds} round${rounds === 1 ? '' : 's'})` : ''}`;
}

/** "Ogre is no longer Poisoned". */
export function conditionOffLine(who: string, name: string): string {
	return `${who} is no longer ${name}`;
}
