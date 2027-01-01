import { describe, expect, it } from 'vitest';
import { migrateSettings } from '../src/core/settings';
import { CreatureRule, normalizeRules } from '../src/core/types';
import { applied, dueHitRules, dueRules, expiredRules, matchHit, saveEnds } from '../src/core/tracker/rules';
import { parseStatblock, toStatblockSource } from '../src/systems/nimble/parser';
import { NIMBLE_SETTINGS } from '../src/systems/nimble/settings';
import { applyNimbleRuleEffects, evaluateHitModifiers, NIMBLE_RULE_EFFECTS, scaleHitDamage, undoNimbleRule } from '../src/systems/nimble/rule-effects';
import { NIMBLE_RULE_PRESETS } from '../src/systems/nimble/rule-presets';
import { EncounterStore, isDown, nextMonster, RulePromptEvent } from '../src/systems/nimble/encounters';
import { draftFromMonster, newMonsterDraft, toMonster } from '../src/systems/nimble/entity-monster';
import { DEFAULT_SETTINGS, EncounterCreature, NimbleMonster } from '../src/systems/nimble/types';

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

describe('Nimble rule effects and presets', () => {
	const makeCreature = (): EncounterCreature => ({
		id: 'c1',
		side: 'monster',
		monster: { name: 'Ogre', armor: 'none', hp: 30, movement: '6' },
		label: 'Ogre',
		currentHp: 15,
		maxHp: 30,
		conditions: [],
	});

	it('applies armor, HP (clamped), temp HP, regen, conditions and undoes temporary armor', () => {
		const c = makeCreature();
		const hero: EncounterCreature = {
			id: 'h1', side: 'hero', monster: { name: 'Ilse', armor: 'none', hp: 20, movement: '6' },
			label: 'Ilse', currentHp: 20, maxHp: 20, conditions: [],
		};
		const armorRule: CreatureRule = { id: 'a1', name: 'Hard Shell', when: 'bloodied', effects: [{ kind: 'armor', text: 'medium' }], lasts: { kind: 'rounds', n: 2 } };
		applyNimbleRuleEffects(c, armorRule);
		expect(c.monster.armor).toBe('medium');
		expect(undoNimbleRule(c, armorRule)).toContain('no armor');
		expect(c.monster.armor).toBe('none');

		const mixRule: CreatureRule = {
			id: 'm1', name: 'Surge', when: 'turn-start',
			effects: [
				{ kind: 'regen', amount: 50 },
				{ kind: 'temp-hp', amount: 10 },
				{ kind: 'condition', text: 'Slowed', target: 'hero', amount: 2 },
			],
		};
		applyNimbleRuleEffects(c, mixRule, { hero, heroLabel: 'Ilse' });
		expect(c.currentHp).toBe(30); // clamped to maxHp
		expect(c.tempHp).toBe(10);
		expect(hero.conditions.find(x => x.name === 'Slowed')?.rounds).toBe(2);

		applyNimbleRuleEffects(c, { id: 'rm', name: 'Clear', when: 'manual', effects: [{ kind: 'remove-condition', text: 'Slowed', target: 'hero' }] }, { hero, heroLabel: 'Ilse' });
		expect(hero.conditions.find(x => x.name === 'Slowed')).toBeUndefined();
	});

	it('every shipped preset passes normalizeRules and describes cleanly', () => {
		expect(NIMBLE_RULE_PRESETS.length).toBeGreaterThanOrEqual(17);
		for (const p of NIMBLE_RULE_PRESETS) {
			const [norm] = normalizeRules([p.rule]);
			expect(norm.name).toBe(p.rule.name);
			expect(norm.effects.length).toBeGreaterThan(0);
		}
		expect(NIMBLE_RULE_EFFECTS.length).toBeGreaterThanOrEqual(7);
	});
});

describe('EncounterStore rule wiring and opt-in gate', () => {
	function makeStore(creatureRules: boolean) {
		const s = { ...DEFAULT_SETTINGS, encounters: [], activeEncounterId: null, creatureRules };
		const store = new EncounterStore(() => s, async () => {});
		const events: RulePromptEvent[] = [];
		store.on('rules', (_encId: string, evs: RulePromptEvent[]) => events.push(...evs));
		return { s, store, events };
	}

	const monster: NimbleMonster = {
		name: 'Troll',
		armor: 'none',
		hp: 20,
		movement: '6',
		rules: [
			{ id: 'r-start', name: 'Ambush', when: 'fight-start', effects: [{ kind: 'temp-hp', amount: 5 }] },
			{ id: 'r-blood', name: 'Hide', when: 'bloodied', effects: [{ kind: 'armor', text: 'medium' }], lasts: { kind: 'rounds', n: 1 } },
			{ id: 'r-regen', name: 'Regen', when: 'turn-start', effects: [{ kind: 'regen', amount: 4 }] },
			{ id: 'r-zero', name: 'Final Spasm', when: 'zero-hp', effects: [{ kind: 'reminder', text: 'Explodes!' }] },
		],
	};

	it('emits nothing while creatureRules is off and fires once turned on', () => {
		const { s, store, events } = makeStore(false);
		const enc = store.create('Cave');
		const [c] = store.add(monster, undefined, 1, enc.id);
		expect(c.rules).toHaveLength(4); // copied even while off so toggling on mid-fight works
		store.start(enc.id);
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 12 });
		expect(events).toEqual([]);

		// Turn on mid-fight: crossing 0 HP now fires zero-hp rule
		s.creatureRules = true;
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 10 });
		expect(events).toEqual([{ creatureId: c.id, ruleId: 'r-zero', reason: 'trigger' }]);
	});

	it('fires fight-start, bloodied, turn-start, applies effects, and expires temporary armor on next round', () => {
		const { store, events } = makeStore(true);
		const enc = store.create('Lair');
		const [c] = store.add(monster, undefined, 1, enc.id);

		store.start(enc.id);
		expect(events.some(e => e.ruleId === 'r-start')).toBe(true);
		events.length = 0;

		// Bloodied
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 10 });
		expect(events).toEqual([{ creatureId: c.id, ruleId: 'r-blood', reason: 'trigger' }]);
		store.applyRule(enc.id, c.id, 'r-blood');
		expect(store.creature(enc.id, c.id)!.monster.armor).toBe('medium');
		events.length = 0;

		// Monsters' turn starts -> turn-start fires
		store.setPhase(enc.id, 'monsters');
		expect(events.some(e => e.ruleId === 'r-regen')).toBe(true);
		store.applyRule(enc.id, c.id, 'r-regen', { amounts: { 0: 6 } });
		expect(store.creature(enc.id, c.id)!.currentHp).toBe(16);

		// Next round expires the 1-round armor rule and restores armor
		store.nextRound(enc.id);
		expect(store.creature(enc.id, c.id)!.monster.armor).toBe('none');
		expect(store.creature(enc.id, c.id)!.rules?.some(r => r.id === 'r-blood')).toBe(false);
	});

	it('supports mid-fight add/edit/remove without mutating the source monster', () => {
		const { store } = makeStore(true);
		const enc = store.create('Arena');
		const [c] = store.add(monster, undefined, 1, enc.id);
		store.addCreatureRule(enc.id, c.id, { id: 'mid-1', name: 'Mid Rule', when: 'manual', effects: [{ kind: 'reminder', text: 'Hi' }] });
		expect(store.creature(enc.id, c.id)!.rules).toHaveLength(5);
		expect(monster.rules).toHaveLength(4);
		store.removeCreatureRule(enc.id, c.id, 'mid-1');
		expect(store.creature(enc.id, c.id)!.rules).toHaveLength(4);
	});

	it('restores armor when an Until-removed rule is removed and restores expired rules on Back', () => {
		const { store } = makeStore(true);
		const enc = store.create('Keep');
		const [c] = store.add({
			name: 'Knight', armor: 'none', hp: 20, movement: '6',
			rules: [
				{ id: 'r-rem', name: 'Bloodied Mail', when: 'bloodied', effects: [{ kind: 'armor', text: 'medium' }] },
				{ id: 'r-tmp', name: 'Temp Plate', when: 'manual', effects: [{ kind: 'armor', text: 'heavy' }], lasts: { kind: 'rounds', n: 1 } },
			],
		}, undefined, 1, enc.id);
		store.start(enc.id);

		store.applyRule(enc.id, c.id, 'r-rem');
		expect(store.creature(enc.id, c.id)!.monster.armor).toBe('medium');
		store.removeCreatureRule(enc.id, c.id, 'r-rem');
		expect(store.creature(enc.id, c.id)!.monster.armor).toBe('none');

		store.applyRule(enc.id, c.id, 'r-tmp');
		expect(store.creature(enc.id, c.id)!.monster.armor).toBe('heavy');
		store.nextRound(enc.id);
		expect(store.creature(enc.id, c.id)!.monster.armor).toBe('none');
		expect(store.creature(enc.id, c.id)!.rules?.some(r => r.id === 'r-tmp')).toBe(false);

		expect(store.back(enc.id)).toBe(true);
		expect(store.creature(enc.id, c.id)!.monster.armor).toBe('heavy');
		expect(store.creature(enc.id, c.id)!.rules?.some(r => r.id === 'r-tmp')).toBe(true);
	});

	it('skips duplicate save-ends rule prompt when condition owns the save, and resets stale left on duration edit', () => {
		const { store, events } = makeStore(true);
		const enc = store.create('Crypt');
		const [c] = store.add({
			name: 'Ghoul', armor: 'none', hp: 20, movement: '6',
			rules: [
				{ id: 'r-cond', name: 'Stun', when: 'manual', effects: [{ kind: 'condition', text: 'Dazed' }], lasts: { kind: 'save', ability: 'STR', dc: 12 } },
				{ id: 'r-dur', name: 'Shell', when: 'manual', effects: [{ kind: 'armor', text: 'medium' }], lasts: { kind: 'rounds', n: 3 } },
			],
		}, undefined, 1, enc.id);
		store.start(enc.id);
		store.applyRule(enc.id, c.id, 'r-cond');
		store.setPhase(enc.id, 'monsters');
		store.setActing(enc.id, c.id);
		events.length = 0;
		store.next(enc.id);
		expect(events.filter(e => e.ruleId === 'r-cond' && e.reason === 'save-ends')).toHaveLength(0);

		store.applyRule(enc.id, c.id, 'r-dur');
		expect(store.creature(enc.id, c.id)!.rules?.find(r => r.id === 'r-dur')?.state?.left).toBe(3);
		store.updateCreatureRule(enc.id, c.id, {
			id: 'r-dur', name: 'Shell', when: 'manual', effects: [{ kind: 'armor', text: 'medium' }], lasts: { kind: 'rounds', n: 5 },
		});
		expect(store.creature(enc.id, c.id)!.rules?.find(r => r.id === 'r-dur')?.state?.left).toBeUndefined();
	});

	it('does not spend a hero-only rule when no hero is targeted', () => {
		const { store } = makeStore(true);
		const enc = store.create('Solo');
		const [c] = store.add({
			name: 'Hexer', armor: 'none', hp: 20, movement: '6',
			rules: [
				{ id: 'r-hex', name: 'Hex', when: 'manual', effects: [{ kind: 'condition', text: 'Dazed', target: 'hero' }], lasts: { kind: 'uses', n: 1 } },
			],
		}, undefined, 1, enc.id);
		store.start(enc.id);
		expect(store.applyRule(enc.id, c.id, 'r-hex')).toBeNull();
		const rule = store.creature(enc.id, c.id)!.rules?.find(r => r.id === 'r-hex');
		expect(rule).toBeDefined();
		expect(rule?.state?.applied).toBeUndefined();
		expect(rule?.state?.left).toBeUndefined();
	});
});

describe('Hit details, hit triggers, and damage/crit modifiers', () => {
	function makeStore(creatureRules: boolean) {
		const s = { ...DEFAULT_SETTINGS, encounters: [], activeEncounterId: null, creatureRules };
		const store = new EncounterStore(() => s, async () => {});
		const events: RulePromptEvent[] = [];
		store.on('rules', (_encId: string, evs: RulePromptEvent[]) => events.push(...evs));
		return { s, store, events };
	}

	const preset = (id: string) => structuredClone(NIMBLE_RULE_PRESETS.find(p => p.rule.id === `preset:${id}`)!.rule);

	it('matchHit and dueHitRules filter by hit number, parity, damage, die, type, weapon, and override', () => {
		const barrier = preset('barrier');
		expect(matchHit(barrier, { amount: 10 }, 1, 1)).toBe(true);
		expect(matchHit(barrier, { amount: 10 }, 2, 2)).toBe(false);
		expect(matchHit(barrier, { amount: 10 }, 3, 1)).toBe(true); // round 2, 1st hit

		const spec = preset('specific-damage'); // not fire -> 0
		expect(matchHit(spec, { amount: 10, damageType: 'cold' }, 1, 1)).toBe(true);
		expect(matchHit(spec, { amount: 10, damageType: 'Fire' }, 1, 1)).toBe(false);

		expect(dueHitRules([barrier], { amount: 10, overriddenRuleIds: [barrier.id] }, 1, 1)).toEqual([]);
	});

	it('Barrier ignores 1st hit each round, prompts reminder, and can be overridden', () => {
		const { store, events } = makeStore(true);
		const enc = store.create('Keep');
		const [c] = store.add({ name: 'Mage', armor: 'none', hp: 30, movement: '6', rules: [preset('barrier')] }, undefined, 1, enc.id);
		store.start(enc.id);

		// 1st hit in round 1: 0 damage + reminder prompt
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 12 });
		expect(store.creature(enc.id, c.id)!.currentHp).toBe(30);
		expect(events).toHaveLength(1);
		events.length = 0;

		// 2nd hit in round 1: full damage
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 10 });
		expect(store.creature(enc.id, c.id)!.currentHp).toBe(20);
		expect(events).toHaveLength(0);

		// Round 2, 1st hit with override: full damage
		store.nextRound(enc.id);
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 8 }, { amount: 8, overriddenRuleIds: ['preset:barrier'] });
		expect(store.creature(enc.id, c.id)!.currentHp).toBe(12);
	});

	it('Resonant Carapace resists last damage type until hit by a different type', () => {
		const { store } = makeStore(true);
		const enc = store.create('Vault');
		const [c] = store.add({ name: 'Beetle', armor: 'none', hp: 50, movement: '6', rules: [preset('resonant-carapace')] }, undefined, 1, enc.id);
		store.start(enc.id);

		// 1st Fire hit: full 15, remembers Fire
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 15 }, { amount: 15, damageType: 'Fire' });
		expect(store.creature(enc.id, c.id)!.currentHp).toBe(35);

		// 2nd Fire hit: Resisted (-10) -> 5 damage
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 15 }, { amount: 15, damageType: 'fire' });
		expect(store.creature(enc.id, c.id)!.currentHp).toBe(30);

		// Cold hit: full 15, switches resistance to Cold
		store.applyHp(enc.id, c.id, { kind: 'damage', amount: 15 }, { amount: 15, damageType: 'Cold' });
		expect(store.creature(enc.id, c.id)!.currentHp).toBe(15);
		expect(evaluateHitModifiers(store.creature(enc.id, c.id)!, { amount: 15, damageType: 'Cold' }, 1).mod).toBe('resisted');
	});

	it('Layered Defense, Phased, Rule of Three, and Impenetrable evaluate accurately', () => {
		const { store } = makeStore(true);
		const enc = store.create('Tower');

		// Layered Defense: 1st = 0, 2nd = half, 3rd = double
		const [lay] = store.add({ name: 'Golem', armor: 'none', hp: 100, movement: '6', rules: [preset('layered-defense')] }, undefined, 1, enc.id);
		store.start(enc.id);
		store.applyHp(enc.id, lay.id, { kind: 'damage', amount: 10 });
		expect(store.creature(enc.id, lay.id)!.currentHp).toBe(100);
		store.applyHp(enc.id, lay.id, { kind: 'damage', amount: 10 });
		expect(store.creature(enc.id, lay.id)!.currentHp).toBe(95);
		store.applyHp(enc.id, lay.id, { kind: 'damage', amount: 10 });
		expect(store.creature(enc.id, lay.id)!.currentHp).toBe(75);

		// Phased: even die = 0, odd die = double
		const [ph] = store.add({ name: 'Wraith', armor: 'none', hp: 50, movement: '6', rules: [preset('phased')] }, undefined, 1, enc.id);
		store.applyHp(enc.id, ph.id, { kind: 'damage', amount: 10 }, { amount: 10, primaryDie: 4 });
		expect(store.creature(enc.id, ph.id)!.currentHp).toBe(50);
		store.applyHp(enc.id, ph.id, { kind: 'damage', amount: 10 }, { amount: 10, primaryDie: 5 });
		expect(store.creature(enc.id, ph.id)!.currentHp).toBe(30);

		// Rule of Three: crit ignored unless Primary Die === 3
		const [r3] = store.add({ name: 'Fae', armor: 'medium', hp: 50, movement: '6', rules: [preset('rule-of-three')] }, undefined, 1, enc.id);
		expect(evaluateHitModifiers(r3, { amount: 15, crit: true, primaryDie: 6 }, 1).crit).toBe(false);
		expect(evaluateHitModifiers(r3, { amount: 15, crit: false, primaryDie: 3 }, 1).crit).toBe(true);

		// Impenetrable: ignores crits (so Medium armor still applies)
		const [imp] = store.add({ name: 'Tank', armor: 'medium', hp: 50, movement: '6', rules: [preset('impenetrable')] }, undefined, 1, enc.id);
		store.applyHp(enc.id, imp.id, { kind: 'damage', amount: 15, crit: true });
		expect(store.creature(enc.id, imp.id)!.currentHp).toBe(45); // 15 - 10 medium armor
	});

	it('Armor Stripping strips Heavy -> Medium -> None and Reflect damages attacking hero', () => {
		const { store, events } = makeStore(true);
		const enc = store.create('Pit');
		const hero = store.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id)!;
		const [m] = store.add({
			name: 'Knight', armor: 'heavy', hp: 50, movement: '6',
			rules: [preset('armor-strip'), preset('reflect')],
		}, undefined, 1, enc.id);
		store.start(enc.id);

		store.applyHp(enc.id, m.id, { kind: 'damage', amount: 25 }, { amount: 25, attackerId: hero.id });
		expect(events.map(e => e.ruleId)).toEqual(['preset:armor-strip', 'preset:reflect']);
		expect(events[1].attackerId).toBe(hero.id);

		store.applyRule(enc.id, m.id, 'preset:armor-strip');
		expect(store.creature(enc.id, m.id)!.monster.armor).toBe('medium');
		store.applyRule(enc.id, m.id, 'preset:reflect', { heroId: hero.id });
		expect(store.creature(enc.id, hero.id)!.currentHp).toBe(15);

		// Second hit strips Medium -> None and spends Armor Stripping
		const stripMsg = store.applyRule(enc.id, m.id, 'preset:armor-strip');
		expect(stripMsg).toContain('loses armor');
		expect(store.creature(enc.id, m.id)!.monster.armor).toBe('none');
		expect(store.creature(enc.id, m.id)!.rules?.some(r => r.id === 'preset:armor-strip')).toBe(false);
	});

	it('reflect with amount 0 reflects full hitAmount, step-down logs stripped, and commitHitRuleState respects match', () => {
		const { store } = makeStore(true);
		const enc = store.create('Mirror');
		const hero = store.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id)!;
		const [m] = store.add({
			name: 'Mirror Knight', armor: 'heavy', hp: 50, movement: '6',
			rules: [
				{ id: 'r-ref0', name: 'Mirror', when: 'hit', effects: [{ kind: 'reflect', amount: 0 }] },
				{ id: 'r-strip', name: 'Crack', when: 'hit', effects: [{ kind: 'armor', text: 'step-down' }] },
				{ id: 'r-fire-layer', name: 'Ice Shell', when: 'hit', match: { damageType: 'Fire' }, effects: [{ kind: 'damage-mod', text: 'layered' }] },
			],
		}, undefined, 1, enc.id);
		store.start(enc.id);

		// Reflect with amount: 0 uses hitAmount (7); explicit override 0 reflects nothing
		store.applyRule(enc.id, m.id, 'r-ref0', { heroId: hero.id, hitAmount: 7 });
		expect(store.creature(enc.id, hero.id)!.currentHp).toBe(13);
		store.applyRule(enc.id, m.id, 'r-ref0', { heroId: hero.id, hitAmount: 7, amounts: { 0: 0 } });
		expect(store.creature(enc.id, hero.id)!.currentHp).toBe(13);

		// Step-down from Heavy -> Medium logs "armor stripped to Medium armor"
		const msg = store.applyRule(enc.id, m.id, 'r-strip');
		expect(msg).toContain('armor stripped to Medium armor');

		// Non-matching Cold hit must NOT strip a layer from the Fire-only layered rule
		store.applyHp(enc.id, m.id, { kind: 'damage', amount: 10 }, { amount: 10, damageType: 'Cold' });
		expect(store.creature(enc.id, m.id)!.rules?.find(r => r.id === 'r-fire-layer')?.state?.layers).toBeUndefined();
		// Matching Fire hit strips 1 layer (2 -> 1)
		store.applyHp(enc.id, m.id, { kind: 'damage', amount: 10 }, { amount: 10, damageType: 'Fire' });
		expect(store.creature(enc.id, m.id)!.rules?.find(r => r.id === 'r-fire-layer')?.state?.layers).toBe(1);
	});

	it('composes stacked damage multipliers instead of overwriting, and does not spend reflect without a hero', () => {
		const c: EncounterCreature = {
			id: 'm1', side: 'monster', label: 'Boss', currentHp: 40, maxHp: 40, conditions: [],
			monster: { name: 'Boss', armor: 'none', hp: 40, movement: '6' },
			rules: [
				{ id: 'r-half', name: 'Ward', when: 'hit', effects: [{ kind: 'damage-mod', text: 'half' }] },
				{ id: 'r-dbl', name: 'Exposed', when: 'hit', effects: [{ kind: 'damage-mod', text: 'double' }] },
			],
		};
		const halfAndDouble = evaluateHitModifiers(c, { amount: 11 }, 1);
		expect(halfAndDouble.mult).toBe(1);
		expect(scaleHitDamage(11, halfAndDouble.mult)).toBe(11);

		c.rules = [
			{ id: 'r-h1', name: 'Ward 1', when: 'hit', effects: [{ kind: 'damage-mod', text: 'half' }] },
			{ id: 'r-h2', name: 'Ward 2', when: 'hit', effects: [{ kind: 'damage-mod', text: 'half' }] },
		];
		const quarter = evaluateHitModifiers(c, { amount: 11 }, 1);
		expect(quarter.mult).toBe(0.25);
		expect(scaleHitDamage(11, quarter.mult)).toBe(2);

		c.rules = [
			{ id: 'r-z', name: 'Barrier', when: 'hit', effects: [{ kind: 'damage-mod', text: 'zero' }] },
			{ id: 'r-d', name: 'Exposed', when: 'hit', effects: [{ kind: 'damage-mod', text: 'double' }] },
		];
		expect(evaluateHitModifiers(c, { amount: 10 }, 1).mult).toBe(0);

		const { store } = makeStore(true);
		const enc = store.create('ReflectSolo');
		const [m] = store.add({
			name: 'Thorns', armor: 'none', hp: 20, movement: '6',
			rules: [{ id: 'r-ref', name: 'Thorns', when: 'hit', effects: [{ kind: 'reflect', amount: 4 }], lasts: { kind: 'uses', n: 1 } }],
		}, undefined, 1, enc.id);
		store.start(enc.id);
		expect(store.applyRule(enc.id, m.id, 'r-ref')).toBeNull();
		expect(store.creature(enc.id, m.id)!.rules?.find(r => r.id === 'r-ref')?.state?.left).toBeUndefined();
	});

	it('Summon inserts creatures after the summoner, scales per hero, and joins minion groups', () => {
		const { store } = makeStore(true);
		const enc = store.create('Crypt');
		store.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id);
		store.addHero({ id: 'h2', name: 'Lyra', level: 3, maxHp: 18 }, enc.id);
		const [boss] = store.add({
			name: 'Necromancer', armor: 'none', hp: 40, movement: '6',
			rules: [
				{ id: 'r-fixed', name: 'Raise Skeleton', when: 'manual', effects: [{ kind: 'summon', text: 'Skeleton', amount: 2 }] },
				{ id: 'r-hero', name: 'Call Imps', when: 'manual', effects: [{ kind: 'summon', text: 'Imp', amount: 1, perHero: true }] },
				{ id: 'r-minion', name: 'Swarm', when: 'manual', effects: [{ kind: 'summon', text: 'Rat', amount: 3 }] },
			],
		}, undefined, 1, enc.id);
		const [tail] = store.add({ name: 'Guard', armor: 'none', hp: 15, movement: '6' }, undefined, 1, enc.id);

		// Fixed count resolved from bestiary inserts right after Necromancer, before Guard
		store.applyRule(enc.id, boss.id, 'r-fixed', {
			resolveMonster: (name) => name === 'Skeleton' ? { monster: { name: 'Skeleton', armor: 'none', hp: 12, movement: '6' } } : undefined,
		});
		const afterFixed = store.find(enc.id)!.creatures.map(c => c.monster.name);
		expect(afterFixed).toEqual(['Bram', 'Lyra', 'Necromancer', 'Skeleton', 'Skeleton', 'Guard']);
		expect(store.find(enc.id)!.creatures[3].maxHp).toBe(12);
		expect(tail.id).toBe(store.find(enc.id)!.creatures[5].id);

		// Per-hero (2 heroes * 1 = 2) with fallback minimal monster when unresolved
		store.applyRule(enc.id, boss.id, 'r-hero');
		const imps = store.find(enc.id)!.creatures.filter(c => c.monster.name === 'Imp');
		expect(imps).toHaveLength(2);
		expect(imps[0].maxHp).toBe(10);

		// Minion summon creates a group after Necromancer, then increments it on second call
		const ratResolver = (name: string) => name === 'Rat' ? { monster: { name: 'Rat', armor: 'none' as const, hp: 1, movement: '6', role: 'minion' as const } } : undefined;
		store.applyRule(enc.id, boss.id, 'r-minion', { resolveMonster: ratResolver });
		store.applyRule(enc.id, boss.id, 'r-minion', { resolveMonster: ratResolver });
		const rats = store.find(enc.id)!.creatures.filter(c => c.monster.name === 'Rat');
		expect(rats).toHaveLength(1);
		expect(rats[0].count).toBe(6);
		expect(rats[0].alive).toBe(6);
	});

	it('Acts Before Heroes puts monsters first at fight/round start without double turn-start, and respects setting off', () => {
		const { store, events } = makeStore(true);
		const enc = store.create('Ambush');
		store.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id);
		const [a1] = store.add({
			name: 'Assassin', armor: 'none', hp: 20, movement: '6',
			rules: [preset('acts-first'), preset('regen')],
		}, undefined, 1, enc.id);
		const [a2] = store.add({
			name: 'Scout', armor: 'none', hp: 15, movement: '6',
			rules: [preset('acts-first')],
		}, undefined, 1, enc.id);
		const [slow] = store.add({ name: 'Ogre', armor: 'none', hp: 40, movement: '6' }, undefined, 1, enc.id);

		store.start(enc.id);
		// Assassin goes first; pure act-first does not emit a prompt, but regen (turn-start) does once
		expect(store.find(enc.id)!.phase).toBe('heroes');
		expect(store.find(enc.id)!.acting).toBe(a1.id);
		expect(events.map(e => e.ruleId)).toEqual(['preset:regen']);

		// Next advances from Assassin -> Scout -> Heroes (acting cleared)
		store.next(enc.id);
		expect(store.creature(enc.id, a1.id)!.done).toBe(true);
		expect(store.find(enc.id)!.acting).toBe(a2.id);

		store.next(enc.id);
		expect(store.creature(enc.id, a2.id)!.done).toBe(true);
		expect(store.find(enc.id)!.acting).toBeUndefined();
		expect(store.find(enc.id)!.phase).toBe('heroes');

		// Finishing heroes moves to monsters: Assassin is already done so regen does NOT fire a second time
		events.length = 0;
		store.next(enc.id); // nobody on card -> monstersStart
		expect(store.find(enc.id)!.phase).toBe('monsters');
		expect(store.find(enc.id)!.acting).toBe(slow.id);
		expect(events).toEqual([]);

		// Round 2 starts with Assassin again
		store.nextRound(enc.id);
		expect(store.find(enc.id)!.round).toBe(2);
		expect(store.find(enc.id)!.acting).toBe(a1.id);

		// With creatureRules disabled, act-first does not alter turn order
		const off = makeStore(false);
		const enc2 = off.store.create('Normal');
		off.store.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc2.id);
		off.store.add({ name: 'Assassin', armor: 'none', hp: 20, movement: '6', rules: [preset('acts-first')] }, undefined, 1, enc2.id);
		off.store.start(enc2.id);
		expect(off.store.find(enc2.id)!.acting).toBeUndefined();
	});

	it('summon log avoids duplicate monster name, ignores 0/NaN counts, and act-first honors trigger & expiration', () => {
		const { store } = makeStore(true);
		const enc = store.create('Tower');
		store.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id);
		const [m] = store.add({
			name: 'Warlock', armor: 'none', hp: 30, movement: '6',
			rules: [
				{ id: 'r-sum', name: 'Summon', when: 'manual', effects: [{ kind: 'summon', text: 'Imp', amount: 2 }] },
				{ id: 'r-ambush', name: 'First Strike', when: 'fight-start', effects: [{ kind: 'act-first' }], lasts: { kind: 'round' } },
				{ id: 'r-blood-fast', name: 'Frenzy', when: 'bloodied', effects: [{ kind: 'act-first' }] },
			],
		}, undefined, 1, enc.id);

		// Summon logs cleanly without duplicating raw monster name; 0 and NaN summon nothing
		const msg = store.applyRule(enc.id, m.id, 'r-sum');
		expect(msg).toBe('Warlock — Summon: summoned 2 × Imp');
		const zeroMsg = store.applyRule(enc.id, m.id, 'r-sum', { amounts: { 0: 0 } });
		expect(zeroMsg).toBe('Warlock — Summon');
		store.applyRule(enc.id, m.id, 'r-sum', { amounts: { 0: Number.NaN } });
		expect(store.find(enc.id)!.creatures.filter(c => c.monster.name === 'Imp')).toHaveLength(2);

		// Round 1: fight-start act-first (lasts: round) acts first; bloodied act-first is NOT active yet
		store.start(enc.id);
		expect(store.find(enc.id)!.acting).toBe(m.id);

		// Round 2: First Strike expired BEFORE nextActFirst, and Frenzy isn't applied -> heroes go first
		store.nextRound(enc.id);
		expect(store.find(enc.id)!.acting).toBeUndefined();
		expect(store.creature(enc.id, m.id)!.rules?.some(r => r.id === 'r-ambush')).toBe(false);

		// Applying Frenzy activates bloodied act-first for Round 3
		store.applyRule(enc.id, m.id, 'r-blood-fast');
		store.nextRound(enc.id);
		expect(store.find(enc.id)!.acting).toBe(m.id);
	});

	it('traps round-trip through statblocks and monster builder without changing non-traps', () => {
		const raw = [
			'name: Poison Dart Trap',
			'role: trap',
			'level: 2',
			'trapTrigger: Stepping on the cracked tile',
			'trapReset: rearm',
			'trapTimer: 2',
			'trapDisarm: DC 13 DEX to disarm',
			'rules:',
			`- ${JSON.stringify({ id: 't1', name: 'Venom', when: 'manual', effects: [{ kind: 'condition', text: 'Poisoned', target: 'hero', amount: 2 }] })}`,
		].join('\n');
		const parsed = parseStatblock(raw)!;
		expect(parsed.role).toBe('trap');
		expect(parsed.hp).toBe(0);
		expect(parsed.trapTrigger).toBe('Stepping on the cracked tile');
		expect(parsed.trapReset).toBe('rearm');
		expect(parsed.trapTimer).toBe(2);
		expect(parsed.trapDisarm).toBe('DC 13 DEX to disarm');
		expect(parsed.rules).toHaveLength(1);

		const serialized = toStatblockSource(parsed);
		expect(serialized).toContain('role: trap');
		expect(serialized).toContain('trapTrigger: Stepping on the cracked tile');
		expect(serialized).toContain('trapReset: rearm');
		expect(serialized).toContain('trapTimer: 2');
		expect(serialized).toContain('trapDisarm: DC 13 DEX to disarm');
		expect(serialized).not.toContain('hp: 0');

		// Builder draft preserves trap fields
		const d = newMonsterDraft({ level: 2, size: 4 }, 'trap');
		d.name = 'Flame Jet';
		d.trapTrigger = 'Door opens';
		d.trapReset = 'once';
		d.trapTimer = 3;
		d.trapDisarm = 'DC 14 INT';
		const built = toMonster(d);
		expect(built.role).toBe('trap');
		expect(built.hp).toBe(0);
		const reloaded = draftFromMonster(built, { level: 2, size: 4 }, true, true);
		expect(reloaded.role).toBe('trap');
		expect(reloaded.trapTrigger).toBe('Door opens');
		expect(reloaded.trapTimer).toBe(3);
	});

	it('traps stay out of turn order, trigger damage + rules on a hero, tick timers, and disarm/re-arm', () => {
		const { store } = makeStore(true);
		const readyEvents: string[][] = [];
		store.on('trap-ready', (_encId: string, ids: string[]) => readyEvents.push(ids));
		const enc = store.create('Corridor');
		const hero = store.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id)!;
		const [goblin] = store.add({ name: 'Goblin', armor: 'none', hp: 15, movement: '6' }, undefined, 1, enc.id);
		const [dart] = store.add({
			name: 'Dart Trap', role: 'trap', armor: 'none', hp: 0, movement: '6',
			trapTrigger: 'Tripwire', trapReset: 'once',
			rules: [{ id: 'tr1', name: 'Poison', when: 'manual', effects: [{ kind: 'condition', text: 'Poisoned', target: 'hero', amount: 2 }] }],
		}, undefined, 1, enc.id);
		const [blade] = store.add({
			name: 'Swinging Blade', role: 'trap', armor: 'none', hp: 0, movement: '6',
			trapTrigger: 'Every 2 rounds', trapReset: 'rearm', trapTimer: 2,
		}, undefined, 1, enc.id);

		// 0-HP traps are armed (not down) and excluded from monster turn order
		expect(isDown(dart)).toBe(false);
		expect(blade.trapTimerLeft).toBe(2);
		store.start(enc.id);
		expect(nextMonster(store.find(enc.id)!)?.id).toBe(goblin.id);
		store.setPhase(enc.id, 'monsters');
		expect(store.find(enc.id)!.acting).toBe(goblin.id);
		store.next(enc.id); // Goblin done -> Round 2 (traps skipped in turn order)
		expect(store.find(enc.id)!.round).toBe(2);
		expect(store.creature(enc.id, blade.id)!.trapTimerLeft).toBe(1);
		expect(readyEvents).toEqual([]);

		// Round 3 -> blade timer hits 0 and emits trap-ready
		store.nextRound(enc.id);
		expect(store.creature(enc.id, blade.id)!.trapTimerLeft).toBe(0);
		expect(readyEvents).toEqual([[blade.id]]);

		// Triggering re-arming blade resets timer to 2 and stays armed
		store.triggerTrap(enc.id, blade.id, { heroId: hero.id, damage: 4 });
		expect(store.creature(enc.id, hero.id)!.currentHp).toBe(16);
		expect(store.creature(enc.id, blade.id)!.trapSpent).toBe(false);
		expect(store.creature(enc.id, blade.id)!.trapTimerLeft).toBe(2);

		// Triggering one-shot dart deals damage, applies Poisoned condition to hero, and marks spent
		store.triggerTrap(enc.id, dart.id, { heroId: hero.id, damage: 3 });
		expect(store.creature(enc.id, hero.id)!.currentHp).toBe(13);
		expect(store.creature(enc.id, hero.id)!.conditions.some(c => c.name === 'Poisoned')).toBe(true);
		expect(store.creature(enc.id, dart.id)!.trapSpent).toBe(true);

		// Re-arm and disarm
		store.rearmTrap(enc.id, dart.id);
		expect(store.creature(enc.id, dart.id)!.trapSpent).toBe(false);
		store.disarmTrap(enc.id, dart.id);
		expect(store.creature(enc.id, dart.id)!.trapDisarmed).toBe(true);
		expect(store.creature(enc.id, dart.id)!.trapSpent).toBe(true);
	});

	it('guards spent/disarmed/destroyed traps, preserves trap HP in draftFromMonster, keeps trap state across end/resume, and includes traps in turn order when setting is off', () => {
		const { store } = makeStore(true);
		const enc = store.create('Vault');
		const hero = store.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id)!;
		const [trap] = store.add({
			name: 'Spike Wall', role: 'trap', armor: 'none', hp: 10, movement: '6',
			trapTrigger: 'Lever', trapReset: 'once', trapTimer: 2,
		}, undefined, 1, enc.id);
		store.start(enc.id);

		// Triggering once spends it; a second trigger is rejected and deals no damage
		expect(store.triggerTrap(enc.id, trap.id, { heroId: hero.id, damage: 4 })).toContain('Spike Wall triggered');
		expect(store.creature(enc.id, hero.id)!.currentHp).toBe(16);
		expect(store.triggerTrap(enc.id, trap.id, { heroId: hero.id, damage: 4 })).toBeNull();
		expect(store.creature(enc.id, hero.id)!.currentHp).toBe(16);

		// end() + resume() preserves spent state; start() resets it
		store.end(enc.id);
		expect(store.creature(enc.id, trap.id)!.trapSpent).toBe(true);
		store.resume(enc.id);
		expect(store.creature(enc.id, trap.id)!.trapSpent).toBe(true);

		// Destroying a trap with HP prevents triggering
		store.rearmTrap(enc.id, trap.id);
		store.applyHp(enc.id, trap.id, { kind: 'damage', amount: 10 });
		expect(store.triggerTrap(enc.id, trap.id, { heroId: hero.id, damage: 4 })).toBeNull();

		// draftFromMonster preserves destructible trap HP (> 0)
		const reloaded = draftFromMonster({ name: 'Spike Wall', role: 'trap', armor: 'none', hp: 10, movement: '6' }, { level: 2, size: 4 }, false, false);
		expect(reloaded.hp).toBe(10);
		expect(toMonster(reloaded).hp).toBe(10);

		// With creatureRules off, traps participate in normal monster turn order
		const off = makeStore(false);
		const enc2 = off.store.create('Legacy');
		const [t2] = off.store.add({ name: 'Old Trap', role: 'trap', armor: 'none', hp: 10, movement: '6' }, undefined, 1, enc2.id);
		off.store.start(enc2.id);
		off.store.setPhase(enc2.id, 'monsters');
		expect(off.store.find(enc2.id)!.acting).toBe(t2.id);
	});
});

