// A character's `conditions:` property, in every game: a list of names, matched
// in any case as the trackers match them (tracker/conditions.ts findCondition),
// and gone from the note when the last one ends. Pure.

import { text } from './values';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The names in a `conditions:` value: a list, or text with commas. */
export function conditionNames(v: unknown): string[] {
	const all = Array.isArray(v) ? v.map(text) : typeof v === 'string' ? v.split(',') : [];
	return all.map(s => s.trim()).filter(Boolean);
}

/** Put a condition on (once, whatever its case). */
export function putConditionName(fm: Record<string, unknown>, name: string): void {
	const now = conditionNames(fm.conditions);
	const n = name.trim();
	if (!n) return;
	fm.conditions = now.some(x => same(x, n)) ? now : [...now, n];
}

/** End a condition (in any case); the property goes when it was the last. */
export function dropConditionName(fm: Record<string, unknown>, name: string): void {
	const left = conditionNames(fm.conditions).filter(x => !same(x, name));
	if (left.length) fm.conditions = left; else delete fm.conditions;
}
