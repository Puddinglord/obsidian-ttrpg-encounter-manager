// Dice + settings

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, T, PARTY, resetEncounter, creatures, notices, card, typeHp } from '../lib/helpers.mjs';

test('clicking dice rolls them into a notice and the roll log', async (o) => {
	await resetEncounter(o);
	await o.openFile('Bestiary/Goblin Boss.md');
	const dice = o.page.locator(`${R} .ev-dice-roll.is-clickable`, { hasText: '1d6+2' });
	assert.equal(await dice.count(), 1);
	await dice.click();
	await o.page.waitForTimeout(200);
	const log = await o.eval((app, plugin) => plugin.settings.rollLog);
	assert.equal(log.length, 1);
	assert.equal(log[0].label, 'Goblin Boss: Scimitar');
	assert.equal(log[0].expression, '1d6+2');
	assert.ok(log[0].total >= 3 && log[0].total <= 8 || log[0].outcome, `total ${log[0].total}`);
	assert.ok((await notices(o)).some(n => n.includes('Goblin Boss: Scimitar')));
	assert.equal(await o.page.locator(`${T} .roll-log-entry`).count(), 1);
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-dice.png') });
});

test('nimble attack rolls: 1 misses, max crits and explodes, saves stay plain', async (o) => {
	await resetEncounter(o);
	await o.openFile('Bestiary/Goblin Boss.md');
	// Force the dice: Math.random -> faces in order. 1d6+2 primary 1 = miss.
	const rollWith = async (faces, text) => {
		await o.page.evaluate((faces) => {
			const queue = [...faces];
			window.__realRandom = window.__realRandom || Math.random;
			Math.random = () => queue.length ? (queue.shift() - 1) / 6 + 1e-9 : window.__realRandom();
		}, faces);
		await o.page.locator(`${R} .ev-dice-roll.is-clickable`, { hasText: text }).first().click();
		await o.page.evaluate(() => { Math.random = window.__realRandom; });
		return (await o.eval((app, plugin) => plugin.settings.rollLog[0]));
	};
	let r = await rollWith([1], '1d6+2');
	assert.equal(r.outcome, 'miss');
	assert.equal(r.total, 0);
	assert.ok((await notices(o)).some(n => n.includes('MISS')));

	r = await rollWith([6, 6, 3], '1d6+2');
	assert.equal(r.outcome, 'crit');
	assert.equal(r.total, 6 + 6 + 3 + 2);
	assert.match(await o.page.locator(`${T} .roll-log-entry`).first().locator('.roll-log-total').textContent(), /17 CRIT/);

	// Fire Breath calls for a save: plain sum, a 1 is not a miss.
	await o.openFile('Bestiary/Young Dragon.md');
	await o.page.evaluate(() => {
		window.__realRandom = window.__realRandom || Math.random;
		Math.random = () => 0; // every die rolls 1
	});
	await o.page.locator(`${R} .ev-dice-roll.is-clickable`, { hasText: '10d6' }).click();
	await o.page.evaluate(() => { Math.random = window.__realRandom; });
	r = await o.eval((app, plugin) => plugin.settings.rollLog[0]);
	assert.equal(r.outcome, undefined);
	assert.equal(r.total, 10);

	// Turning the setting off makes attack dice plain too.
	await o.eval((app, plugin) => { plugin.settings.nimbleAttackRolls = false; });
	try {
		await o.openFile('Bestiary/Goblin Boss.md');
		r = await rollWith([1], '1d6+2');
		assert.equal(r.outcome, undefined);
		assert.equal(r.total, 3);
	} finally {
		await o.eval((app, plugin) => { plugin.settings.nimbleAttackRolls = true; });
	}
});

test('stat blocks indented under a list item are indexed', async (o) => {
	await o.openFile('Camp.md');
	await o.waitFor(() => o.page.evaluate((R) => !!document.querySelector(`${R} .ev-inline-found`), R), { timeout: 5000, what: 'Camp Guard ref to resolve' });
	assert.equal(await o.eval((app, plugin) => plugin.runtime('nimble').index.get('Camp Guard')?.monster.hp), 14);
});

test('cancelling HP entry does not swallow the next click', async (o) => {
	await resetEncounter(o);
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin').monster, undefined, 2));
	await card(o, 'Goblin-1').locator('.hp-display').click();
	assert.equal(await o.page.locator('.ev-hp-pad').count(), 1);
	// Click straight from one HP box to the next one.
	await typeHp(o, 'Goblin-2', '5');
	const list = await creatures(o);
	assert.equal(list[1].hp, 7);
	assert.equal(list[0].hp, 12);
	assert.equal(await card(o, 'Goblin-1').locator('.hp-display').textContent(), '12/12');
});

test('adding reveals the tracker even when the sidebar is collapsed', async (o) => {
	await o.eval((app) => {
		app.workspace.getLeavesOfType('nimble-encounter-tracker').forEach(l => l.detach());
		app.workspace.rightSplit.collapse();
	});
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin').monster));
	await o.page.waitForTimeout(300);
	assert.ok(await o.eval((app) => {
		const leaf = app.workspace.getLeavesOfType('nimble-encounter-tracker')[0];
		return !!leaf && leaf.view.containerEl.isShown() && !app.workspace.rightSplit.collapsed;
	}));
});

test('tracker: the ribbon opens it as a page in a tab; its menu opens it in a tab or the sidebar', async (o) => {
	const p = o.page;
	const TYPE = 'nimble-encounter-tracker';
	// Where each open tracker is: 'tab' (the main area) or 'side'.
	const where = () => o.eval((app, _p, TYPE) => app.workspace.getLeavesOfType(TYPE).map(l => [app.workspace.leftSplit, app.workspace.rightSplit].includes(l.getRoot()) ? 'side' : 'tab').sort(), TYPE);
	const TAB = `.workspace-split.mod-root .workspace-leaf-content[data-type="${TYPE}"]`;
	const SIDE = `.mod-right-split .workspace-leaf-content[data-type="${TYPE}"]`;
	const menuItems = async (root) => { await p.locator(`${root} .tracker-more`).click(); const items = await p.locator('.menu .menu-item-title').allInnerTexts(); return items; };
	try {
		await o.eval((app, _p, TYPE) => app.workspace.getLeavesOfType(TYPE).forEach(l => l.detach()), TYPE);
		// The ribbon: a page in the main area.
		await p.locator('.side-dock-ribbon-action[aria-label="Encounter tracker"]').click();
		await p.locator(TAB).waitFor();
		assert.deepEqual(await where(), ['tab']);
		assert.equal(await o.eval((app) => app.workspace.getActiveViewOfType ? app.workspace.activeLeaf?.view.getViewType() : null), TYPE, 'the tab is in front');
		// Its menu offers the sidebar; that opens a second tracker beside your notes, showing the same fight.
		const tabItems = await menuItems(TAB);
		assert.ok(tabItems.includes('Open in the sidebar') && !tabItems.includes('Open in a tab'), `the tab's menu: ${tabItems.join(', ')}`);
		await p.locator('.menu .menu-item', { hasText: 'Open in the sidebar' }).click();
		await p.locator(SIDE).waitFor();
		assert.deepEqual(await where(), ['side', 'tab']);
		// The sidebar's menu offers a tab, and goes back to the one that's open rather than making another; so does the ribbon.
		const sideItems = await menuItems(SIDE);
		assert.ok(sideItems.includes('Open in a tab') && !sideItems.includes('Open in the sidebar'), `the sidebar's menu: ${sideItems.join(', ')}`);
		await p.locator('.menu .menu-item', { hasText: 'Open in a tab' }).click();
		await p.waitForTimeout(300);
		assert.deepEqual(await where(), ['side', 'tab'], 'no second tab');
		await p.locator('.side-dock-ribbon-action[aria-label="Encounter tracker"]').click();
		await p.waitForTimeout(300);
		assert.deepEqual(await where(), ['side', 'tab'], 'the ribbon brings back the tab');
		assert.equal(await o.eval((app, _p, TYPE) => app.workspace.getLeavesOfType(TYPE).find(l => l.getRoot() === app.workspace.rootSplit) === app.workspace.activeLeaf, TYPE), true);
		// The page draws the tracker at the main area's width.
		assert.ok(await p.locator(`${TAB} .tracker-more`).isVisible());
		assert.ok((await p.locator(TAB).boundingBox()).width > 600, 'a page, not a sidebar');
	} finally {
		// Leave one tracker, in the sidebar, as the other tests expect.
		await o.eval((app, _p, TYPE) => app.workspace.getLeavesOfType(TYPE).filter(l => l.getRoot() === app.workspace.rootSplit).forEach(l => l.detach()), TYPE);
		await o.eval((app, plugin) => plugin.openTracker('side'));
	}
});

test('compact style and dice toggle apply to open notes', async (o) => {
	await o.openFile('Bestiary/Goblin.md');
	await o.eval(async (app, plugin) => { plugin.settings.statblockStyle = 'compact'; plugin.settings.clickableDice = false; plugin.rerenderNotes(); });
	await o.page.waitForTimeout(400);
	assert.equal(await o.page.locator(`${R} .ev-stat-block.is-compact`).count(), 1);
	assert.equal(await o.page.locator(`${R} .ev-dice-roll.is-clickable`).count(), 0);
	await o.eval(async (app, plugin) => { plugin.settings.statblockStyle = 'book'; plugin.settings.clickableDice = true; plugin.rerenderNotes(); });
	await o.page.waitForTimeout(400);
	assert.equal(await o.page.locator(`${R} .ev-stat-block.is-compact`).count(), 0);
	assert.ok(await o.page.locator(`${R} .ev-dice-roll.is-clickable`).count() > 0);
});

test('dice toggle: Nimble cards and homebrew blocks only roll with Clickable dice on, by mouse or keyboard', async (o) => {
	const path = 'Dice Toggle Spell.md';
	await o.eval(async (app, _p, path) => {
		await app.vault.create(path, '# Ember Lash\n\n```nimble-spell\nname: Ember Lash\nschool: Fire\ntier: 1\ntext: Deals 2d6 fire damage.\n```\n');
		await app.workspace.getLeaf(false).openFile(app.vault.getFileByPath(path));
	}, path);
	const block = `${R} .block-language-nimble-spell`;
	const dice = o.page.locator(`${block} .ev-dice-roll`, { hasText: '2d6' }).first();
	try {
		await o.eval((app, plugin) => { plugin.settings.rollLog = []; });
		await dice.waitFor();
		assert.equal(await dice.getAttribute('role'), 'button');
		assert.equal(await dice.getAttribute('tabindex'), '0');
		await dice.focus();
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(200);
		assert.equal((await o.eval((app, plugin) => plugin.settings.rollLog)).length, 1, 'Enter rolls a card\'s dice');

		await o.eval(async (app, plugin) => { plugin.settings.clickableDice = false; plugin.settings.rollLog = []; plugin.rerenderNotes(); });
		await o.page.waitForTimeout(400);
		assert.equal(await o.page.locator(`${block} .is-clickable, ${block} [role="button"][aria-label^="Roll"]`).count(), 0, 'no clickable dice with the setting off');
		await o.page.locator(block).getByText('2d6').first().click();
		await o.page.waitForTimeout(200);
		assert.equal((await o.eval((app, plugin) => plugin.settings.rollLog)).length, 0, 'a click on the dice rolls nothing');
	} finally {
		await o.eval(async (app, plugin, path) => {
			plugin.settings.clickableDice = true;
			plugin.settings.rollLog = [];
			const f = app.vault.getFileByPath(path);
			if (f) await app.vault.delete(f);
		}, path);
	}
});

test('settings tab: party editor, toggles and attribution', async (o) => {
	await resetEncounter(o, { party: PARTY });
	await o.eval((app) => { app.setting.open(); app.setting.openTabById('nimble-gm'); });
	const C = '.vertical-tab-content';
	// Obsidian 1.13+ opens settings in a window of their own.
	const sp = await o.waitFor(async () => {
		for (const pg of o.browser.contexts().flatMap(c => c.pages())) {
			if (await pg.locator(`${C} .ev-notice`).count().catch(() => 0)) return pg;
		}
	}, { timeout: 5000, what: 'the settings tab' });
	try {
		const names = await sp.locator(`${C} .setting-item-name`).allTextContents();
		for (const n of ['Include the Nimble bestiary', 'Slash commands', 'Party', 'Stat block style', 'Clickable dice', 'Nimble attack rolls', 'Multiple encounters',
			'Apply monster armor automatically', 'Minion overkill', 'Custom conditions']) assert.ok(names.includes(n), `missing setting ${n}`);
		// The shared settings come first, then each game's own sections (from the game, not the plugin).
		const at = (n) => names.indexOf(n);
		assert.ok(at('Keep the screen on during combat') < at('Include the Nimble bestiary'), `order: ${names.join(' | ')}`);
		assert.ok(at('Minion overkill') < at('Custom conditions'), `order: ${names.join(' | ')}`);

		// Attribution and the link to buy the books.
		const notice = sp.locator(`${C} .ev-notice`).first();
		assert.match(await notice.textContent(), /Nimble 3rd Party Creator License/);
		const link = notice.locator('a', { hasText: 'nimbleRPG.com' });
		assert.equal(await link.getAttribute('href'), 'https://nimbleRPG.com');
		assert.match(await notice.textContent(), /books at nimbleRPG\.com\./, 'the store name in the notice is the link, not repeated');
		// Every game's attribution.
		assert.match(await sp.locator(`${C} .ev-notice`).allTextContents().then(t => t.join(' ')), /SRD/);

		// Party editor: one row per hero, with their values.
		const rows = sp.locator(`${C} .ev-party-row`);
		assert.equal(await rows.count(), 2);
		assert.equal(await rows.first().locator('input[aria-label="Aria name"]').inputValue(), 'Aria');
		assert.equal(await rows.first().locator('input[aria-label="Aria max HP"]').inputValue(), '10');
		assert.equal(await rows.nth(1).locator('input[aria-label="Bram class"]').inputValue(), 'Commander');
		await sp.screenshot({ path: join(ARTIFACTS, 'showcase-settings.png') });
		await sp.locator(`${C} button`, { hasText: 'Add hero' }).click();
		await sp.waitForTimeout(150);
		assert.equal(await rows.count(), 3);
		assert.equal(await o.eval((app, plugin) => plugin.settings.party.length), 3);
		await rows.nth(2).locator('input').first().fill('Cyra');
		await sp.keyboard.press('Tab'); // commits on change
		await sp.waitForTimeout(100);
		assert.equal(await o.eval((app, plugin) => plugin.settings.party[2].name), 'Cyra');
		await rows.nth(2).locator('button[aria-label^="Remove"]').click();
		await sp.waitForTimeout(150);
		assert.equal(await o.eval((app, plugin) => plugin.settings.party.length), 2);

		// Toggling the bundled bestiary from settings empties and refills the index.
		const toggle = sp.locator(`${C} .setting-item`, { hasText: 'Include the Nimble bestiary' }).locator('.checkbox-container');
		await toggle.click();
		await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').index.bundledCount === 0 && !plugin.settings.bundledBestiary), { timeout: 3000, what: 'bestiary to unload' });
		await toggle.click();
		await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').index.bundledCount >= 500 && plugin.settings.bundledBestiary), { timeout: 3000, what: 'bestiary to reload' });
	} finally {
		await o.eval((app, plugin) => { app.setting.close(); plugin.settings.party = []; if (!plugin.settings.bundledBestiary) { plugin.settings.bundledBestiary = true; plugin.runtime('nimble').loadBundledBestiary(); } });
	}
});
