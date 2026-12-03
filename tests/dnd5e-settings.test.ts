import { describe, expect, it } from 'vitest';
import { migrateSettings } from '../src/core/settings';
import { NIMBLE_SETTINGS } from '../src/systems/nimble/settings';
import { DND5E_DEFAULTS, DND5E_SETTINGS } from '../src/systems/dnd5e/settings';

const PARTS = [NIMBLE_SETTINGS, DND5E_SETTINGS];

/** A 5e fight in progress as 2.3 saved it: round 2, a goblin hurt and poisoned, the boss legendary, a hero down. */
function fightInProgress(name = 'Goblin ambush') {
	return {
		id: 'f1', name, edition: '2014', round: 2, turnId: 'g2', acted: ['h1', 'g1'], sourcePath: 'Campaigns/Lost Mine/Ambush.md',
		combatants: [
			{ id: 'h1', label: 'Marta', name: 'Marta', side: 'hero', init: 18, initBonus: 3, hp: 0, maxHp: 24, tempHp: 0, ac: 16, conditions: [], deathSaves: { success: 1, failure: 0 }, sourceFile: 'Campaigns/Lost Mine/Party/Marta.md' },
			{ id: 'g1', label: 'Goblin 1', name: 'Goblin', side: 'monster', init: 15, initBonus: 2, hp: 3, maxHp: 7, tempHp: 0, ac: 15, conditions: [{ name: 'Poisoned', rounds: 2 }] },
			{ id: 'g2', label: 'Goblin Boss', name: 'Goblin Boss', side: 'monster', init: 12, initBonus: 2, hp: 21, maxHp: 21, tempHp: 4, ac: 17, conditions: [], legendary: { max: 3, used: 1 }, concentrating: true },
		],
		log: [{ round: 1, text: 'Goblin 1 takes 4', time: 1764000000000 }],
	};
}

/** data.json as 2.3.1 left it: Nimble's fields at the top, 5e's under systemData.dnd5e, a campaign's 5e fight put away. */
function saved231() {
	return {
		settingsVersion: 2,
		statblockStyle: 'compact',
		encounters: [],
		activeEncounterId: null,
		activeCampaign: 'Campaigns/Lost Mine',
		party: [{ id: 'h1', name: 'Marta', level: 3, maxHp: 24 }],
		campaigns: {
			'Campaigns/Lost Mine': { party: [{ id: 'h1', name: 'Marta', level: 3, maxHp: 24 }] },
			'Campaigns/Curse': { party: [], games: { nimble: { encounters: [], activeEncounterId: null }, dnd5e: fightInProgress('Ghouls in the crypt') } },
		},
		looseGames: { dnd5e: fightInProgress('Tavern brawl') },
		systemData: { dnd5e: { fight: fightInProgress(), options: { rollMonsters: false, rollHeroes: false } } },
	};
}

describe("5e's settings", () => {
	it('nothing saved: no fight, initiative rolled for both sides', () => {
		const s = migrateSettings(null, PARTS);
		expect(s.dnd5eFight).toBeNull();
		expect(s.dnd5eRollMonsters).toBe(true);
		expect(s.dnd5eRollHeroes).toBe(true);
		expect(s.systemData).toBeUndefined();
		expect(DND5E_DEFAULTS.dnd5eFight).toBeNull();
	});

	it('a 2.3 save: the fight in progress and the options come back as they were', () => {
		const old = saved231();
		const s = migrateSettings(JSON.parse(JSON.stringify(old)), PARTS);
		expect(s.dnd5eFight).toEqual(fightInProgress());
		expect(s.dnd5eRollMonsters).toBe(false);
		expect(s.dnd5eRollHeroes).toBe(false);
		expect(s.settingsVersion).toBe(3);
	});

	it('a 2.3 save keeps everything else it held: systemData.dnd5e for an older release, the put-away fights for their campaigns', () => {
		const old = saved231();
		const s = migrateSettings(JSON.parse(JSON.stringify(old)), PARTS);
		expect(s.systemData).toEqual(old.systemData);
		expect(s.campaigns).toEqual(old.campaigns);
		expect(s.looseGames).toEqual(old.looseGames);
		expect(s.statblockStyle).toBe('compact');
		// Saved and read again: nothing moves a second time.
		const again = migrateSettings(JSON.parse(JSON.stringify(s)), PARTS);
		expect(again.dnd5eFight).toEqual(s.dnd5eFight);
		expect(again.systemData).toEqual(old.systemData);
	});

	it('once moved, the old copy is never read again (a fight that was ended stays ended)', () => {
		const s = migrateSettings(JSON.parse(JSON.stringify(saved231())), PARTS);
		s.dnd5eFight = null;
		s.dnd5eRollHeroes = true;
		const again = migrateSettings(JSON.parse(JSON.stringify(s)), PARTS);
		expect(again.dnd5eFight).toBeNull();
		expect(again.dnd5eRollHeroes).toBe(true);
	});

	it('back to 2.3 and up again: what the older release saved last wins', () => {
		const s = migrateSettings(JSON.parse(JSON.stringify(saved231())), PARTS);
		// The older release keeps the new fields as they were, writes its own version and keeps systemData.dnd5e up to date.
		const downgraded = { ...JSON.parse(JSON.stringify(s)), settingsVersion: 2, systemData: { dnd5e: { options: { rollMonsters: true } } } };
		const again = migrateSettings(downgraded, PARTS);
		expect(again.dnd5eFight).toBeNull();
		expect(again.dnd5eRollMonsters).toBe(true);
		expect(again.dnd5eRollHeroes).toBe(true);
	});

	it('a save with no 5e state at all (Nimble only, or before 5e) reads as the defaults', () => {
		const s = migrateSettings({ settingsVersion: 2, statblockStyle: 'book' }, PARTS);
		expect(s.dnd5eFight).toBeNull();
		expect(s.dnd5eRollMonsters).toBe(true);
		expect(s.systemData).toBeUndefined();
		const v1 = migrateSettings({ systemData: { dnd5e: { fight: fightInProgress() } } }, PARTS);
		expect(v1.dnd5eFight?.name).toBe('Goblin ambush');
	});

	it('damaged 5e data loads with the bad parts dropped', () => {
		const s = migrateSettings({ settingsVersion: 2, systemData: { dnd5e: { fight: { name: 'no id' }, options: { rollMonsters: 'yes', rollHeroes: false } } } }, PARTS);
		expect(s.dnd5eFight).toBeNull();
		expect(s.dnd5eRollMonsters).toBe(true);
		expect(s.dnd5eRollHeroes).toBe(false);
		const t = migrateSettings({ settingsVersion: 3, dnd5eFight: 'oops', dnd5eRollMonsters: 0, systemData: { dnd5e: 'x' } }, PARTS);
		expect(t.dnd5eFight).toBeNull();
		expect(t.dnd5eRollMonsters).toBe(true);
		const u = migrateSettings({ settingsVersion: 2, systemData: { dnd5e: { fight: fightInProgress(), options: null } } }, PARTS);
		expect(u.dnd5eFight?.round).toBe(2);
		expect(u.dnd5eRollHeroes).toBe(true);
	});
});
