import { describe, expect, it } from 'vitest';
import { gainTempHp } from '../src/core/tracker/hp';
import { conditionLabel, dropCondition, findCondition, patchCondition, putCondition } from '../src/core/tracker/conditions';
import { sidesText } from '../src/core/tracker/flow';
import type { AppliedCondition } from '../src/core/types';
import { heldFightState } from '../src/core/tracker/replace';
import { addCondition, addMonster, addParty5e, applyHp, heldFight5e, newFight, remove, removeCondition, start } from '../src/systems/dnd5e/combat';
import { tokenTitle } from '../src/core/tracker/tokens';
import type { Dnd5eMonster } from '../src/systems/dnd5e/types';
import type { PartyMember } from '../src/core/types';
import { heroesMissing, partyAddedText } from '../src/core/tracker/party';
import { EncounterStore } from '../src/systems/nimble/encounters';
import { DEFAULT_SETTINGS, NimbleStatblocksSettings } from '../src/systems/nimble/types';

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
		const g = newFight('Rolled');
		addMonster(g, goblin, 1);
		g.combatants[0].init = 14;
		expect(heldFight5e(g)).toMatchObject({ name: 'Rolled' });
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

describe('both fight models follow the same rules', () => {
	const ogre = { name: 'Ogre', hp: 59, ac: 11, cr: '2', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } } as unknown as Dnd5eMonster;

	it('5e: temp HP keep the larger, 0 clears', () => {
		const f = newFight('Bridge');
		addMonster(f, ogre, 1);
		const id = f.combatants[0].id;
		applyHp(f, id, { kind: 'temp', amount: 5 });
		applyHp(f, id, { kind: 'temp', amount: 3 });
		expect(f.combatants[0].tempHp).toBe(5);
		applyHp(f, id, { kind: 'temp', amount: 0 });
		expect(f.combatants[0].tempHp).toBe(0);
	});

	it('5e: conditions match in any case, and taking one off is logged', () => {
		const f = newFight('Bridge');
		addMonster(f, ogre, 1);
		const id = f.combatants[0].id;
		addCondition(f, id, 'Poisoned', { rounds: 2 });
		addCondition(f, id, 'poisoned', { value: 2 });
		expect(f.combatants[0].conditions).toEqual([expect.objectContaining({ name: 'Poisoned', rounds: 2, value: 2 })]);
		removeCondition(f, id, 'POISONED');
		expect(f.combatants[0].conditions).toEqual([]);
		expect(f.log.at(-1)?.text).toBe('Ogre is no longer Poisoned');
	});
});

describe('a condition\'s name, every game', () => {
	it('shows a value, not a 0', () => {
		expect(conditionLabel({ name: 'Bleeding', value: 2 })).toBe('Bleeding 2');
		expect(conditionLabel({ name: 'Exhaustion', value: 0 })).toBe('Exhaustion');
		expect(conditionLabel({ name: 'Prone' })).toBe('Prone');
		expect(sidesText(4, 1)).toBe('4 heroes, 1 monster');
		expect(sidesText(0, 3)).toBe('3 monsters');
	});
});

describe('a map token\'s tooltip, every game', () => {
	it('HP, temp HP and conditions with their values', () => {
		expect(tokenTitle('Goblin 2', { hp: 4, maxHp: 7 }, [])).toBe('Goblin 2: 4/7 HP');
		expect(tokenTitle('Ana', { hp: 12, maxHp: 20, tempHp: 3 }, [{ name: 'Prone' }, { name: 'Bleeding', value: 2 }])).toBe('Ana: 12/20 HP +3 · Prone, Bleeding 2');
	});
});

describe('another of the same monster, every game', () => {
	const goblin = { name: 'Goblin', hp: 7, ac: 15, cr: '1/4', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as unknown as Dnd5eMonster;

	it('never reuses a number while its namesakes are listed: one past the highest', () => {
		expect(numberedLabel([], 'Goblin', { sep: '-' })).toBe('Goblin-1');
		expect(numberedLabel(['Goblin-1', 'Goblin-3'], 'Goblin', { sep: '-' })).toBe('Goblin-4');
		expect(numberedLabel(['Goblin Boss-1', 'goblin-2', 'Goblin-x'], 'Goblin', { sep: '-' })).toBe('Goblin-3');
		expect(numberedLabel([], 'Goblin', { sep: ' ', bare: true })).toBe('Goblin');
		expect(numberedLabel(['Goblin'], 'Goblin', { sep: ' ', bare: true })).toBe('Goblin 2');
		expect(numberedLabel(['Goblin 2', 'Goblin Boss'], 'Goblin', { sep: ' ', bare: true })).toBe('Goblin 3');
	});

	it('5e: removing one doesn\'t hand its number to the next', () => {
		const f = newFight('Cave');
		const [a, b, c] = addMonster(f, goblin, 3);
		expect([a.label, b.label, c.label]).toEqual(['Goblin', 'Goblin 2', 'Goblin 3']);
		remove(f, b.id);
		expect(addMonster(f, goblin, 1)[0].label).toBe('Goblin 4');
		remove(f, a.id);
		expect(addMonster(f, goblin, 1)[0].label).toBe('Goblin 5');
	});

	it('Nimble: the same, with its hyphen', () => {
		const settings: NimbleStatblocksSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
		const store = new EncounterStore(() => settings, async () => {});
		const nGoblin = { name: 'Goblin', hp: 12, armor: 'none' as const, movement: '6' };
		const [, two] = store.add(nGoblin, undefined, 3);
		store.remove(store.active!.id, two.id);
		expect(store.add(nGoblin)[0].label).toBe('Goblin-4');
	});
});

describe('Add the party, every game', () => {
	const ana = { id: 'h-ana', name: 'Ana', maxHp: 20, level: 3, defense: 14 } as PartyMember;
	const bo = { id: 'h-bo', name: 'Bo', maxHp: 18, level: 3, defense: 12 } as PartyMember;

	it('matches heroes by their id, and by name only for a hero saved without one', () => {
		expect(heroesMissing([ana, bo], [{ heroId: 'h-ana', name: 'Ana' }])).toEqual([bo]);
		// Renamed in the party since: still the same hero.
		expect(heroesMissing([{ ...ana, name: 'Ana the Bold' }, bo], [{ heroId: 'h-ana', name: 'Ana' }])).toEqual([bo]);
		// An older save with no id: by name, in any case.
		expect(heroesMissing([ana, bo], [{ name: 'ana' }])).toEqual([bo]);
		expect(partyAddedText(1)).toBe('Added 1 hero');
		expect(partyAddedText(0)).toBe('The whole party is already here');
	});

	it('5e: a renamed hero isn\'t added twice', () => {
		const f = newFight('Road');
		expect(addParty5e(f, [ana, bo])).toBe(2);
		expect(f.combatants.map(c => c.heroId)).toEqual(['h-ana', 'h-bo']);
		expect(addParty5e(f, [{ ...ana, name: 'Ana the Bold' }, bo])).toBe(0);
		expect(f.combatants).toHaveLength(2);
	});

	it('Nimble: a renamed hero isn\'t added twice', () => {
		const settings: NimbleStatblocksSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
		const store = new EncounterStore(() => settings, async () => {});
		settings.party = [ana, bo];
		expect(store.addParty()).toBe(2);
		settings.party = [{ ...ana, name: 'Ana the Bold' }, bo];
		expect(store.addParty()).toBe(0);
		expect(store.active?.creatures).toHaveLength(2);
	});
});

import { numberedLabel } from '../src/core/tracker/labels';

describe('monster numbers are never reused in a fight', () => {
	it('remembers the highest number given, even after that monster is removed', () => {
		const used: Record<string, number> = {};
		const labels: string[] = [];
		for (let i = 0; i < 3; i++) labels.push(numberedLabel(labels, 'Goblin', { sep: '-' }, used));
		expect(labels).toEqual(['Goblin-1', 'Goblin-2', 'Goblin-3']);
		labels.pop();
		expect(numberedLabel(labels, 'goblin', { sep: '-' }, used)).toBe('goblin-4');
	});
	it('5e style: the first by its name alone, then 2, and a removed first never comes back as the bare name', () => {
		const used: Record<string, number> = {};
		const first = numberedLabel([], 'Ogre', { sep: ' ', bare: true }, used);
		expect(first).toBe('Ogre');
		expect(numberedLabel([], 'Ogre', { sep: ' ', bare: true }, used)).toBe('Ogre 2');
	});
	it('a fight saved before the memory existed falls back to the labels still listed', () => {
		expect(numberedLabel(['Goblin 2'], 'Goblin', { sep: ' ', bare: true })).toBe('Goblin 3');
	});
});
