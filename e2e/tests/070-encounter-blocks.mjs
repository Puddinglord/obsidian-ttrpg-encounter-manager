// Encounter chips and blocks, several encounters, the encounter saved to disk.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, T, PARTY, resetEncounter, creatures, encounter } from '../lib/helpers.mjs';

test('encounter chips: make a monster tougher from its count', async (o) => {
	await resetEncounter(o, { party: PARTY });
	await o.eval(async (app) => {
		const old = app.vault.getAbstractFileByPath('Shift.md'); if (old) await app.vault.delete(old);
		await app.vault.create('Shift.md', '```nimble-encounter\nname: Pack\nmonsters:\n- 2 Wolf\n```\n');
	});
	await o.openFile('Shift.md', 'preview');
	const block = o.page.locator(`${R} .nimble-encounter-block`);
	await block.waitFor();
	const before = await block.locator('.nimble-difficulty').textContent();
	assert.equal(await block.locator('.encounter-count-n').first().evaluate(e => getComputedStyle(e.closest('.encounter-chip')).width), await block.locator('.encounter-count-n').first().evaluate(e => { e.closest('.encounter-chip').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); return getComputedStyle(e.closest('.encounter-chip')).width; }), 'chip keeps its size on hover');
	await block.locator('.encounter-count').first().click();
	await o.page.locator('.encounter-count-editor .ece-shift-btn', { hasText: 'Tougher' }).click();
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => /- 2 Wolf \+1/.test(await o.eval((app) => app.vault.adapter.read('Shift.md'))), { what: 'the shift to be saved' });
	await o.waitFor(async () => (await block.locator('.encounter-shift.is-up').count()) === 1, { what: 'the +1 badge' });
	assert.notEqual(await block.locator('.nimble-difficulty').textContent(), before, 'rating follows the shift');
	await o.eval(async (app) => { const f = app.vault.getAbstractFileByPath('Shift.md'); if (f) await app.vault.delete(f); });
});

test('encounter block: steppers, balance suggestions, party from the block and /party', async (o) => {
	await resetEncounter(o);
	await o.eval(async (app, plugin) => {
		plugin.settings.party = ['A', 'B', 'C', 'D'].map((n, i) => ({ id: 'p' + i, name: n, level: 2, maxHp: 20, maxWounds: 6 }));
		const old = app.vault.getAbstractFileByPath('Balance.md');
		if (old) await app.vault.delete(old);
		await app.vault.create('Balance.md', "```nimble-encounter\nname: Klarg's Cave\nmonsters:\n- Krogg, Goblin King\n- 1 Wolf\n- 3 Goblin Minion\n```\n");
	});
	await o.openFile('Balance.md');
	const block = o.page.locator(`${R} .nimble-encounter-block`);
	const read = () => o.eval((app) => app.vault.adapter.read('Balance.md'));
	assert.match(await block.locator('.nimble-difficulty').textContent(), /^Very Deadly$/);

	// Count and name share one vertical centre.
	const centres = await o.page.evaluate((R) => [...document.querySelectorAll(`${R} .encounter-chip`)].map(ch => {
		const a = ch.querySelector('.encounter-count-n').getBoundingClientRect();
		const b = ch.querySelector('.nimble-inline-name').getBoundingClientRect();
		return Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2);
	}), R);
	assert.ok(centres.every(d => d < 1), `misaligned chips: ${centres}`);

	// Count editor: click the Wolf's count, +, close: the block says "2 Wolf".
	const wolf = block.locator('.encounter-chip', { hasText: 'Wolf' });
	await wolf.locator('.encounter-count').click();
	await o.page.locator('.encounter-count-editor [aria-label="One more"]').click();
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => /- 2 Wolf/.test(await read()), { what: 'the count editor to write 2 Wolf' });

	// Balance: the difficulty chip offers small edits; pick one that lands on Hard.
	await o.page.locator(`${R} .nimble-encounter-block .nimble-difficulty`).click();
	const option = o.page.locator('.nimble-popover .balance-option').first();
	await option.waitFor();
	assert.match(await option.textContent(), /Hard/);
	await option.click();
	await o.waitFor(async () => /Hard/.test(await o.page.locator(`${R} .nimble-encounter-block .nimble-difficulty`).textContent()), { what: 'the block to re-rate as Hard' });
	assert.match(await read(), /Krogg, Goblin King/); // the boss stays

	// Party: the "4 heroes, level 2" line opens the party editor; Level up raises everyone.
	await o.page.locator(`${R} .nimble-encounter-block .encounter-party-link`).click();
	await o.page.locator('.modal .nimble-party-table').waitFor();
	await o.page.locator('.modal button', { hasText: 'Level up' }).click();
	assert.deepEqual(await o.eval((app, plugin) => plugin.settings.party.map(h => h.level)), [3, 3, 3, 3]);
	await o.page.keyboard.press('Escape');

	// /party opens it from any note.
	await o.openFile('Balance.md', 'source');
	await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: ed.lastLine(), ch: 0 }); ed.focus(); });
	await o.page.keyboard.type('/party', { delay: 20 });
	await o.page.locator('.suggestion-container .nimble-slash-item', { hasText: '/party' }).first().waitFor();
	await o.page.keyboard.press('Enter');
	await o.page.locator('.modal .nimble-party-table').waitFor();
	await o.page.keyboard.press('Escape');
	await o.eval((app, plugin) => { plugin.settings.party = []; });
});

test('multiple encounters: create and switch', async (o) => {
	await resetEncounter(o);
	await o.eval((app, plugin) => {
		plugin.settings.multipleEncounters = true;
		plugin.settings.encounters = [];
		plugin.settings.activeEncounterId = null;
		plugin.runtime('nimble').encounters.trigger('changed');
	});
	assert.match(await o.page.locator(`${T} .empty-message`).textContent(), /Create or select an encounter/);
	await o.page.locator(`${T} .encounter-picker [aria-label="New encounter"]`).click();
	assert.equal((await encounter(o)).name, 'Encounter 1');
	// Rename by clicking the title.
	await o.page.locator(`${T} .encounter-title`).click();
	await o.page.keyboard.press('Meta+A');
	await o.page.keyboard.type('Ambush');
	await o.page.keyboard.press('Enter');
	assert.equal((await encounter(o)).name, 'Ambush');
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin').monster));
	await o.page.locator(`${T} .encounter-picker [aria-label="New encounter"]`).click();
	assert.equal((await encounter(o)).name, 'Encounter 2');
	assert.equal((await creatures(o)).length, 0);
	const ambushId = await o.eval((app, plugin) => plugin.settings.encounters.find(e => e.name === 'Ambush').id);
	await o.page.locator(`${T} .encounter-select`).selectOption(ambushId);
	assert.deepEqual((await creatures(o)).map(c => c.label), ['Goblin-1']);
	assert.equal(await o.page.locator(`${T} .encounter-title`).textContent(), 'Ambush');
	await resetEncounter(o);
});

test('encounter state is saved to disk', async (o) => {
	await resetEncounter(o);
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin').monster));
	await o.eval((app, plugin) => plugin.runtime('nimble').encounters.addCondition(plugin.runtime('nimble').encounters.active.id, plugin.runtime('nimble').encounters.active.creatures[0].id, 'Dazed', { rounds: 2 }));
	await o.page.waitForTimeout(300);
	const saved = await o.eval((app, plugin) => plugin.loadData());
	assert.equal(saved.encounters[0].creatures[0].label, 'Goblin-1');
	assert.deepEqual(saved.encounters[0].creatures[0].conditions, [{ name: 'Dazed', rounds: 2 }]);
});

// ---------------------------------------------------------------------------
// Encounter blocks

test('nimble-encounter block: difficulty chip, Run loads it with the party', async (o) => {
	await resetEncounter(o, { party: PARTY });
	await o.openFile('Encounters.md');
	await o.eval((app, plugin) => plugin.rerenderNotes());
	const block = o.page.locator(`${R} .nimble-encounter-block`);
	await block.waitFor({ timeout: 5000 });
	assert.equal(await block.locator('.encounter-block-name').textContent(), 'Throne room');
	// Two level-2 heroes: budget 4. Krogg is worth 2×2, four minions 4×1 → 200%.
	assert.equal(await block.locator('.nimble-difficulty').textContent(), 'Very Deadly');
	assert.ok(await block.locator('.nimble-difficulty.diff-very-deadly').count());
	assert.deepEqual(await block.locator('.encounter-chip').evaluateAll(els => els.map(e => `${e.querySelector('.encounter-count-n').textContent} ${e.querySelector('.nimble-inline-found .nimble-inline-name')?.textContent}`)),
		['1× Krogg, Goblin King', '4× Goblin Minion']);
	assert.match(await block.locator('.encounter-block-meta').textContent(), /2 heroes, level 2/);
	assert.equal(await block.locator('.encounter-block-notes').textContent(), 'Krogg bellows from his throne.');
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-encounter-block.png') });

	await block.locator('.encounter-block-actions button', { hasText: 'Run' }).click();
	await o.page.waitForTimeout(300);
	const enc = await encounter(o);
	assert.equal(enc.name, 'Throne room');
	assert.equal(enc.sourcePath, 'Encounters.md');
	assert.deepEqual((await creatures(o)).map(c => [c.label, c.side, c.count]), [
		['Aria', 'hero', undefined], ['Bram', 'hero', undefined], ['Krogg, Goblin King-1', 'monster', undefined], ['Goblin Minion', 'monster', 4],
	]);
	assert.equal(await o.page.locator(`${T} .encounter-title`).textContent(), 'Throne room');
	assert.equal(await o.page.locator(`${T} .creature-item`).count(), 4);

	// "Add to current" appends the monsters to what's already there.
	await block.locator('.encounter-block-actions button', { hasText: 'Add to current' }).click();
	await o.page.waitForTimeout(200);
	const after = await creatures(o);
	assert.deepEqual(after.map(c => c.label), ['Aria', 'Bram', 'Krogg, Goblin King-1', 'Goblin Minion', 'Krogg, Goblin King-2']);
	assert.equal(after.find(c => c.label === 'Goblin Minion').count, 8);
});

test('nimble-encounter block without a party rates against the default party', async (o) => {
	await resetEncounter(o);
	await o.openFile('Encounters.md');
	await o.eval((app, plugin) => plugin.rerenderNotes());
	await o.page.waitForTimeout(300);
	const block = o.page.locator(`${R} .nimble-encounter-block`);
	assert.match(await block.locator('.encounter-block-meta').textContent(), /4 level-1 heroes \(no party set\)/);
	await block.locator('.encounter-block-actions button', { hasText: 'Run' }).click();
	await o.page.waitForTimeout(300);
	assert.deepEqual((await creatures(o)).map(c => c.label), ['Krogg, Goblin King-1', 'Goblin Minion']);
});
