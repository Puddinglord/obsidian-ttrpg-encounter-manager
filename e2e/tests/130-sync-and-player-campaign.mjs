// Settings synced from another device, and a player campaign.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, PARTY, resetEncounter, CP, menuTitles, clickMenu, read } from '../lib/helpers.mjs';

test('settings: a change synced from another device is picked up, and a damaged file is set aside', async (o) => {
	await resetEncounter(o, { party: PARTY });
	const DIR = '.obsidian/plugins/nimble-gm';
	const DATA = `${DIR}/data.json`;
	const reload = async () => {
		await o.eval(async (app) => { await app.plugins.disablePlugin('nimble-gm'); await app.plugins.enablePlugin('nimble-gm'); });
		await o.waitFor(() => o.eval((app) => !!app.plugins.plugins['nimble-gm']?._loaded), { what: 'the plugin to load' });
	};
	// Another device changed the party; Sync delivered the file. Nothing here may write the old party back over it.
	const good = await o.eval(async (app, plugin, data) => {
		await plugin.saveSettings();
		const good = await app.vault.adapter.read(data);
		const j = JSON.parse(good);
		j.party[0].name = 'Synced Hero';
		await app.vault.adapter.write(data, JSON.stringify(j));
		await plugin.onExternalSettingsChange();
		return good;
	}, DATA);
	assert.equal(await o.eval((app, plugin) => plugin.settings.party[0].name), 'Synced Hero', 'the synced party is in use');
	await o.eval(async (app, plugin) => { plugin.runtime('nimble').encounters.trigger('changed'); await plugin.saveSettings(); });
	assert.equal(JSON.parse(await read(o, DATA)).party[0].name, 'Synced Hero', 'and the next save keeps it');

	// A file a sync conflict left unreadable: the plugin still loads, and the bad file is kept beside it.
	const errorsBefore = o.consoleErrors.length;
	await o.eval(async (app, _p, data) => { await app.vault.adapter.write(data, '{broken'); }, DATA);
	await reload();
	assert.ok(await o.eval((app, plugin) => Array.isArray(plugin.settings.party) && Array.isArray(plugin.settings.encounters)), 'running on defaults');
	const copies = await o.eval(async (app, _p, dir) => (await app.vault.adapter.list(dir)).files.filter(f => /data\.broken-/.test(f)), DIR);
	assert.equal(copies.length, 1, 'one copy of the damaged file');
	assert.equal(await read(o, copies[0]), '{broken');
	// Oddly shaped but readable data loads without a fuss.
	await o.eval(async (app, _p, data) => { await app.vault.adapter.write(data, JSON.stringify({ encounters: [null, { creatures: 'x' }], dice: { styles: [null] }, party: 'nope' })); }, DATA);
	await reload();
	assert.ok(await o.eval((app, plugin) => Array.isArray(plugin.settings.encounters) && plugin.settings.encounters.every(e => e && Array.isArray(e.creatures))), 'bad entries are dropped');

	// Put the real settings back for the tests that follow.
	await o.eval(async (app, _p, [data, good, copies]) => { for (const c of copies) await app.vault.adapter.remove(c); await app.vault.adapter.write(data, good); }, [DATA, good, copies]);
	await reload();
	await o.eval(() => document.querySelectorAll('.notice').forEach(n => n.remove()));
	o.consoleErrors.length = errorsBefore; // the damaged file is reported to the console on purpose
});

test('player campaign: roster, lore cards, battle notes, GM tools hidden, switch sides', async (o) => {
	try {
		await resetEncounter(o);
		await o.eval(async (app, plugin) => {
			document.querySelectorAll('.menu').forEach(n => n.remove());
			app.vault.setConfig('trashOption', 'local');
			const old = app.vault.getAbstractFileByPath('Campaigns/Ironbrow Saga');
			if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Ironbrow Saga', level: 2, heroes: 4, starter: true, role: 'player', gm: 'Sam', character: 'Thorga' });
			await plugin.openCampaignView();
		});
		await o.waitFor(async () => (await o.page.locator(`${CP} .campaign-hero.is-mine`).count()) >= 1, { what: 'my character in the roster' });
		assert.match(await o.page.locator(`${CP} .campaign-role-pill`).first().innerText(), /^player$/i);
		assert.match(await o.page.locator(`${CP} .campaign-hero.is-mine`).first().innerText(), /Thorga[\s\S]*you/i);
		assert.deepEqual(await o.page.evaluate((cp) => [...(document.querySelector(cp)?.querySelectorAll('.campaign-section-name') ?? [])].map(e => e.textContent), CP), ['Sessions', 'Quests', 'NPCs', 'Locations', 'Party', 'Assets']);
		const home = await read(o, 'Campaigns/Ironbrow Saga/Ironbrow Saga.md');
		assert.match(home, /role: player/);
		assert.match(home, /gm: "Sam"/);
		assert.match(await read(o, 'Campaigns/Ironbrow Saga/Party/Thorga.md'), /nimble: character[\s\S]*mine: true[\s\S]*```nimble-sheet/);

		// GM tools are out of the palette, and the tracker says why.
		assert.equal(await o.eval((app, plugin) => plugin.playerView()), true);
		assert.equal(await o.eval((app) => app.commands.findCommand('nimble-gm:open-tracker').checkCallback(true)), false);
		assert.equal(await o.eval((app) => app.commands.findCommand('nimble-gm:build-encounter').checkCallback(true)), false);

		// Session notes with battle notes: names, counts, outcome; no difficulty, no Run.
		await o.eval(async (app) => {
			await app.vault.create('Campaigns/Ironbrow Saga/Sessions/Session 1.md',
				'---\nnimble: session\n---\n# Session 1\n\nWe met `nimble:Goblin Taskmaster` at the ford.\n\n```nimble-encounter\nname: Ambush at the ford\noutcome: won\nloot: 40 gp\nmonsters:\n- 4 Goblin\n- Goblin Taskmaster\n- Mystery Hag\nnotes: The taskmaster fled north.\n```\n');
		});
		await o.openFile('Campaigns/Ironbrow Saga/Sessions/Session 1.md', 'preview');
		const block = o.page.locator(`${R} .nimble-battle-notes`);
		await o.waitFor(async () => (await block.count()) === 1, { what: 'battle notes' });
		assert.match(await block.locator('.battle-outcome').innerText(), /won/i);
		assert.equal(await block.locator('.ev-difficulty').count(), 0);
		assert.equal(await block.locator('button', { hasText: 'Run' }).count(), 0);
		assert.match(await block.innerText(), /4×[\s\S]*Goblin[\s\S]*Mystery Hag[\s\S]*40 gp[\s\S]*fled north/);
		// References are names and lore: no level, no + to add.
		const ref = o.page.locator(`${R} p .ev-inline-ref`).first();
		assert.equal(await ref.locator('.ev-inline-level').count(), 0);
		assert.equal(await ref.locator('.nimble-inline-add-btn').count(), 0);
		await o.page.screenshot({ path: join(ARTIFACTS, 'player-session.png') });

		// A quick look is a lore card.
		await ref.locator('.ev-inline-name').click();
		await o.waitFor(async () => (await o.page.locator('.modal .nimble-lore-card').count()) === 1, { what: 'lore card' });
		assert.equal(await o.page.locator('.modal .nimble-lore-card .stat-badge').count(), 0);
		assert.equal(await o.page.locator('.modal .nimble-lore-card .monster-attacks, .modal .nimble-lore-card .ability').count(), 0);
		await o.page.screenshot({ path: join(ARTIFACTS, 'player-lore.png') });
		await o.page.keyboard.press('Escape');

		// Homebrew written in a campaign you play in: the card, but Edit is the GM's (as in 5e).
		await o.eval(async (app) => {
			await app.vault.create('Campaigns/Ironbrow Saga/Sessions/Lantern.md', '# Lantern\n\n```nimble-item\nname: Lantern of Echoes\nrarity: uncommon\ndescription: It hums.\n```\n\n```nimble-spell\nname: Ember Lash\nschool: Fire\ntier: 1\ndescription: A whip of fire.\n```\n');
		});
		await o.openFile('Campaigns/Ironbrow Saga/Sessions/Lantern.md', 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .nimble-homebrew`).count()) === 2, { what: 'the homebrew cards' });
		assert.equal(await o.page.locator(`${R} .ev-block-edit`).count(), 0, 'no Edit on homebrew in a campaign you play in');

		// The outcome chip changes the outcome in the note.
		await o.openFile('Campaigns/Ironbrow Saga/Sessions/Session 1.md', 'preview');
		await block.waitFor({ timeout: 3000 });
		await block.locator('.battle-outcome').click();
		await clickMenu(o, 'Fled');
		await o.waitFor(async () => /outcome: fled/.test(await read(o, 'Campaigns/Ironbrow Saga/Sessions/Session 1.md')), { what: 'outcome written' });

		// The compendium's creatures are names and lore: no levels, no stats.
		await o.eval((app, plugin) => plugin.runtime('nimble').openBestiary());
		await o.waitFor(async () => (await o.page.locator('.ev-compendium.is-lore .ev-cmpx-row[data-id]').count()) > 0, { what: 'lore compendium' });
		assert.equal(await o.page.locator('.ev-compendium .ev-cmpx-seg[data-segment="adversaries"] .ev-cmpx-seg-label').textContent(), 'Creatures');
		assert.equal(await o.page.locator('.ev-compendium .ev-cmpx-row-badge.is-level').count(), 0);
		await o.page.waitForSelector('.ev-compendium .ev-cmpx-detail .nimble-lore-card', { timeout: 3000 });
		assert.equal(await o.page.locator('.ev-compendium .ev-cmpx-detail .stat-badge').count(), 0);
		await o.page.screenshot({ path: join(ARTIFACTS, 'player-bestiary.png') });

		// Switch sides from Campaign settings: the same block is a GM encounter again.
		await o.page.locator(`${CP} .campaign-switch-btn`).first().click();
		assert.ok((await menuTitles(o)).includes('Campaign settings…'));
		await clickMenu(o, 'Switch to GM view');
		await o.waitFor(async () => /role/.test(await read(o, 'Campaigns/Ironbrow Saga/Ironbrow Saga.md')) === false, { what: 'role removed' });
		await o.waitFor(async () => (await o.page.locator(`${CP} .campaign-role-pill`).first().innerText()) === 'GM', { what: 'GM pill' });
		await o.openFile('Campaigns/Ironbrow Saga/Sessions/Session 1.md', 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .ev-encounter-block .ev-difficulty`).count()) === 1, { what: 'GM encounter block' });
		assert.equal(await o.page.locator(`${R} .nimble-battle-notes`).count(), 0);
	} finally {
		await o.eval(async (app, plugin) => {
			const f = app.vault.getAbstractFileByPath('Campaigns/Ironbrow Saga');
			if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
			app.workspace.getLeavesOfType('nimble-bestiary').forEach(l => l.detach());
		});
		await o.page.waitForTimeout(400);
	}
});
