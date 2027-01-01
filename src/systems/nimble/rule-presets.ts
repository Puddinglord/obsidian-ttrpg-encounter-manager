// Shipped creature-rule presets for Nimble. Presets whose triggers/effects are
// live run directly in the tracker; presets waiting on later changes (hit
// details, Summon, act-first) or linking ship as labelled reminders.
// Pure: no Obsidian imports.

import type { CreatureRule } from '../../core/types';

export interface RulePreset {
	rule: CreatureRule;
	/** True when the preset currently acts as a reminder only. */
	reminderOnly?: boolean;
}

const r = (
	id: string,
	name: string,
	when: CreatureRule['when'],
	effects: CreatureRule['effects'],
	opts: { description?: string; match?: CreatureRule['match']; lasts?: CreatureRule['lasts']; reminderOnly?: boolean } = {},
): RulePreset => ({
	rule: {
		id: `preset:${id}`,
		name,
		...(opts.description ? { description: opts.description } : {}),
		when,
		...(opts.match ? { match: opts.match } : {}),
		effects,
		...(opts.lasts ? { lasts: opts.lasts } : {}),
	},
	...(opts.reminderOnly ? { reminderOnly: true } : {}),
});

export const NIMBLE_RULE_PRESETS: readonly RulePreset[] = [
	// Live presets
	r('regen', 'Regeneration', 'turn-start', [{ kind: 'regen', amount: 5 }], {
		description: 'Regenerates HP at the start of its turn.',
		lasts: { kind: 'permanent' },
	}),
	r('bloodied-armor', 'Bloodied Medium Armor', 'bloodied', [{ kind: 'armor', text: 'medium' }], {
		description: 'Gains Medium armor when Bloodied.',
		lasts: { kind: 'removed' },
	}),
	r('shielded-10', 'Shielded 10', 'turn-start', [
		{ kind: 'temp-hp', amount: 10 },
		{ kind: 'reminder', text: 'Only if unmoved since last turn; forced movement removes this temp HP.' },
	], {
		description: 'Gain 10 temp HP while you have not moved since your last turn. Any forced movement removes this temp HP.',
	}),
	r('armor-strip', 'Armor Stripping', 'hit', [{ kind: 'armor', text: 'step-down' }], {
		description: 'First attack removes Heavy armor; second removes Medium armor.',
		lasts: { kind: 'uses', n: 2 },
	}),
	r('even-attacks', 'Even Attacks Only', 'hit', [{ kind: 'damage-mod', text: 'zero' }], {
		description: 'Only even-numbered attacks cause damage.',
		match: { parity: 'odd', parityOf: 'hit' },
	}),
	r('damage-threshold', 'Damage Threshold', 'hit', [
		{ kind: 'crit-mod', text: 'force' },
		{ kind: 'reminder', text: 'Breaks a tentacle (or counts as a crit).' },
	], {
		description: 'An attack dealing 5+ damage breaks a tentacle or counts as a crit.',
		match: { minDamage: 5 },
	}),
	r('reflect', 'Reflect Damage', 'hit', [{ kind: 'reflect', amount: 5 }], {
		description: 'Reflects damage back to the hero who attacked.',
	}),
	r('specific-damage', 'Specific Weapon / Type', 'hit', [{ kind: 'damage-mod', text: 'zero' }], {
		description: 'Only takes damage from a specific weapon or damage type (edit the filter).',
		match: { damageType: 'fire', notMatch: true },
	}),
	r('barrier', 'Barrier', 'hit', [
		{ kind: 'damage-mod', text: 'zero' },
		{ kind: 'reminder', text: 'Next attack against this creature this round has advantage.' },
	], {
		description: 'Ignore the first attack each round. The next attack this round has advantage.',
		match: { hitNumber: 1, perRound: true },
	}),
	r('resonant-carapace', 'Resonant Carapace', 'hit', [{ kind: 'adapt-resist' }], {
		description: 'After taking damage, gain resistance to that type until damaged by a different type.',
	}),
	r('layered-defense', 'Layered Defense', 'hit', [{ kind: 'damage-mod', text: 'layered' }], {
		description: '1st hit removes outer layer; 2nd deals half; further hits deal double. A crit removes all layers.',
	}),
	r('phased', 'Phased', 'hit', [{ kind: 'damage-mod', text: 'phased' }], {
		description: 'Even Primary Die deals no damage; odd deals double damage.',
	}),
	r('rule-of-three', 'Rule of Three', 'hit', [{ kind: 'crit-mod', text: 'only-on-die', amount: 3 }], {
		description: 'Attacks only crit when the Primary Die rolls exactly 3.',
	}),
	r('impenetrable', 'Impenetrable', 'hit', [{ kind: 'crit-mod', text: 'ignore' }], {
		description: 'Ignore crits.',
	}),
	r('summon', 'Summon Creature', 'manual', [{ kind: 'summon', text: 'Goblin', amount: 1 }], {
		description: 'Summon a creature and add it to the encounter right after this monster.',
	}),
	r('acts-first', 'Acts Before Heroes', 'fight-start', [{ kind: 'act-first' }], {
		description: 'Acts before the heroes at the start of each round.',
		lasts: { kind: 'permanent' },
	}),

	// Reminder presets (linking)
	r('soul-anchor', 'Soul Anchor', 'zero-hp', [{ kind: 'reminder', text: 'On death, reappear adjacent to your anchor with half HP. Destroying the anchor first prevents this and transfers its damage to you.' }], { reminderOnly: true }),
	r('shared-fate', 'Shared Fate', 'fight-start', [{ kind: 'reminder', text: 'Link to one ally. Each takes half the damage dealt to either. Moving > Reach 4 apart ends the link and deals 10 damage to both.' }], { reminderOnly: true }),
];
