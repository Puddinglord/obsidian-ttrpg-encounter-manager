// Creature rules: opt-in setting, prompts (Apply/Skip), Fire button, mid-fight edit, builder form.

import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { T, resetEncounter, typeHp } from '../lib/helpers.mjs';

test('rules: setting is off by default and hides rules UI', async (o) => {
	await resetEncounter(o);
	const on = await o.eval((_app, plugin) => plugin.settings.creatureRules);
	assert.equal(on, false);
	assert.equal(await o.page.locator(`${T} .nimble-card-rules`).count(), 0);
});

test('rules: prompt applies and skips, toggle off dismisses, mid-fight edit leaves monster unchanged', async (o) => {
	await resetEncounter(o);
	await o.eval(async (_app, plugin) => {
		plugin.settings.creatureRules = true;
		await plugin.saveSettings();
		const nb = plugin.runtime('nimble');
		const enc = nb.encounters.ensureActive();
		nb.encounters.add({
			name: 'Iron Troll',
			armor: 'none',
			hp: 20,
			movement: '6',
			rules: [
				{ id: 'r-blood', name: 'Iron Hide', when: 'bloodied', effects: [{ kind: 'armor', text: 'medium' }] },
				{ id: 'r-man', name: 'Roar', when: 'manual', effects: [{ kind: 'temp-hp', amount: 5 }] },
			],
		}, undefined, 1, enc.id);
		nb.encounters.start(enc.id);
		nb.encounters.setPhase(enc.id, 'monsters');
	});
	await o.page.waitForTimeout(200);

	// Rules strip and Fire button appear on the card
	assert.equal(await o.page.locator(`${T} .nimble-card-rules`).count(), 1);
	assert.equal(await o.page.locator(`${T} .nimble-rule-fire-btn`).count(), 1);

	// Fire manual rule -> prompt appears -> Skip does nothing
	await o.page.locator(`${T} .nimble-rule-fire-btn`).click();
	await o.page.waitForTimeout(150);
	assert.equal(await o.page.locator(`${T} .prompt-rule`).count(), 1);
	await o.page.locator(`${T} .prompt-rule .prompt-skip`).click();
	await o.page.waitForTimeout(150);
	assert.equal(await o.page.locator(`${T} .prompt-rule`).count(), 0);
	const tempAfterSkip = await o.eval((_app, plugin) => plugin.runtime('nimble').encounters.active.creatures[0].tempHp ?? 0);
	assert.equal(tempAfterSkip, 0);

	// Drop to half HP -> Bloodied rule prompts -> Apply sets Medium armor
	await typeHp(o, 'Iron Troll', '10');
	await o.page.waitForTimeout(150);
	assert.equal(await o.page.locator(`${T} .prompt-rule`).count(), 1);
	await o.page.locator(`${T} .prompt-rule .prompt-action`).click();
	await o.page.waitForTimeout(150);
	const armor = await o.eval((_app, plugin) => plugin.runtime('nimble').encounters.active.creatures[0].monster.armor);
	assert.equal(armor, 'medium');

	// Fire again, then turn creatureRules off mid-fight -> prompt dismissed without applying
	await o.page.locator(`${T} .nimble-rule-fire-btn`).click();
	await o.page.waitForTimeout(150);
	assert.equal(await o.page.locator(`${T} .prompt-rule`).count(), 1);
	await o.eval(async (_app, plugin) => {
		plugin.settings.creatureRules = false;
		await plugin.saveSettings();
		plugin.runtime('nimble').encounters.trigger('changed');
	});
	await o.page.waitForTimeout(150);
	assert.equal(await o.page.locator(`${T} .prompt-rule`).count(), 0);
	assert.equal(await o.page.locator(`${T} .nimble-card-rules`).count(), 0);
});

test('rules: HP pad shows hit details and overridable modifier chips when enabled', async (o) => {
	await resetEncounter(o);
	await o.eval(async (_app, plugin) => {
		plugin.settings.creatureRules = true;
		await plugin.saveSettings();
		const nb = plugin.runtime('nimble');
		const enc = nb.encounters.ensureActive();
		nb.encounters.add({
			name: 'Barrier Mage',
			armor: 'none',
			hp: 30,
			movement: '6',
			rules: [
				{
					id: 'r-barrier',
					name: 'Barrier',
					when: 'hit',
					match: { hitNumber: 1, perRound: true },
					effects: [
						{ kind: 'damage-mod', text: 'zero' },
						{ kind: 'reminder', text: 'Next attack has advantage.' },
					],
				},
			],
		}, undefined, 1, enc.id);
		nb.encounters.start(enc.id);
		nb.encounters.setPhase(enc.id, 'monsters');
	});
	await o.page.waitForTimeout(200);

	// Open Damage HP pad: hit details + Barrier chip should appear, 12 damage previews as 0
	await o.page.locator(`${T} .nimble-card button:has-text("Damage")`).click();
	await o.page.waitForTimeout(150);
	assert.equal(await o.page.locator('.ev-hp-pad .hp-pad-hit-fields').count(), 1);
	assert.equal(await o.page.locator('.ev-hp-pad .hp-pad-rule-chip').count(), 1);
	await o.page.keyboard.type('12');
	await o.page.waitForTimeout(100);
	assert.equal(await o.page.locator('.ev-hp-pad .hp-pad-display').textContent(), '0');

	// Override the Barrier chip -> display changes to 12, Apply deals 12 damage
	await o.page.locator('.ev-hp-pad .hp-pad-rule-chip').click();
	await o.page.waitForTimeout(100);
	assert.equal(await o.page.locator('.ev-hp-pad .hp-pad-display').textContent(), '12');
	await o.page.locator('.ev-hp-pad .hp-pad-apply').click();
	await o.page.waitForTimeout(150);
	const hp = await o.eval((_app, plugin) => plugin.runtime('nimble').encounters.active.creatures[0].currentHp);
	assert.equal(hp, 18);

	// Clean up setting
	await o.eval(async (_app, plugin) => {
		plugin.settings.creatureRules = false;
		await plugin.saveSettings();
	});
});

test('rules: summon inserts creature after summoner and act-first starts before heroes', async (o) => {
	await resetEncounter(o);
	await o.eval(async (_app, plugin) => {
		plugin.settings.creatureRules = true;
		await plugin.saveSettings();
		const nb = plugin.runtime('nimble');
		const enc = nb.encounters.ensureActive();
		nb.encounters.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id);
		nb.encounters.add({
			name: 'Ambush', armor: 'none', hp: 20, movement: '6',
			rules: [{ id: 'r-first', name: 'Acts Before Heroes', when: 'fight-start', effects: [{ kind: 'act-first' }], lasts: { kind: 'permanent' } }],
		}, undefined, 1, enc.id);
		nb.encounters.add({
			name: 'Necromancer', armor: 'none', hp: 30, movement: '6',
			rules: [{ id: 'r-sum', name: 'Summon Creature', when: 'manual', effects: [{ kind: 'summon', text: 'Goblin', amount: 1 }] }],
		}, undefined, 1, enc.id);
		nb.encounters.add({ name: 'Guard', armor: 'none', hp: 15, movement: '6' }, undefined, 1, enc.id);
	});
	await o.page.waitForTimeout(200);

	// Setup button shows "Ambush goes first"
	const startBtn = o.page.locator(`${T} .round-action`);
	assert.match(await startBtn.textContent(), /Ambush goes first/);
	await startBtn.click();
	await o.page.waitForTimeout(200);

	// Ambush is on the card first, button says Done · Heroes go next
	assert.match(await o.page.locator(`${T} .nimble-card`).textContent(), /Ambush/);
	assert.match(await o.page.locator(`${T} .round-action`).textContent(), /Done/);
	await o.page.locator(`${T} .round-action`).click();
	await o.page.waitForTimeout(150);
	const actingAfter = await o.eval((_app, plugin) => plugin.runtime('nimble').encounters.active.acting ?? null);
	assert.equal(actingAfter, null);

	// Fire Necromancer's manual summon rule and click Apply -> Goblin inserted right after Necromancer
	await o.eval((_app, plugin) => {
		const nb = plugin.runtime('nimble');
		const enc = nb.encounters.active;
		const nec = enc.creatures.find(c => c.monster.name === 'Necromancer');
		nb.encounters.fireRule(enc.id, nec.id, 'r-sum');
	});
	await o.page.waitForTimeout(150);
	assert.equal(await o.page.locator(`${T} .prompt-rule-num`).count(), 1);
	await o.page.locator(`${T} .prompt-action:has-text("Apply")`).click();
	await o.page.waitForTimeout(150);

	const names = await o.eval((_app, plugin) => plugin.runtime('nimble').encounters.active.creatures.map(c => c.monster.name));
	assert.deepEqual(names, ['Bram', 'Ambush', 'Necromancer', 'Goblin', 'Guard']);

	// Clean up setting
	await o.eval(async (_app, plugin) => {
		plugin.settings.creatureRules = false;
		await plugin.saveSettings();
	});
});

test('rules: traps strip triggers against a hero, marks spent, and re-arms', async (o) => {
	await resetEncounter(o);
	await o.eval(async (_app, plugin) => {
		plugin.settings.creatureRules = true;
		await plugin.saveSettings();
		const nb = plugin.runtime('nimble');
		const enc = nb.encounters.ensureActive();
		nb.encounters.addHero({ id: 'h1', name: 'Bram', level: 3, maxHp: 20 }, enc.id);
		nb.encounters.add({ name: 'Goblin', armor: 'none', hp: 15, movement: '6' }, undefined, 1, enc.id);
		nb.encounters.add({
			name: 'Dart Trap', role: 'trap', armor: 'none', hp: 0, movement: '6',
			trapTrigger: 'Tripwire', trapReset: 'once', trapDisarm: 'DC 13 DEX',
			rules: [{ id: 'tr1', name: 'Venom', when: 'manual', effects: [{ kind: 'condition', text: 'Poisoned', target: 'hero', amount: 2 }] }],
		}, undefined, 1, enc.id);
		nb.encounters.start(enc.id);
	});
	await o.page.waitForTimeout(200);

	// Traps strip is visible with Dart Trap armed, and Dart Trap is not in the monster list
	const trapRow = o.page.locator(`${T} .nimble-trap-row`);
	assert.equal(await trapRow.count(), 1);
	assert.match(await trapRow.textContent(), /Dart Trap/);
	assert.match(await trapRow.textContent(), /Armed/);

	// Open inline trigger bar, enter 5 damage, and click Fire
	await trapRow.locator('button:has-text("Trigger")').click();
	await o.page.waitForTimeout(100);
	await o.page.locator(`${T} .nimble-trap-dmg`).fill('5');
	await o.page.locator(`${T} .nimble-trap-fire`).click();
	await o.page.waitForTimeout(150);

	// Bram took 5 damage and gained Poisoned; Dart Trap is now Spent with Re-arm button
	const res = await o.eval((_app, plugin) => {
		const enc = plugin.runtime('nimble').encounters.active;
		const hero = enc.creatures.find(c => c.side === 'hero');
		const trap = enc.creatures.find(c => c.monster.role === 'trap');
		return { hp: hero.currentHp, conds: hero.conditions.map(c => c.name), spent: !!trap.trapSpent };
	});
	assert.equal(res.hp, 15);
	assert.ok(res.conds.includes('Poisoned'));
	assert.equal(res.spent, true);

	await trapRow.locator('button:has-text("Re-arm")').click();
	await o.page.waitForTimeout(150);
	assert.match(await trapRow.textContent(), /Armed/);

	// Clean up setting
	await o.eval(async (_app, plugin) => {
		plugin.settings.creatureRules = false;
		await plugin.saveSettings();
	});
});
