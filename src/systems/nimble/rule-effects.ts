// Nimble's creature-rule effects: the catalogue the form and prompts read, and
// the pure applier that updates a creature (and optionally a hero) when the GM
// clicks Apply. Pure: no Obsidian imports.

import type { RuleEffectDef } from '../../core/tracker/rules';
import { gainTempHp } from '../../core/tracker/hp';
import { dropCondition, putCondition } from '../../core/tracker/conditions';
import type { ConditionTiming, CreatureRule, RuleEffect } from '../../core/types';
import type { ArmorType, EncounterCreature } from './types';

const ARMOR_LABEL: Record<ArmorType, string> = { none: 'no armor', medium: 'Medium armor', heavy: 'Heavy armor' };

function asArmor(text: string | undefined): ArmorType {
	const v = (text ?? '').toLowerCase();
	if (v === 'heavy' || v === 'h') return 'heavy';
	if (v === 'medium' || v === 'm') return 'medium';
	return 'none';
}

export const NIMBLE_RULE_EFFECTS: readonly RuleEffectDef[] = [
	{
		kind: 'armor',
		label: 'Change armor',
		fields: ['armor'],
		describe: (e) => {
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
		kind: 'reminder',
		label: 'Show reminder',
		fields: ['text'],
		describe: (e) => e.text?.trim() || 'Reminder',
	},
];

export interface ApplyRuleOptions {
	/** Edited numbers from the prompt, keyed by effect index. */
	amounts?: Record<number, number>;
	/** Chosen hero for effects with `target: 'hero'`. */
	hero?: EncounterCreature;
	/** Label of the chosen hero for log lines. */
	heroLabel?: string;
}

/**
 * Apply a rule's effects to `creature` (and `opts.hero` when targeted).
 * Returns short log phrases describing what changed.
 */
export function applyNimbleRuleEffects(creature: EncounterCreature, rule: CreatureRule, opts: ApplyRuleOptions = {}): string[] {
	const changes: string[] = [];
	const tempDuration = rule.lasts && (rule.lasts.kind === 'rounds' || rule.lasts.kind === 'round' || rule.lasts.kind === 'next-turn' || rule.lasts.kind === 'save');

	for (const [i, eff] of rule.effects.entries()) {
		const amount = opts.amounts && i in opts.amounts ? opts.amounts[i] : eff.amount;
		changes.push(...applyOne(creature, rule, eff, amount, tempDuration, opts));
	}
	return changes;
}

function applyOne(
	creature: EncounterCreature,
	rule: CreatureRule,
	eff: RuleEffect,
	amount: number | undefined,
	tempDuration: boolean | undefined,
	opts: ApplyRuleOptions,
): string[] {
	switch (eff.kind) {
		case 'armor': {
			const next = asArmor(eff.text);
			if (tempDuration && !rule.state?.undo) {
				rule.state = { ...rule.state, undo: { armor: creature.monster.armor, defense: creature.monster.defense } };
			}
			creature.monster.armor = next;
			if (creature.monster.defense !== undefined) {
				creature.monster.defense = next === 'heavy' ? 20 : next === 'medium' ? 10 : 0;
			}
			return [next === 'none' ? 'loses armor' : `gains ${ARMOR_LABEL[next]}`];
		}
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
