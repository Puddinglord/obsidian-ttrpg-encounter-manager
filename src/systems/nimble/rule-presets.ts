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
	opts: { description?: string; lasts?: CreatureRule['lasts']; reminderOnly?: boolean } = {},
): RulePreset => ({
	rule: {
		id: `preset:${id}`,
		name,
		...(opts.description ? { description: opts.description } : {}),
		when,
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

	// Reminder presets (waiting on later changes or linking)
	r('armor-strip', 'Armor Stripping', 'manual', [{ kind: 'reminder', text: 'First attack removes Heavy armor; second removes Medium armor.' }], { reminderOnly: true }),
	r('summon', 'Summon Creature', 'manual', [{ kind: 'reminder', text: 'Summon a creature and add it to the encounter.' }], { reminderOnly: true }),
	r('even-attacks', 'Even Attacks Only', 'manual', [{ kind: 'reminder', text: 'Only even-numbered attacks cause damage.' }], { reminderOnly: true }),
	r('damage-threshold', 'Damage Threshold', 'manual', [{ kind: 'reminder', text: 'An attack dealing 5+ damage breaks a tentacle or counts as a crit.' }], { reminderOnly: true }),
	r('reflect', 'Reflect Damage', 'manual', [{ kind: 'reminder', text: 'Reflects damage back to the hero who attacked.' }], { reminderOnly: true }),
	r('acts-first', 'Acts Before Heroes', 'fight-start', [{ kind: 'reminder', text: 'Acts before the heroes at the start of the round.' }], { reminderOnly: true }),
	r('specific-damage', 'Specific Weapon / Type', 'manual', [{ kind: 'reminder', text: 'Only takes damage from a specific weapon or damage type.' }], { reminderOnly: true }),
	r('barrier', 'Barrier', 'round-start', [{ kind: 'reminder', text: 'Ignore the first attack each round. The next attack this round has advantage.' }], { reminderOnly: true }),
	r('resonant-carapace', 'Resonant Carapace', 'manual', [{ kind: 'reminder', text: 'After taking damage, gain resistance to that type until damaged by a different type.' }], { reminderOnly: true }),
	r('layered-defense', 'Layered Defense', 'manual', [{ kind: 'reminder', text: '1st hit removes outer layer; 2nd deals half; further hits deal double. A crit removes all layers.' }], { reminderOnly: true }),
	r('phased', 'Phased', 'manual', [{ kind: 'reminder', text: 'Even Primary Die deals no damage; odd deals double damage.' }], { reminderOnly: true }),
	r('soul-anchor', 'Soul Anchor', 'zero-hp', [{ kind: 'reminder', text: 'On death, reappear adjacent to your anchor with half HP. Destroying the anchor first prevents this and transfers its damage to you.' }], { reminderOnly: true }),
	r('shared-fate', 'Shared Fate', 'fight-start', [{ kind: 'reminder', text: 'Link to one ally. Each takes half the damage dealt to either. Moving > Reach 4 apart ends the link and deals 10 damage to both.' }], { reminderOnly: true }),
	r('rule-of-three', 'Rule of Three', 'manual', [{ kind: 'reminder', text: 'Attacks only crit when the Primary Die rolls exactly 3.' }], { reminderOnly: true }),
	r('impenetrable', 'Impenetrable', 'manual', [{ kind: 'reminder', text: 'Ignore crits.' }], { reminderOnly: true }),
];
