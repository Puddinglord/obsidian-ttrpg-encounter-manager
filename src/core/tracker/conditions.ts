// A combatant's list of conditions, changed the same way in every game's tracker: put one on (or
// update it), change its count or value, take it off, and run a turn boundary over a fight.
// Each game keeps its own log lines and saving; what happens to the list lives here. Pure.

import type { AppliedCondition, ConditionTiming } from '../types';
import { applyTiming, ApplyContext, EffectBearer, turnEvent, TurnEventResult, TurnMoment } from './effects';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A condition's name as every tracker shows and logs it, with its value when it has one: "Bleeding 2", "Exhaustion 3", "Prone". */
export function conditionLabel(c: Pick<AppliedCondition, 'name' | 'value'>): string {
	return c.value !== undefined && c.value !== 0 ? `${c.name} ${c.value}` : c.name;
}

/** A condition on the list by name, in any case. */
export function findCondition(list: readonly AppliedCondition[], name: string): AppliedCondition | undefined {
	return list.find(x => same(x.name, name));
}

export interface PutCondition {
	/** A count in rounds (0 or less: none). */
	rounds?: number;
	value?: number;
	/** Its timing: a preset's, a custom condition's, or the GM's (core/tracker/effects.ts). */
	timing?: ConditionTiming;
}

/**
 * Put a condition on, in place. Already there with no timing given, only its count and value change
 * (its timing, and what already fired this round, stay). Already there with a timing, it's put on
 * afresh in the same place, keeping its name, its value unless a new one is given, and what fired.
 */
export function putCondition(list: AppliedCondition[], name: string, o: PutCondition, ctx: Omit<ApplyContext, 'value'>): { applied: AppliedCondition; added: boolean } {
	const existing = findCondition(list, name);
	if (existing && !o.timing) {
		patchCondition(existing, { rounds: o.rounds, value: o.value });
		return { applied: existing, added: false };
	}
	const timing: ConditionTiming = { ...o.timing };
	if (o.rounds !== undefined && o.rounds > 0) timing.rounds = o.rounds;
	const applied = applyTiming(existing?.name ?? name, timing, { ...ctx, value: o.value ?? existing?.value });
	if (!existing) {
		list.push(applied);
		return { applied, added: true };
	}
	if (existing.fired) applied.fired = existing.fired;
	list[list.indexOf(existing)] = applied;
	return { applied, added: false };
}

/** Change a condition's count (null or 0: until removed) or value (null: none; at least 1). Undefined leaves it. */
export function patchCondition(c: AppliedCondition, patch: { rounds?: number | null; value?: number | null }): void {
	if (patch.rounds !== undefined) {
		if (patch.rounds === null || patch.rounds <= 0) delete c.rounds;
		else c.rounds = patch.rounds;
		delete c.tickedRound;
	}
	if (patch.value !== undefined) {
		if (patch.value === null) delete c.value;
		else c.value = Math.max(1, patch.value);
	}
}

/** The list without the named condition, or null when it isn't there. */
export function dropCondition(list: readonly AppliedCondition[], name: string): AppliedCondition[] | null {
	if (!findCondition(list, name)) return null;
	return list.filter(x => !same(x.name, name));
}

/**
 * A turn boundary over a whole fight (core/tracker/effects.ts turnEvent): conditions count down and
 * end, in place on each combatant, and the result says what ended and what to ask. `out`: who's down
 * (their conditions don't fire).
 */
export function runTurnBoundary<T extends { id: string; conditions: AppliedCondition[] }>(fighters: T[], out: (c: T) => boolean, ev: TurnMoment): TurnEventResult {
	const bearers: EffectBearer[] = fighters.map(c => ({ id: c.id, conditions: c.conditions, out: out(c) }));
	const r = turnEvent(bearers, ev);
	bearers.forEach((b, i) => { fighters[i].conditions = b.conditions; });
	return r;
}
