import { describe, expect, it } from 'vitest';
import type EmberVaultPlugin from '../main';
import { FightStore } from '../src/systems/dnd5e/combat-store';
import { addCondition, addMonster, logFight, newFight, nextTurn, removeCondition, startCombat } from '../src/systems/dnd5e/combat';
import type { Dnd5eMonster } from '../src/systems/dnd5e/types';
import { FIGHT_LOG_LIMIT, prependLogLine } from '../src/core/tracker/log';

function plugin(): EmberVaultPlugin {
	return { settings: {}, saveSettings: async () => {}, events: { trigger: () => {} } } as unknown as EmberVaultPlugin;
}

describe('5e FightStore', () => {
	it('saves each change under systemData.dnd5e.fight', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Ambush', '2024');
		store.change(f => { f.round = 2; });
		expect((p.settings as unknown as { systemData: { dnd5e: { fight: { name: string; round: number } } } }).systemData.dnd5e.fight).toMatchObject({ name: 'Ambush', round: 2 });
	});
	it('reads the fight again when the saved one is replaced (a sync) or removed', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Ambush', '2024');
		const data = (p.settings as unknown as { systemData: { dnd5e: Record<string, unknown> } }).systemData.dnd5e;
		data.fight = { ...(data.fight as object), name: 'Synced' };
		expect(store.fight.name).toBe('Synced');
		delete data.fight;
		expect(store.fight.name).not.toBe('Synced');
		expect(store.fight.combatants).toEqual([]);
	});
	it('starts afresh when a fight it saved itself is removed', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Ambush', '2024');
		delete (p.settings as unknown as { systemData: { dnd5e: Record<string, unknown> } }).systemData.dnd5e.fight;
		expect(store.fight.name).not.toBe('Ambush');
	});
	it('a new fight wins over one re-read from disk (Run after settings synced)', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Old', '2024');
		const data = (p.settings as unknown as { systemData: { dnd5e: Record<string, unknown> } }).systemData.dnd5e;
		data.fight = { ...(data.fight as object), name: 'Synced' }; // settings re-read: a new object, not yet read by the store
		store.reset('Bridge', '2024');
		expect(store.fight.name).toBe('Bridge');
		expect((data.fight as { name: string }).name).toBe('Bridge');
	});
	it('a turn hands what conditions ask to its listeners, however the turn changed, as Nimble\'s store does', () => {
		const store = new FightStore(plugin());
		store.reset('Fire', '2024');
		const burn = { at: 'start' as const, kind: 'damage' as const, dice: '1d4', damageType: 'Fire' };
		const heard: unknown[][] = [];
		store.on('effects', (...args: unknown[]) => { heard.push(args); });
		store.change(f => {
			const [g] = addMonster(f, { name: 'Goblin', hp: 7, ac: 15, cr: '1/4', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as unknown as Dnd5eMonster);
			addCondition(f, g.id, 'Burning', { timing: { triggers: [burn] } });
		});
		store.turn(f => startCombat(f));
		expect(heard).toHaveLength(1);
		expect(heard[0][0]).toBe(store.fight.id);
		expect(heard[0][1]).toEqual([expect.objectContaining({ condition: 'Burning' })]);
		// A turn with nothing to ask says nothing.
		store.change(f => removeCondition(f, f.combatants[0].id, 'Burning'));
		store.turn(f => nextTurn(f));
		expect(heard).toHaveLength(1);
	});
});

describe('a fight\'s log, every game', () => {
	it('keeps the last 200 lines, oldest first in 5e (the prompts\' log too) and newest first in Nimble', () => {
		const f = newFight('Long');
		for (let i = 0; i < 250; i++) logFight(f, `line ${i}`);
		expect(f.log).toHaveLength(FIGHT_LOG_LIMIT);
		expect(f.log[0].text).toBe('line 50');
		let log = prependLogLine(undefined, { round: 1, text: 'a', time: 0 });
		for (let i = 0; i < 250; i++) log = prependLogLine(log, { round: 1, text: `line ${i}`, time: 0 });
		expect(log).toHaveLength(FIGHT_LOG_LIMIT);
		expect(log[0].text).toBe('line 249');
	});
});
