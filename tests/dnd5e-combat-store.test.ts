import { describe, expect, it } from 'vitest';
import type EmberVaultPlugin from '../main';
import { FightStore } from '../src/systems/dnd5e/combat-store';

function plugin(): EmberVaultPlugin {
	return { settings: { dnd5eFight: null }, saveSettings: async () => {}, events: { trigger: () => {} } } as unknown as EmberVaultPlugin;
}

describe('5e FightStore', () => {
	it('saves each change in settings.dnd5eFight', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Ambush', '2024');
		store.change(f => { f.round = 2; });
		expect(p.settings.dnd5eFight).toMatchObject({ name: 'Ambush', round: 2 });
		expect('systemData' in p.settings).toBe(false);
	});
	it('reads the fight again when the saved one is replaced (a sync) or removed', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Ambush', '2024');
		p.settings.dnd5eFight = { ...p.settings.dnd5eFight!, name: 'Synced' };
		expect(store.fight.name).toBe('Synced');
		p.settings.dnd5eFight = null;
		expect(store.fight.name).not.toBe('Synced');
		expect(store.fight.combatants).toEqual([]);
	});
	it('starts afresh when a fight it saved itself is removed', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Ambush', '2024');
		p.settings.dnd5eFight = null;
		expect(store.fight.name).not.toBe('Ambush');
	});
	it('a new fight wins over one re-read from disk (Run after settings synced)', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Old', '2024');
		p.settings.dnd5eFight = { ...p.settings.dnd5eFight!, name: 'Synced' }; // settings re-read: a new object, not yet read by the store
		store.reset('Bridge', '2024');
		expect(store.fight.name).toBe('Bridge');
		expect(p.settings.dnd5eFight?.name).toBe('Bridge');
	});
	it('takes the fight away with its campaign and puts another back', () => {
		const p = plugin();
		const store = new FightStore(p);
		store.reset('Ambush', '2024');
		const away = store.take();
		expect(away).toMatchObject({ name: 'Ambush' });
		store.put(undefined);
		expect(p.settings.dnd5eFight).toBeNull();
		expect(store.fight.combatants).toEqual([]);
		expect(store.take()).toBeUndefined();
		store.put(JSON.parse(JSON.stringify(away)));
		expect(store.fight.name).toBe('Ambush');
	});
});
