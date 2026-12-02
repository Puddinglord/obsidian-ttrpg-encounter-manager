import { describe, expect, it } from 'vitest';
import { gainTempHp } from '../src/core/tracker/hp';
import { dropCondition, findCondition, patchCondition, putCondition } from '../src/core/tracker/conditions';
import type { AppliedCondition } from '../src/core/types';
import { heldFightState } from '../src/core/tracker/replace';
import { addMonster, applyHp, heldFight5e, newFight, start } from '../src/systems/dnd5e/combat';
import type { Dnd5eMonster } from '../src/systems/dnd5e/types';

describe('temp HP, every game', () => {
	it('keeps the larger; 0 clears', () => {
		expect(gainTempHp(undefined, 4)).toBe(4);
		expect(gainTempHp(6, 4)).toBe(6);
		expect(gainTempHp(3, 4)).toBe(4);
		expect(gainTempHp(6, 0)).toBe(0);
	});
});

describe('replacing a fight', () => {
	it('words where the held fight is', () => {
		expect(heldFightState({ name: 'A', combatants: 2, round: 3, started: true })).toBe('in round 3');
		expect(heldFightState({ name: 'A', combatants: 2, round: 2, started: false, paused: true })).toBe('stopped at round 2');
		expect(heldFightState({ name: 'A', combatants: 2, round: 0, started: false })).toBe('already has damage on it');
	});

	const goblin = { name: 'Goblin', hp: 7, ac: 15, cr: '1/4', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as unknown as Dnd5eMonster;

	it('5e: nothing to ask about until the fight starts or someone is hurt', () => {
		const f = newFight('Ambush');
		expect(heldFight5e(f)).toBeNull();
		addMonster(f, goblin, 2);
		expect(heldFight5e(f)).toBeNull();
		applyHp(f, f.combatants[0].id, { kind: 'damage', amount: 3 });
		expect(heldFight5e(f)).toMatchObject({ name: 'Ambush', combatants: 2, started: false });
	});

	it('5e: a started fight is held', () => {
		const f = newFight('Ambush');
		addMonster(f, goblin, 1);
		start(f);
		expect(heldFight5e(f)).toMatchObject({ started: true, round: 1 });
	});
});

describe('a condition list, every game', () => {
	it('puts on, updates in place keeping what fired, patches and drops by name in any case', () => {
		const list: AppliedCondition[] = [];
		expect(putCondition(list, 'Poisoned', { rounds: 2 }, { bearerId: 'a' }).added).toBe(true);
		list[0].fired = { start: 1 };
		const again = putCondition(list, 'poisoned', { timing: { rounds: 3 } }, { bearerId: 'a' });
		expect(again.added).toBe(false);
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({ name: 'Poisoned', rounds: 3, fired: { start: 1 } });
		patchCondition(list[0], { rounds: 0, value: 0 });
		expect(list[0].rounds).toBeUndefined();
		expect(list[0].value).toBe(1);
		expect(findCondition(list, 'POISONED')).toBe(list[0]);
		expect(dropCondition(list, 'Stunned')).toBeNull();
		expect(dropCondition(list, 'poisoned')).toEqual([]);
	});
});
