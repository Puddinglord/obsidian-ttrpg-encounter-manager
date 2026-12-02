// Compendium (the old Bestiary tab)

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, resetEncounter, creatures, exact, card, CMP, cmpRows, cmpNames, cmpRow, cmpChips, openCompendiumTab, closeCompendiumTab } from '../lib/helpers.mjs';

test('compendium: search, role filter, add to the tracker', async (o) => {
	await resetEncounter(o);
	await openCompendiumTab(o);
	const input = o.page.locator(`${CMP} .nimble-cmpx-input`);
	assert.equal(await o.page.locator(`${CMP} .nimble-cmpx-seg.is-active`).getAttribute('data-segment'), 'adversaries', 'opens on Adversaries');
	const total = Number((await o.page.locator(`${CMP} .nimble-cmpx-count`).textContent()).match(/^(\d+) entries/)?.[1]);
	assert.ok(total >= 525, `count shows every monster (${total})`);
	// The detail pane shows a stat block with an action bar.
	assert.ok(await o.page.locator(`${CMP} .nimble-cmpx-detail .nimble-statblock .statblock-actions`).count());

	await input.fill('krogg');
	await o.waitFor(async () => (await cmpRows(o).count()) === 2, { timeout: 3000, what: 'search to narrow to the two Kroggs' });
	assert.deepEqual(await cmpNames(o), ['Krogg, Goblin King', 'Krogg, Goblin King (GM Guide)']);
	assert.match(await o.page.locator(`${CMP} .nimble-cmpx-count`).textContent(), new RegExp(`^2 of ${total} · best match$`));
	assert.equal(await o.page.locator(`${CMP} .nimble-cmpx-detail .monster-name`).textContent(), 'Krogg, Goblin King');

	// Role filter, typed: it becomes a chip once a space follows it.
	await input.fill('role:legendary ');
	await o.waitFor(async () => (await cmpChips(o)).length === 1, { timeout: 3000, what: 'the role chip' });
	assert.deepEqual(await cmpChips(o), [['Role', 'legendary']]);
	assert.equal(await input.inputValue(), '', 'the filter left the text box');
	await o.page.waitForTimeout(300); // the rest of the rows render in the background
	const legendary = await o.page.evaluate((CMP) => {
		const rows = [...document.querySelectorAll(`${CMP} .nimble-cmpx-row[data-id]`)];
		return {
			n: rows.length,
			allLegendary: rows.every(r => r.querySelector('.nimble-cmpx-row-badge.is-level')?.classList.contains('role-legendary')),
			count: document.querySelector(`${CMP} .nimble-cmpx-count`).textContent,
			groups: [...document.querySelectorAll(`${CMP} .nimble-cmpx-group`)].map(g => g.textContent),
		};
	}, CMP);
	assert.ok(legendary.n > 10 && legendary.n < total, `legendary filter shows ${legendary.n}`);
	assert.ok(legendary.allLegendary, 'every row is legendary');
	assert.equal(legendary.count, `${legendary.n} of ${total} · by level`);
	assert.ok(legendary.groups.length > 1 && legendary.groups.every(g => /^Level \d|^No level$/.test(g)), `grouped by level: ${legendary.groups}`);
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-bestiary.png') });

	// Add straight from a row, and two from the page.
	await cmpRow(o, 'Krogg, Goblin King').locator('.nimble-cmpx-row-btn').click();
	await o.page.locator(`${CMP} .nimble-cmpx-chip-x`).click();
	await input.fill('role:minion goblin minion');
	await o.waitFor(async () => (await o.page.locator(`${CMP} .nimble-cmpx-detail .monster-name`).textContent().catch(() => '')) === 'Goblin Minion', { timeout: 3000, what: 'Goblin Minion in the detail pane' });
	assert.deepEqual(await cmpChips(o), [['Role', 'minion']]);
	// Shift-click on the page's Add adds two (the menu's Add several… asks for any number).
	await o.page.locator(`${CMP} .nimble-cmpx-detail .statblock-action`, { hasText: exact('Add') }).click({ modifiers: ['Shift'] });
	await o.page.waitForTimeout(200);
	const list = await creatures(o);
	assert.deepEqual(list.map(c => [c.label, c.count]), [['Krogg, Goblin King-1', undefined], ['Goblin Minion', 2]]);
	assert.equal(list[0].max, 90);
	// Saved as Krogg, Goblin King-1; a lone monster shows without its number.
	assert.equal(await card(o, 'Krogg, Goblin King').count(), 1);

	// Enter adds the selected monster, Shift+Enter two.
	await o.page.locator(`${CMP} .nimble-cmpx-chip-x`).click();
	await input.fill('goblin boss');
	await o.waitFor(async () => (await o.page.locator(`${CMP} .nimble-cmpx-row.is-selected .nimble-cmpx-row-name > span:first-child`).textContent().catch(() => '')) === 'Goblin Boss', { timeout: 3000, what: 'Goblin Boss selected' });
	await o.page.keyboard.press('Shift+Enter');
	await o.waitFor(async () => (await creatures(o)).filter(c => c.label.startsWith('Goblin Boss')).length === 2, { what: 'two bosses from Shift+Enter' });

	await closeCompendiumTab(o);
});

test('compendium: typed filters become chips, Tab completes, Backspace edits, Alt+arrows switch tabs', async (o) => {
	await resetEncounter(o);
	await openCompendiumTab(o);
	const input = o.page.locator(`${CMP} .nimble-cmpx-input`);
	await input.click();
	await input.fill('');
	await o.page.keyboard.type('type:gob', { delay: 20 });
	const sug = o.page.locator(`${CMP} .nimble-cmpx-row.is-suggestion`);
	await o.waitFor(async () => /type:Goblins/.test(await sug.first().textContent().catch(() => '')), { timeout: 3000, what: 'type:Goblins suggested first' });
	assert.equal(await sug.first().locator('.nimble-cmpx-kbd').textContent(), 'Tab', 'the top suggestion shows its key');
	assert.ok(await sug.first().evaluate(el => el.classList.contains('is-selected')), 'a filter being typed selects its completion');
	await o.page.keyboard.press('Tab');
	await o.waitFor(async () => (await cmpChips(o)).length === 1, { timeout: 3000, what: 'the type chip' });
	assert.deepEqual(await cmpChips(o), [['Type', 'Goblins']]);
	assert.equal(await input.inputValue(), '');
	assert.equal(await o.page.evaluate(() => document.activeElement?.classList.contains('nimble-cmpx-input')), true, 'focus stays in the search box');

	// A finished filter (a space after it) turns into a chip too.
	await o.page.keyboard.type('level:1-3 ', { delay: 20 });
	await o.waitFor(async () => (await cmpChips(o)).length === 2, { timeout: 3000, what: 'the level chip' });
	assert.deepEqual(await cmpChips(o), [['Type', 'Goblins'], ['Level', '1-3']]);
	await o.page.waitForTimeout(300);
	const ids = await o.page.evaluate((CMP) => [...document.querySelectorAll(`${CMP} .nimble-cmpx-row[data-id]`)].map(r => r.dataset.id), CMP);
	assert.ok(ids.length >= 3, `some goblins of level 1-3: ${ids.length}`);
	const bad = await o.eval((app, plugin, ids) => {
		const lvl = (v) => { const s = String(v ?? ''); const f = s.match(/^(\d+)\/(\d+)$/); return f ? Number(f[1]) / Number(f[2]) : Number(s); };
		return ids.filter(id => {
			const e = plugin.runtime('nimble').index.all().find(x => `monster:${x.monster.bundledId || `vault:${x.filePath}#${x.name}`}` === id);
			if (!e) return true;
			const types = [e.monster.group, e.monster.type].filter(Boolean).join(' ');
			const l = lvl(e.monster.level);
			return !/goblin/i.test(types) || !(l >= 1 && l <= 3);
		});
	}, ids);
	assert.deepEqual(bad, [], 'every result is a Goblin of level 1-3');
	assert.match(await o.page.locator(`${CMP} .nimble-cmpx-count`).textContent(), new RegExp(`^${ids.length} of \\d+ · by level$`));

	// Backspace in the empty box reopens the last chip: it waits for its value again, with the value in the box to edit.
	await o.page.keyboard.press('Backspace');
	await o.waitFor(async () => (await cmpChips(o)).length === 1, { timeout: 3000, what: 'the level chip to reopen' });
	assert.equal(await o.page.locator(`${CMP} .nimble-cmpx-chip.is-pending`).count(), 1, 'the level chip waits for its value');
	assert.equal(await input.inputValue(), '1-3');
	// Clear the value; Backspace again cancels the waiting chip.
	await o.page.keyboard.press('ControlOrMeta+a');
	await o.page.keyboard.press('Delete');
	await o.page.keyboard.press('Backspace');
	await o.waitFor(async () => (await o.page.locator(`${CMP} .nimble-cmpx-chip.is-pending`).count()) === 0, { timeout: 3000, what: 'the waiting chip cancelled' });
	await o.page.waitForTimeout(150);

	// Alt+→ moves to the next tab (NPCs); Goblins mean nothing there, so the chip goes.
	await o.page.keyboard.press('Alt+ArrowRight');
	await o.waitFor(async () => (await o.page.locator(`${CMP} .nimble-cmpx-seg.is-active`).getAttribute('data-segment')) === 'npcs', { timeout: 3000, what: 'the NPCs tab' });
	assert.deepEqual(await cmpChips(o), [], 'type:Goblins dropped on NPCs');
	await o.page.keyboard.press('Alt+ArrowLeft');
	await o.waitFor(async () => (await o.page.locator(`${CMP} .nimble-cmpx-seg.is-active`).getAttribute('data-segment')) === 'adversaries', { timeout: 3000, what: 'back on Adversaries' });
	// Alt+digit jumps straight to a tab (5 is Spells).
	await o.page.keyboard.press('Alt+5');
	await o.waitFor(async () => (await o.page.locator(`${CMP} .nimble-cmpx-seg.is-active`).getAttribute('data-segment')) === 'spells', { timeout: 3000, what: 'the Spells tab' });
	await closeCompendiumTab(o);
});

test('compendium art: pick an image for an entry; it shows on the page and as the list icon, and follows a rename', async (o) => {
	await o.eval(async (app) => {
		const c = document.createElement('canvas'); c.width = 64; c.height = 48;
		const g = c.getContext('2d'); g.fillStyle = '#c0392b'; g.fillRect(0, 0, 64, 48);
		const blob = await new Promise(r => c.toBlob(r, 'image/png'));
		if (!app.vault.getAbstractFileByPath('flame-art.png')) await app.vault.createBinary('flame-art.png', await blob.arrayBuffer());
	});
	await o.eval((app, plugin) => plugin.runtime('nimble').openCompendium('spells', 'flame dart'));
	const D = '.nimble-compendium .nimble-cmpx-detail';
	await o.waitFor(async () => (await o.page.locator(`${D} .nimble-cmp-name`).first().textContent().catch(() => '')) === 'Flame Dart', { timeout: 4000, what: 'Flame Dart on the page' });
	assert.equal(await o.page.locator(`${D} .nimble-art-slot:not(.has-art)`).count(), 1, 'an empty art slot');
	await o.page.locator(`${D} .nimble-art-slot`).click();
	await o.page.locator('.menu-item', { hasText: 'Choose from vault' }).click();
	await o.page.keyboard.type('flame-art');
	await o.page.waitForTimeout(250);
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => (await o.page.locator(`${D} .nimble-art-slot.has-art img`).count()) === 1, { timeout: 3000, what: 'the art on the page' });
	assert.equal(await o.page.locator('.nimble-compendium .nimble-cmpx-row[data-id="spell:flamedart"] .nimble-cmpx-row-badge.has-art img').count(), 1, 'the art as the list icon');
	assert.equal(await o.eval((app, plugin) => plugin.settings.compendiumArt['spell:flamedart']), 'flame-art.png');
	await o.eval(async (app) => { await app.fileManager.renameFile(app.vault.getAbstractFileByPath('flame-art.png'), 'flame-art-moved.png'); });
	await o.waitFor(async () => (await o.eval((app, plugin) => plugin.settings.compendiumArt['spell:flamedart'])) === 'flame-art-moved.png', { timeout: 3000, what: 'the link to follow the rename' });
	// Remove it again so other tests see the plain icons.
	await o.page.locator(`${D} .nimble-art-slot`).click();
	await o.page.locator('.menu-item', { hasText: 'Remove art' }).click();
	await o.waitFor(async () => (await o.page.locator(`${D} .nimble-art-slot.has-art`).count()) === 0, { timeout: 3000, what: 'the art removed' });
	await o.eval((app) => app.workspace.getLeavesOfType('nimble-bestiary').forEach(l => l.detach()));
});

test('compendium: "lay on hands" finds the Oathsworn feature; the Classes tab shows a class by level', async (o) => {
	await resetEncounter(o);
	await openCompendiumTab(o);
	const input = o.page.locator(`${CMP} .nimble-cmpx-input`);
	await o.page.locator(`${CMP} .nimble-cmpx-seg[data-segment="features"]`).click();
	await input.fill('lay on hands');
	await o.waitFor(async () => (await cmpNames(o))[0] === 'Lay on Hands', { timeout: 3000, what: 'Lay on Hands first' });
	assert.match(await cmpRows(o).first().getAttribute('data-id'), /^feature:oathsworn:/);
	const detail = o.page.locator(`${CMP} .nimble-cmpx-detail`);
	await o.waitFor(async () => (await detail.locator('.nimble-cmp-name').first().textContent().catch(() => '')) === 'Lay on Hands', { timeout: 3000, what: 'the feature card' });
	assert.match(await detail.innerText(), /Oathsworn/);

	await o.page.locator(`${CMP} .nimble-cmpx-seg[data-segment="classes"]`).click();
	await input.fill('oathsworn');
	await o.waitFor(async () => (await cmpNames(o))[0] === 'Oathsworn', { timeout: 3000, what: 'Oathsworn first' });
	await o.waitFor(async () => (await detail.locator('.nimble-cmp-name').first().textContent().catch(() => '')) === 'Oathsworn', { timeout: 3000, what: 'the class page' });
	const levels = await detail.locator('.nimble-cmp-levels .nimble-cmp-level-badge').allTextContents();
	assert.ok(levels.length >= 10 && levels[0] === '1', `levels listed in order: ${levels}`);
	assert.match(await detail.innerText(), /Lay on Hands/);
	await closeCompendiumTab(o);
});
