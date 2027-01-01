// Nimble's creature-rule effects: the catalogue the form and prompts read, and
// the pure applier that updates a creature (and optionally a hero) when the GM
// clicks Apply. Pure: no Obsidian imports.

import { matchHit, type RuleEffectDef } from '../../core/tracker/rules';
import { type DamageMod, gainTempHp } from '../../core/tracker/hp';
import { dropCondition, putCondition } from '../../core/tracker/conditions';
import type { ConditionTiming, CreatureRule, HitDetails, RuleEffect } from '../../core/types';
import { heroDamage } from './rules';
import type { ArmorType, EncounterCreature } from './types';

const ARMOR_LABEL: Record<ArmorType, string> = { none: 'no armor', medium: 'Medium armor', heavy: 'Heavy armor' };

const DAMAGE_MOD_LABEL: Record<string, string> = {
	zero: 'ignore damage (0)',
	half: 'half damage',
	double: 'double damage',
	resisted: 'Resisted (−10)',
	vulnerable: 'Vulnerable (+10)',
	phased: 'Phased (even die 0, odd ×2)',
	layered: 'Layered Defense (0 → ½ → ×2)',
};

const CRIT_MOD_LABEL: Record<string, string> = {
	ignore: 'ignore crits',
	'only-on-die': 'crit only on Primary Die',
	force: 'treat hit as crit',
};

function asArmor(text: string | undefined): ArmorType {
	const v = (text ?? '').toLowerCase();
	if (v === 'heavy' || v === 'h') return 'heavy';
	if (v === 'medium' || v === 'm') return 'medium';
	return 'none';
}

function stepDownArmor(current: ArmorType): ArmorType {
	if (current === 'heavy') return 'medium';
	return 'none';
}

export const NIMBLE_RULE_EFFECTS: readonly RuleEffectDef[] = [
	{
		kind: 'armor',
		label: 'Change armor',
		fields: ['armor'],
		describe: (e) => {
			if (e.text === 'step-down') return 'strip 1 armor tier';
			const a = asArmor(e.text);
			return a === 'none' ? 'lose armor' : `gain ${ARMOR_LABEL[a]}`;
		},
	},
	{
		kind: 'hp',
		label: 'Gain or lose HP',
		fields: ['amount'],
		describe: (e) => {
			const n = e.amount ?? 0;
			return n < 0 ? `lose ${Math.abs(n)} HP` : `regain ${n} HP`;
		},
	},
	{
		kind: 'temp-hp',
		label: 'Gain temp HP',
		fields: ['amount'],
		describe: (e) => `gain ${Math.max(0, e.amount ?? 0)} temp HP`,
	},
	{
		kind: 'regen',
		label: 'Regenerate HP',
		fields: ['amount'],
		describe: (e) => `regenerate ${Math.max(0, e.amount ?? 0)} HP`,
	},
	{
		kind: 'damage-mod',
		label: 'Modify incoming damage',
		fields: ['damage-mod'],
		describe: (e) => DAMAGE_MOD_LABEL[e.text ?? 'zero'] ?? `modify damage (${e.text ?? 'zero'})`,
	},
	{
		kind: 'crit-mod',
		label: 'Modify crits',
		fields: ['crit-mod', 'amount'],
		describe: (e) => {
			if (e.text === 'only-on-die') return `only crit on Primary Die ${e.amount ?? 3}`;
			return CRIT_MOD_LABEL[e.text ?? 'ignore'] ?? 'ignore crits';
		},
	},
	{
		kind: 'reflect',
		label: 'Reflect damage to attacker',
		fields: ['amount'],
		describe: (e) => e.amount && e.amount > 0 ? `reflect ${e.amount} damage to attacker` : 'reflect hit damage to attacker',
	},
	{
		kind: 'adapt-resist',
		label: 'Adapt resistance to damage type',
		fields: [],
		describe: () => 'resist last damage type taken',
	},
	{
		kind: 'condition',
		label: 'Apply condition',
		fields: ['condition', 'target', 'amount'],
		describe: (e) => {
			const name = e.text?.trim() || 'Condition';
			const who = e.target === 'hero' ? ' to a hero' : '';
			const r = e.amount && e.amount > 0 ? ` (${e.amount}r)` : '';
			return `apply ${name}${r}${who}`;
		},
	},
	{
		kind: 'remove-condition',
		label: 'Remove condition',
		fields: ['condition', 'target'],
		describe: (e) => `remove ${e.text?.trim() || 'Condition'}${e.target === 'hero' ? ' from a hero' : ''}`,
	},
	{
		kind: 'summon',
		label: 'Summon creature',
		fields: ['monster', 'amount', 'per-hero'],
		describe: (e) => {
			const n = Math.max(1, e.amount ?? 1);
			const name = e.text?.trim() || 'creature';
			return `summon ${n} × ${name}${e.perHero ? ' per hero' : ''}`;
		},
	},
	{
		kind: 'act-first',
		label: 'Act before heroes',
		fields: [],
		describe: () => 'acts before the heroes each round',
	},
	{
		kind: 'reminder',
		label: 'Show reminder',
		fields: ['text'],
		describe: (e) => e.text?.trim() || 'Reminder',
	},
];

/** True when a rule has effects that should prompt after a hit (not just passive HP-pad modifiers). */
export function hasPostHitEffects(rule: CreatureRule): boolean {
	return rule.effects.some(e => e.kind !== 'damage-mod' && e.kind !== 'crit-mod' && e.kind !== 'adapt-resist');
}

/** One active damage/crit modifier chip shown on the HP pad, toggleable by the GM. */
export interface HitModifierChip {
	ruleId: string;
	name: string;
	label: string;
	overridden: boolean;
}

export interface HitModifierResult {
	chips: HitModifierChip[];
	crit: boolean;
	mult?: number;
	mod?: DamageMod;
	notes: string[];
}

/** Next 1-based hit indices for a creature in `round`. */
export function nextHitCounts(c: Pick<EncounterCreature, 'hitsTotal' | 'hitsRound' | 'hitsInRound'>, round: number): { total: number; inRound: number } {
	return {
		total: (c.hitsTotal ?? 0) + 1,
		inRound: c.hitsRound === round ? (c.hitsInRound ?? 0) + 1 : 1,
	};
}

/**
 * Evaluate active damage/crit rule modifiers for an incoming hit (pure: never mutates creature).
 * Shared by the HP pad preview and `applyHp` so what the GM sees is what Apply does.
 */
export function evaluateHitModifiers(
	creature: Pick<EncounterCreature, 'rules' | 'hitsTotal' | 'hitsRound' | 'hitsInRound'>,
	hit: HitDetails,
	round: number,
	baseMod?: DamageMod,
): HitModifierResult {
	const rules = creature.rules ?? [];
	const overridden = new Set(hit.overriddenRuleIds ?? []);
	const { total, inRound } = nextHitCounts(creature, round);
	const chips: HitModifierChip[] = [];
	const notes: string[] = [];
	let crit = !!hit.crit;
	let mult: number | undefined;
	let mod: DamageMod | undefined = baseMod;
	const applyMult = (factor: number): void => {
		mult = mult === undefined ? factor : mult * factor;
	};

	const addChip = (rule: CreatureRule, label: string): boolean => {
		const isOverridden = overridden.has(rule.id);
		if (!chips.some(ch => ch.ruleId === rule.id)) {
			chips.push({ ruleId: rule.id, name: rule.name, label, overridden: isOverridden });
		}
		return !isOverridden;
	};

	// Pass 1: crit modifiers (so layered/other rules see the effective crit state).
	for (const rule of rules) {
		if (!matchHit(rule, hit, total, inRound)) continue;
		for (const eff of rule.effects) {
			if (eff.kind !== 'crit-mod') continue;
			if (eff.text === 'ignore') {
				if (hit.crit && addChip(rule, 'ignores crit')) {
					crit = false;
					notes.push(`${rule.name}: crit ignored`);
				}
			} else if (eff.text === 'only-on-die') {
				const want = eff.amount ?? 3;
				if (hit.crit && hit.primaryDie !== want) {
					if (addChip(rule, `crit only on ${want}`)) {
						crit = false;
						notes.push(`${rule.name}: no crit (die ≠ ${want})`);
					}
				} else if (!hit.crit && hit.primaryDie === want) {
					if (addChip(rule, `crit on ${want}`)) {
						crit = true;
						notes.push(`${rule.name}: crit (die = ${want})`);
					}
				}
			} else if (eff.text === 'force') {
				if (!hit.crit && addChip(rule, 'counts as crit')) {
					crit = true;
					notes.push(`${rule.name}: crit`);
				}
			}
		}
	}

	// Pass 2: damage modifiers and adaptive resistance.
	const hitForPass2: HitDetails = { ...hit, crit };
	for (const rule of rules) {
		if (!matchHit(rule, hitForPass2, total, inRound)) continue;
		for (const eff of rule.effects) {
			if (eff.kind === 'damage-mod') {
				const kind = eff.text ?? 'zero';
				if (kind === 'zero') {
					if (addChip(rule, '0 dmg')) { applyMult(0); notes.push(`${rule.name}: 0`); }
				} else if (kind === 'half') {
					if (addChip(rule, '½ dmg')) { applyMult(0.5); notes.push(`${rule.name}: ½`); }
				} else if (kind === 'double') {
					if (addChip(rule, '×2 dmg')) { applyMult(2); notes.push(`${rule.name}: ×2`); }
				} else if (kind === 'resisted') {
					if (addChip(rule, '−10 resisted')) { mod = 'resisted'; notes.push(`${rule.name}: −10`); }
				} else if (kind === 'vulnerable') {
					if (addChip(rule, '+10 vulnerable')) { mod = 'vulnerable'; notes.push(`${rule.name}: +10`); }
				} else if (kind === 'phased') {
					if (hit.primaryDie !== undefined) {
						const even = hit.primaryDie % 2 === 0;
						if (even) {
							if (addChip(rule, 'even die: 0 dmg')) { applyMult(0); notes.push(`${rule.name}: even die → 0`); }
						} else if (addChip(rule, 'odd die: ×2 dmg')) {
							applyMult(2);
							notes.push(`${rule.name}: odd die → ×2`);
						}
					}
				} else if (kind === 'layered') {
					const layers = rule.state?.layers ?? 2;
					if (crit && layers > 0) {
						if (addChip(rule, 'crit strips all layers')) notes.push(`${rule.name}: crit strips layers`);
					} else if (layers >= 2) {
						if (addChip(rule, 'outer layer: 0 dmg')) { applyMult(0); notes.push(`${rule.name}: outer layer → 0`); }
					} else if (layers === 1) {
						if (addChip(rule, 'inner layer: ½ dmg')) { applyMult(0.5); notes.push(`${rule.name}: ½`); }
					} else if (addChip(rule, 'no layers: ×2 dmg')) {
						applyMult(2);
						notes.push(`${rule.name}: ×2`);
					}
				}
			} else if (eff.kind === 'adapt-resist') {
				const last = rule.state?.lastDamageType?.trim().toLowerCase();
				const cur = hit.damageType?.trim().toLowerCase();
				if (last && cur && cur === last) {
					if (addChip(rule, `resists ${rule.state!.lastDamageType}`)) {
						mod = 'resisted';
						notes.push(`${rule.name}: resists ${rule.state!.lastDamageType}`);
					}
				}
			}
		}
	}

	return { chips, crit, mult, mod, notes };
}

/** Scale damage by a rule multiplier (0, ½, ×2, or composed factors). */
export function scaleHitDamage(amount: number, mult: number | undefined): number {
	if (mult === undefined) return amount;
	if (mult === 0) return 0;
	return Math.floor(amount * mult);
}

/** Update per-creature hit counters and adaptive/layered rule state after a hit lands. */
export function commitHitRuleState(creature: EncounterCreature, hit: HitDetails, round: number, effectiveCrit: boolean): void {
	const { total, inRound } = nextHitCounts(creature, round);
	creature.hitsTotal = total;
	creature.hitsRound = round;
	creature.hitsInRound = inRound;
	const overridden = new Set(hit.overriddenRuleIds ?? []);
	for (const rule of creature.rules ?? []) {
		if (overridden.has(rule.id)) continue;
		if (!matchHit(rule, { ...hit, crit: effectiveCrit }, total, inRound)) continue;
		for (const eff of rule.effects) {
			if (eff.kind === 'damage-mod' && eff.text === 'layered') {
				const layers = rule.state?.layers ?? 2;
				const next = effectiveCrit ? 0 : Math.max(0, layers - 1);
				rule.state = { ...rule.state, layers: next };
			} else if (eff.kind === 'adapt-resist' && hit.damageType?.trim()) {
				rule.state = { ...rule.state, lastDamageType: hit.damageType.trim() };
			}
		}
	}
}

export interface ApplyRuleOptions {
	/** Edited numbers from the prompt, keyed by effect index. */
	amounts?: Record<number, number>;
	/** Chosen hero for effects with `target: 'hero'`. */
	hero?: EncounterCreature;
	/** Label of the chosen hero for log lines. */
	heroLabel?: string;
	/** Raw damage of the triggering hit (used by `reflect` when amount is 0/omitted). */
	hitAmount?: number;
}

/**
 * Apply a rule's effects to `creature` (and `opts.hero` when targeted).
 * Returns short log phrases describing what changed.
 */
export function applyNimbleRuleEffects(creature: EncounterCreature, rule: CreatureRule, opts: ApplyRuleOptions = {}): string[] {
	const changes: string[] = [];
	const tempDuration = rule.lasts?.kind !== 'permanent' && rule.lasts?.kind !== 'uses';

	for (const [i, eff] of rule.effects.entries()) {
		const hasOverride = !!(opts.amounts && i in opts.amounts);
		const amount = hasOverride ? opts.amounts![i] : eff.amount;
		changes.push(...applyOne(creature, rule, eff, amount, hasOverride, tempDuration, opts));
	}
	return changes;
}

function applyOne(
	creature: EncounterCreature,
	rule: CreatureRule,
	eff: RuleEffect,
	amount: number | undefined,
	hasOverride: boolean,
	tempDuration: boolean | undefined,
	opts: ApplyRuleOptions,
): string[] {
	switch (eff.kind) {
		case 'armor': {
			const next = eff.text === 'step-down' ? stepDownArmor(creature.monster.armor) : asArmor(eff.text);
			if (tempDuration && !rule.state?.undo) {
				rule.state = { ...rule.state, undo: { armor: creature.monster.armor, defense: creature.monster.defense } };
			}
			creature.monster.armor = next;
			if (creature.monster.defense !== undefined) {
				creature.monster.defense = next === 'heavy' ? 20 : next === 'medium' ? 10 : 0;
			}
			return [next === 'none' ? 'loses armor' : eff.text === 'step-down' ? `armor stripped to ${ARMOR_LABEL[next]}` : `gains ${ARMOR_LABEL[next]}`];
		}
		case 'reflect': {
			const target = opts.hero;
			const resolved = hasOverride ? (amount ?? 0) : (amount && amount > 0 ? amount : (opts.hitAmount ?? 0));
			const raw = Math.max(0, Math.round(resolved));
			if (!target || !raw) return [];
			let left = raw;
			if (target.tempHp) {
				const absorbed = Math.min(target.tempHp, left);
				target.tempHp -= absorbed;
				left -= absorbed;
			}
			const r = heroDamage(target.currentHp, target.wounds ?? 0, target.maxWounds ?? 6, left, false);
			target.currentHp = r.hp;
			target.wounds = r.wounds;
			const who = opts.heroLabel || target.label;
			return [`reflects ${raw} damage to ${who} (${target.currentHp}/${target.maxHp})`];
		}
		case 'damage-mod':
		case 'crit-mod':
		case 'adapt-resist':
		case 'summon':
		case 'act-first':
			return [];
		case 'hp': {
			const delta = Math.round(amount ?? 0);
			if (!delta) return [];
			const before = creature.currentHp;
			creature.currentHp = Math.max(0, Math.min(creature.maxHp, before + delta));
			const diff = creature.currentHp - before;
			return [diff >= 0 ? `regains ${diff} HP (${creature.currentHp}/${creature.maxHp})` : `loses ${Math.abs(diff)} HP (${creature.currentHp}/${creature.maxHp})`];
		}
		case 'regen': {
			const n = Math.max(0, Math.round(amount ?? 0));
			if (!n) return [];
			const before = creature.currentHp;
			creature.currentHp = Math.min(creature.maxHp, before + n);
			return [`regenerates ${creature.currentHp - before} HP (${creature.currentHp}/${creature.maxHp})`];
		}
		case 'temp-hp': {
			const n = Math.max(0, Math.round(amount ?? 0));
			if (!n) return [];
			creature.tempHp = gainTempHp(creature.tempHp, n);
			return [`gains ${n} temp HP`];
		}
		case 'condition': {
			const name = eff.text?.trim();
			if (!name) return [];
			const target = eff.target === 'hero' ? opts.hero : creature;
			if (!target) return [];
			const rounds = amount && amount > 0 ? Math.round(amount) : (rule.lasts?.kind === 'rounds' ? rule.lasts.n : rule.lasts?.kind === 'round' || rule.lasts?.kind === 'next-turn' ? 1 : undefined);
			const timing: ConditionTiming | undefined = rule.lasts?.kind === 'save'
				? { triggers: [{ kind: 'save', at: 'end', ability: rule.lasts.ability || 'STR', dc: rule.lasts.dc, endsOnSave: true }] }
				: undefined;
			putCondition(target.conditions, name, { rounds, timing }, { bearerId: target.id });
			const who = eff.target === 'hero' && opts.heroLabel ? ` on ${opts.heroLabel}` : '';
			return [`applies ${name}${who}`];
		}
		case 'remove-condition': {
			const name = eff.text?.trim();
			if (!name) return [];
			const target = eff.target === 'hero' ? opts.hero : creature;
			if (!target) return [];
			const next = dropCondition(target.conditions, name);
			if (!next) return [];
			target.conditions = next;
			const who = eff.target === 'hero' && opts.heroLabel ? ` from ${opts.heroLabel}` : '';
			return [`removes ${name}${who}`];
		}
		default: {
			const note = eff.text?.trim();
			return note ? [note] : [];
		}
	}
}

/** Undo any temporary armor change when a rule expires or is removed. */
export function undoNimbleRule(creature: EncounterCreature, rule: CreatureRule): string | null {
	const undo = rule.state?.undo;
	if (!undo?.armor) return null;
	const armor = asArmor(undo.armor);
	creature.monster.armor = armor;
	if (undo.defense !== undefined) creature.monster.defense = undo.defense;
	else delete creature.monster.defense;
	return `armor returns to ${ARMOR_LABEL[armor]}`;
}
