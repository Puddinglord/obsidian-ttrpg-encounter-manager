// Creature rules for every tracker: which rules are due at a moment of the fight
// (Bloodied, a turn's start or end, a round, the fight starting), and how long an
// applied rule lasts (rounds, uses, until the end of its next turn, a save).
// A game's tracker keeps the rules on its creatures, asks the GM with a prompt,
// and applies the effects itself (they are the game's: armor is Nimble's).
//
// Saved: a monster's `rules` (in its note) and, inside a fight, each rule's
// `state` on that creature's own copy. Missing means no rules. Pure: no Obsidian imports.

import type { CreatureRule, HitDetails, RuleEffect, RuleHitMatch, RuleLasts, RuleWhen } from '../types';

/** One effect kind a game supports in creature rules (form + prompt summary). */
export interface RuleEffectDef {
	kind: string;
	label: string;
	/** Inputs the form shows for this effect. */
	fields: readonly ('amount' | 'armor' | 'condition' | 'target' | 'text' | 'damage-mod' | 'crit-mod' | 'monster' | 'per-hero')[];
	describe(effect: RuleEffect): string;
}

export const RULE_WHEN_LABELS: Record<RuleWhen, string> = {
	bloodied: 'When Bloodied',
	'zero-hp': 'At 0 HP',
	'turn-start': 'Start of turn',
	'turn-end': 'End of turn',
	'round-start': 'Start of round',
	'fight-start': 'Fight starts',
	hit: 'When hit',
	crit: 'When crit',
	'forced-move': 'When forcibly moved',
	manual: 'Manual (Fire button)',
};

export const RULE_LASTS_LABELS: Record<RuleLasts['kind'], string> = {
	removed: 'Until removed',
	rounds: 'N rounds',
	'next-turn': 'End of next turn',
	round: 'This round',
	uses: 'N uses',
	save: 'Save ends',
	permanent: 'Permanent',
};

/** Plain-language summary of one effect, falling back to reminder text for unknown kinds. */
export function describeEffect(effect: RuleEffect, catalog: readonly RuleEffectDef[] = []): string {
	const def = catalog.find(d => d.kind === effect.kind);
	if (def) return def.describe(effect);
	return effect.text?.trim() || effect.kind;
}

/** Plain-language summary of a rule's duration. */
export function describeLasts(lasts: RuleLasts | undefined): string {
	if (!lasts || lasts.kind === 'removed') return '';
	if (lasts.kind === 'rounds') return `for ${lasts.n ?? 1} round${(lasts.n ?? 1) === 1 ? '' : 's'}`;
	if (lasts.kind === 'next-turn') return 'until end of next turn';
	if (lasts.kind === 'round') return 'this round';
	if (lasts.kind === 'uses') return `${lasts.n ?? 1} use${(lasts.n ?? 1) === 1 ? '' : 's'}`;
	if (lasts.kind === 'save') return `${lasts.ability || 'Save'}${lasts.dc ? ` DC ${lasts.dc}` : ''} ends`;
	return 'permanent';
}

/** Plain-language summary of a hit-match filter. */
export function describeHitMatch(match: RuleHitMatch | undefined): string {
	if (!match) return '';
	const parts: string[] = [];
	if (match.hitNumber !== undefined) parts.push(`hit #${match.hitNumber}${match.perRound ? '/rd' : ''}`);
	if (match.parity) parts.push(`${match.parity} ${match.parityOf === 'die' ? 'Primary Die' : 'hit'}`);
	if (match.exactDamage !== undefined) parts.push(`damage = ${match.exactDamage}`);
	else if (match.minDamage !== undefined) parts.push(`damage ≥ ${match.minDamage}`);
	if (match.primaryDie !== undefined) parts.push(`Primary Die = ${match.primaryDie}`);
	if (match.damageType) parts.push(`${match.notMatch ? 'not ' : ''}${match.damageType}`);
	if (match.weapon) parts.push(`${match.notMatch ? 'not ' : ''}${match.weapon}`);
	return parts.join(', ');
}

/** Plain-language one-line summary for a rule card ("When Bloodied: gain Medium armor, for 3 rounds"). */
export function describeRule(rule: CreatureRule, catalog: readonly RuleEffectDef[] = []): string {
	const parts = rule.effects.map(e => describeEffect(e, catalog)).filter(Boolean);
	const body = parts.join('; ') || rule.description?.trim() || 'Reminder';
	const dur = describeLasts(rule.lasts);
	const filter = rule.when === 'hit' || rule.when === 'crit' ? describeHitMatch(rule.match) : '';
	const when = `${RULE_WHEN_LABELS[rule.when]}${filter ? ` (${filter})` : ''}`;
	return `${when}: ${body}${dur ? ` (${dur})` : ''}`;
}

/** Rules that fire at a point in time ask once per round, so Back then Next never asks twice. Bloodied and 0 HP fire when HP crosses them. */
const TIMED: readonly RuleWhen[] = ['turn-start', 'turn-end', 'round-start', 'fight-start'];

/** The rules to ask about now. Timed ones are marked as asked for this round. */
export function dueRules(rules: CreatureRule[] | undefined, when: RuleWhen, round: number): CreatureRule[] {
	const key = `${when}:${round}`;
	const due = (rules ?? []).filter(r => r.when === when && (!TIMED.includes(when) || r.state?.fired !== key));
	if (TIMED.includes(when)) for (const r of due) r.state = { ...r.state, fired: key };
	return due;
}

/** A rule was applied: count the use or start the rounds. True when that was its last. */
export function applied(rule: CreatureRule): boolean {
	const lasts = rule.lasts;
	rule.state = { ...rule.state, applied: true };
	if (lasts?.kind === 'rounds') rule.state.left ??= lasts.n ?? 1;
	if (lasts?.kind === 'uses') {
		rule.state.left = (rule.state.left ?? lasts.n ?? 1) - 1;
		return rule.state.left <= 0;
	}
	return false;
}

/** Rules whose time ran out at a round's start or a creature's turn end. The caller removes them. */
export function expiredRules(rules: CreatureRule[] | undefined, at: 'round-start' | 'turn-end'): CreatureRule[] {
	return (rules ?? []).filter(r => {
		if (!r.state?.applied) return false;
		const k = r.lasts?.kind;
		if (at === 'turn-end') return k === 'next-turn';
		if (k === 'round') return true;
		if (k !== 'rounds') return false;
		r.state.left = (r.state.left ?? 1) - 1;
		return r.state.left <= 0;
	});
}

/** Applied rules a save ends: the GM is asked at the end of the creature's turn. */
export function saveEnds(rules: CreatureRule[] | undefined): CreatureRule[] {
	return (rules ?? []).filter(r => r.state?.applied && r.lasts?.kind === 'save');
}

/** True when a `hit` or `crit` rule matches the incoming hit (1-based `hitIndex` and `hitIndexThisRound`). */
export function matchHit(rule: CreatureRule, hit: HitDetails, hitIndex: number, hitIndexThisRound: number): boolean {
	if (rule.when === 'crit') {
		if (!hit.crit) return false;
	} else if (rule.when !== 'hit') {
		return false;
	}
	const m = rule.match;
	if (!m) return true;
	const count = m.perRound ? hitIndexThisRound : hitIndex;
	if (m.hitNumber !== undefined && count !== m.hitNumber) return false;
	if (m.parity) {
		const val = m.parityOf === 'die' ? hit.primaryDie : count;
		if (val === undefined) return false;
		const isEven = val % 2 === 0;
		if (m.parity === 'even' ? !isEven : isEven) return false;
	}
	if (m.exactDamage !== undefined && hit.amount !== m.exactDamage) return false;
	if (m.minDamage !== undefined && hit.amount < m.minDamage) return false;
	if (m.primaryDie !== undefined && hit.primaryDie !== m.primaryDie) return false;
	if (m.damageType) {
		const actual = (hit.damageType ?? '').trim().toLowerCase();
		const want = m.damageType.trim().toLowerCase();
		const matched = !!actual && actual.includes(want);
		if (m.notMatch ? matched : !matched) return false;
	}
	if (m.weapon) {
		const actual = (hit.weapon ?? '').trim().toLowerCase();
		const want = m.weapon.trim().toLowerCase();
		const matched = !!actual && actual.includes(want);
		if (m.notMatch ? matched : !matched) return false;
	}
	return true;
}

/** Rules whose `hit` or `crit` trigger matches the incoming hit (excluding GM-overridden rule IDs). */
export function dueHitRules(rules: CreatureRule[] | undefined, hit: HitDetails, hitIndex: number, hitIndexThisRound: number): CreatureRule[] {
	const skipped = new Set(hit.overriddenRuleIds ?? []);
	return (rules ?? []).filter(r => !skipped.has(r.id) && matchHit(r, hit, hitIndex, hitIndexThisRound));
}
