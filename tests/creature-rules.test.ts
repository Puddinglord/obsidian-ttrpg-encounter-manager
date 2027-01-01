import { describe, expect, it } from 'vitest';
import { migrateSettings } from '../src/core/settings';
import { CreatureRule, normalizeRules } from '../src/core/types';
import { applied, dueRules, expiredRules, saveEnds } from '../src/core/tracker/rules';
import { parseStatblock, toStatblockSource } from '../src/systems/nimble/parser';
import { NIMBLE_SETTINGS } from '../src/systems/nimble/settings';

const sampleRule: CreatureRule = {
	id: 'r1',
	name: 'Iron Hide',
	description: 'Hardens when hurt.',
	when: 'bloodied',
	effects: [{ kind: 'armor', text: 'medium' }],
	lasts: { kind: 'rounds', n: 3 },
};

describe('normalizeRules', () => {
	it('returns empty for missing or non-array data', () => {
		expect(normalizeRules(undefined)).toEqual([]);
		expect(normalizeRules(null)).toEqual([]);
		expect(normalizeRules('rules')).toEqual([]);
	});

	it('drops junk, defaults unknown when to manual, and preserves unknown effect kinds', () => {
		const out = normalizeRules([
			null,
			42,
			{
				name: '  Future Rule  ',
				when: 'on-parry',
				effects: [null, { kind: 'reflect', amount: 5, text: 'fire' }, { amount: 2 }],
				lasts: { kind: 'bogus', n: 2 },
			},
		]);
		expect(out).toHaveLength(1);
		expect(out[0].id).toBeTruthy();
		expect(out[0].name).toBe('Future Rule');
		expect(out[0].when).toBe('manual');
		expect(out[0].effects).toEqual([{ kind: 'reflect', amount: 5, text: 'fire' }]);
		expect(out[0].lasts).toBeUndefined();
	});
});

describe('statblock round-trip for rules', () => {
	it('loads older stat blocks without rules unchanged', () => {
		const m = parseStatblock('name: Goblin\nlevel: 1\nhp: 15\nattacks:\n- **Knife.** 1d4.');
		expect(m?.name).toBe('Goblin');
		expect(m?.rules).toBeUndefined();
	});

	it('round-trips rules and strips runtime state when writing', () => {
		const src = toStatblockSource({
			name: 'Stone Golem',
			level: 4,
			armor: 'none',
			hp: 40,
			movement: '6',
			rules: [{ ...sampleRule, state: { fired: 'bloodied:2', left: 2, applied: true } }],
		});
		expect(src).toContain('rules:');
		expect(src).not.toContain('"state"');
		const back = parseStatblock(src);
		expect(back?.rules).toEqual([sampleRule]);
	});
});

describe('settings migration for creatureRules and customRulePresets', () => {
	it('defaults creatureRules to false and sanitises junk', () => {
		expect(migrateSettings({}, [NIMBLE_SETTINGS]).creatureRules).toBe(false);
		expect(migrateSettings({ creatureRules: 'yes' }, [NIMBLE_SETTINGS]).creatureRules).toBe(false);
		expect(migrateSettings({ creatureRules: 1 }, [NIMBLE_SETTINGS]).creatureRules).toBe(false);
		expect(migrateSettings({ creatureRules: true }, [NIMBLE_SETTINGS]).creatureRules).toBe(true);
	});

	it('sanitises customRulePresets and creature rules in saved encounters', () => {
		const s = migrateSettings({
			customRulePresets: ['bad', sampleRule],
			encounters: [{
				id: 'e1', name: 'Old Fight',
				creatures: [
					{ id: 'c1', monster: { name: 'Goblin', armor: 'none', hp: 10, movement: '6' }, label: 'Goblin', currentHp: 10, maxHp: 10, conditions: [] },
					{ id: 'c2', monster: { name: 'Golem', armor: 'none', hp: 40, movement: '6' }, label: 'Golem', currentHp: 40, maxHp: 40, conditions: [], rules: [null, sampleRule] },
				],
			}],
		}, [NIMBLE_SETTINGS]);
		expect(s.customRulePresets).toEqual([sampleRule]);
		expect(s.encounters[0].creatures[0].rules).toBeUndefined();
		expect(s.encounters[0].creatures[1].rules).toEqual([sampleRule]);
	});
});

describe('core rule engine', () => {
	it('fires timed rules once per round even if Back then Next replays the boundary', () => {
		const rules: CreatureRule[] = [{ id: 'r1', name: 'Regen', when: 'turn-start', effects: [{ kind: 'regen', amount: 5 }] }];
		expect(dueRules(rules, 'turn-start', 1)).toHaveLength(1);
		expect(dueRules(rules, 'turn-start', 1)).toHaveLength(0);
		expect(dueRules(rules, 'turn-start', 2)).toHaveLength(1);
	});

	it('fires bloodied and zero-hp rules whenever the HP crossing calls dueRules', () => {
		const rules: CreatureRule[] = [{ id: 'r1', name: 'Enrage', when: 'bloodied', effects: [{ kind: 'armor', text: 'medium' }] }];
		expect(dueRules(rules, 'bloodied', 1)).toHaveLength(1);
		expect(dueRules(rules, 'bloodied', 1)).toHaveLength(1);
	});

	it('tracks uses, rounds, round, next-turn and save-ends', () => {
		const uses: CreatureRule = { id: 'u', name: 'Two Uses', when: 'manual', effects: [], lasts: { kind: 'uses', n: 2 } };
		expect(applied(uses)).toBe(false);
		expect(uses.state?.left).toBe(1);
		expect(applied(uses)).toBe(true);
		expect(uses.state?.left).toBe(0);

		const rounds: CreatureRule = { id: 'rd', name: 'Two Rounds', when: 'bloodied', effects: [], lasts: { kind: 'rounds', n: 2 } };
		applied(rounds);
		expect(expiredRules([rounds], 'round-start')).toHaveLength(0);
		expect(expiredRules([rounds], 'round-start')).toEqual([rounds]);

		const oneRound: CreatureRule = { id: 'r', name: 'This Round', when: 'manual', effects: [], lasts: { kind: 'round' } };
		applied(oneRound);
		expect(expiredRules([oneRound], 'round-start')).toEqual([oneRound]);

		const nextTurn: CreatureRule = { id: 'nt', name: 'Next Turn', when: 'manual', effects: [], lasts: { kind: 'next-turn' } };
		applied(nextTurn);
		expect(expiredRules([nextTurn], 'round-start')).toHaveLength(0);
		expect(expiredRules([nextTurn], 'turn-end')).toEqual([nextTurn]);

		const save: CreatureRule = { id: 'sv', name: 'Save Ends', when: 'manual', effects: [], lasts: { kind: 'save', ability: 'WIL', dc: 14 } };
		expect(saveEnds([save])).toHaveLength(0);
		applied(save);
		expect(saveEnds([save])).toEqual([save]);
	});
});
