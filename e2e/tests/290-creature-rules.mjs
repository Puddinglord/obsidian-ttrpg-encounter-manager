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
