// Campaign pages and properties, the player bestiary, campaigns kept apart, the GM party.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pillOffenders, PILL_SELECTORS } from '../align.mjs';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, PREVIEW, resetEncounter, cmpRows, cmpNames, cmpChips, menuTitles, clickMenu, sheetFmOf, waitFmAt } from '../lib/helpers.mjs';

test('campaign pages open in reading view; sessions and new notes open for editing', async (o) => {
	const mode = () => o.eval((app) => app.workspace.getActiveFileView()?.getMode?.() ?? null);
	const open = (path) => o.eval(async (app, _p, path) => { await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath(path), { state: { mode: 'source' } }); }, path);
	try {
		await o.eval(async (app, plugin) => {
			plugin.settings.readingView = true;
			const old = app.vault.getAbstractFileByPath('Campaigns/Reading Room');
			if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Reading Room', level: 1, heroes: 4, starter: true, role: 'player', character: 'Pip' });
		});
		await o.page.waitForTimeout(16000); // past the "just made" grace period for the starter notes
		await open('Campaigns/Reading Room/Party/Pip.md');
		await o.waitFor(async () => (await mode()) === 'preview', { what: 'character in reading view' });
		// The user switches to editing: it stays that way while they're on the page.
		await o.eval(async (app) => { const leaf = app.workspace.getMostRecentLeaf(); const st = leaf.getViewState(); await leaf.setViewState({ ...st, state: { ...st.state, mode: 'source' } }); });
		await o.page.waitForTimeout(300);
		assert.equal(await mode(), 'source');
		// Opened from the party roster (the Campaign panel keeps focus): still reading view.
		await o.eval(async (app) => { await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Campaigns/Reading Room/Reading Room.md'), { state: { mode: 'source' } }); });
		await o.eval(async (app, plugin) => { await plugin.openCampaignView(); });
		await o.page.waitForTimeout(400);
		await o.page.locator('.nimble-campaign-view .campaign-hero.is-mine').first().click();
		await o.waitFor(async () => (await o.eval((app) => app.workspace.getActiveFile()?.basename)) === 'Pip' && (await mode()) === 'preview', { what: 'roster click opens in reading view' });
		// A chapter page reads too; a session log and a loose note open as Obsidian would (Source here).
		await open('Campaigns/Reading Room/Chapter 1/Chapter 1.md');
		await o.waitFor(async () => (await mode()) === 'preview', { what: 'chapter in reading view' });
		await o.eval(async (app) => { await app.vault.create('Campaigns/Reading Room/Sessions/Session 1.md', '---\nnimble: session\n---\n'); });
		await o.page.waitForTimeout(16000);
		await open('Campaigns/Reading Room/Sessions/Session 1.md');
		await o.page.waitForTimeout(400);
		assert.equal(await mode(), 'source');
		// A page made just now is for writing.
		await o.eval(async (app) => { await app.vault.create('Campaigns/Reading Room/NPCs/Fresh.md', '---\nnimble: npc\n---\n'); });
		await open('Campaigns/Reading Room/NPCs/Fresh.md');
		await o.page.waitForTimeout(400);
		assert.equal(await mode(), 'source');
	} finally {
		await o.eval(async (app, plugin) => {
			plugin.settings.readingView = false;
			const f = app.vault.getAbstractFileByPath('Campaigns/Reading Room');
			if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		});
	}
});

test('campaign properties as tags: empty ones stay hidden, and show once filled in', async (o) => {
	const R = '.workspace-leaf.mod-active .nimble-props-tags .markdown-reading-view';
	// 'shown', 'hidden', or 'missing' when Obsidian hasn't drawn it.
	const tag = (key) => o.page.evaluate(([R, key]) => {
		const el = document.querySelector(`${R} .metadata-property[data-property-key="${key}"]`);
		return !el ? 'missing' : getComputedStyle(el).display === 'none' ? 'hidden' : 'shown';
	}, [R, key]);
	const shown = async (key) => (await tag(key)) === 'shown';
	try {
		await o.eval(async (app, plugin) => {
			plugin.settings.tagProperties = true;
			const old = app.vault.getAbstractFileByPath('Campaigns/Tag Room');
			if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Tag Room', level: 1, heroes: 4, starter: false });
			// A place: an NPC's card shows its status and role, so on an NPC the tags leave them out.
			const f = await app.vault.create('Campaigns/Tag Room/Mira.md', '---\nnimble: location\nstatus: alive\nrole: \n---\nA tinker\'s yard.\n');
			await app.workspace.getLeaf(false).openFile(f, { state: { mode: 'preview' } });
		});
		await o.waitFor(() => shown('status'), { what: 'status shows as a tag' });
		await o.waitFor(async () => (await tag('role')) === 'hidden', { what: 'empty role drawn but hidden' });
		// Filled in, Obsidian draws the properties again and the tag shows.
		await o.eval(async (app) => {
			await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath('Campaigns/Tag Room/Mira.md'), (fm) => { fm.role = 'Smith'; });
		});
		await o.waitFor(() => shown('role'), { what: 'filled role shows' });
		// A number (level: 2) is an input in Obsidian; its pill fits the number rather than the input's fixed width.
		await o.eval(async (app) => {
			await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath('Campaigns/Tag Room/Mira.md'), (fm) => { fm.level = 2; });
		});
		await o.waitFor(() => shown('level'), { what: 'level shows as a tag' });
		const levelWidth = () => o.page.evaluate((R) => document.querySelector(`${R} .metadata-property[data-property-key="level"] .metadata-property-value input`)?.getBoundingClientRect().width ?? 0, R);
		await o.waitFor(async () => (await levelWidth()) > 0, { what: 'the level input to be drawn' });
		assert.ok((await levelWidth()) < 30, `the level input fits its number (${await levelWidth()}px, Obsidian's own is 170px)`);
	} finally {
		await o.eval(async (app, plugin) => {
			const f = app.vault.getAbstractFileByPath('Campaigns/Tag Room');
			if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		});
	}
});

test('player bestiary: one row per creature with book pills, and your own notes on it', async (o) => {
	await resetEncounter(o);
	const B = '.nimble-compendium';
	try {
		await o.eval(async (app, plugin) => {
			const old = app.vault.getAbstractFileByPath('Campaigns/Beast Lore');
			if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Beast Lore', level: 1, heroes: 4, starter: false, role: 'player', character: 'Pip' });
			await app.commands.executeCommandById('nimble-gm:open-bestiary');
		});
		await o.page.waitForSelector(`${B}.is-lore .nimble-cmpx-row[data-id]`, { timeout: 5000 });
		const input = o.page.locator(`${B} .nimble-cmpx-input`);
		// Krogg is in Monsters & More and the GM Guide: one row, two book pills.
		await input.fill('krogg');
		await o.waitFor(async () => (await cmpRows(o, B).count()) === 1, { timeout: 3000, what: 'one Krogg row' });
		assert.deepEqual(await cmpNames(o, B), ['Krogg, Goblin King']);
		assert.deepEqual(await o.page.locator(`${B} .nimble-cmpx-row[data-id] .bestiary-tag`).allTextContents(), ['M&M', 'GMG']);
		assert.equal(await o.page.locator(`${B} .nimble-cmpx-row-badge.is-level`).count(), 0, 'no level badges for players');
		// The row button copies a reference (players don't add monsters to fights).
		assert.match(await cmpRows(o, B).first().locator('.nimble-cmpx-row-btn').getAttribute('aria-label'), /^Copy a reference/);
		await cmpRows(o, B).first().click();
		const card = o.page.locator(`${B} .nimble-cmpx-detail .nimble-lore-card`);
		assert.equal(await card.locator('.lore-source').count(), 2, 'both printings as source pills');
		// Add notes: makes Campaigns/Beast Lore/Bestiary/Krogg, Goblin King.md and opens it.
		await card.locator('.statblock-action', { hasText: 'Add notes' }).click();
		const path = 'Campaigns/Beast Lore/Bestiary/Krogg, Goblin King.md';
		await o.waitFor(async () => (await o.eval((app) => app.workspace.getActiveFile()?.path)) === path, { what: 'notes note opened' });
		await o.eval(async (app, _p, path) => {
			const f = app.vault.getAbstractFileByPath(path);
			await app.vault.process(f, (t) => t.replace("## What we've seen\n-", "## What we've seen\n- Hates the smell of **garlic**."));
		}, path);
		await o.eval(async (app) => { await app.commands.executeCommandById('nimble-gm:open-bestiary'); });
		await o.waitFor(() => o.page.evaluate((B) => document.querySelector(`${B} .nimble-creature-notes-body`)?.textContent.includes('garlic'), B), { timeout: 5000, what: 'your notes under the lore' });
		await o.waitFor(async () => (await o.page.locator(`${B} .nimble-cmpx-row[data-id] .bestiary-tag`).allTextContents()).join() === 'M&M,GMG,Notes', { timeout: 3000, what: 'the Notes pill' });
		assert.equal(await card.locator('.statblock-action', { hasText: 'Open notes' }).count(), 1);
		// is:noted: the creatures you've written about.
		await input.fill('is:noted ');
		await o.waitFor(async () => (await cmpChips(o, B)).length === 1, { timeout: 3000, what: 'the is:noted chip' });
		await o.waitFor(async () => (await cmpNames(o, B)).join('|') === 'Krogg, Goblin King', { timeout: 3000, what: 'only Krogg under is:noted' });
		await o.page.locator(`${B} .nimble-cmpx-chip-x`).click();
		await input.fill('krogg');
		await o.waitFor(async () => (await cmpRows(o, B).count()) === 1, { timeout: 3000, what: 'one Krogg row again' });
		await o.page.waitForTimeout(300);
		await o.page.screenshot({ path: join(ARTIFACTS, 'player-bestiary-notes.png') });
		const bad = await o.page.evaluate(pillOffenders, { root: B, tolerance: 1, selectors: PILL_SELECTORS });
		assert.deepEqual(bad, [], 'misaligned pills in the bestiary');

		// The same notes, and both books, in a hover preview and a quick look from a note in the campaign.
		await o.eval(async (app) => { await app.vault.create('Campaigns/Beast Lore/Rumours.md', 'They say `nimble:Krogg, Goblin King` is back.\n'); });
		await o.openFile('Campaigns/Beast Lore/Rumours.md', 'preview');
		const ref = o.page.locator('.markdown-reading-view .nimble-inline-name', { hasText: 'Krogg' });
		await ref.waitFor();
		await ref.hover();
		await o.page.waitForSelector(`${PREVIEW} .nimble-creature-notes`, { timeout: 4000 });
		assert.match(await o.page.locator(`${PREVIEW} .nimble-creature-notes-body`).textContent(), /garlic/);
		assert.equal(await o.page.locator(`${PREVIEW} .lore-source`).count(), 2, 'both books in the hover');
		assert.equal(await o.page.locator(`${PREVIEW} .statblock-action`, { hasText: 'Open notes' }).count(), 1);
		await o.page.screenshot({ path: join(ARTIFACTS, 'player-hover-notes.png') });
		await o.page.mouse.move(2, 450);
		await o.page.keyboard.press('Escape');
		await o.page.waitForTimeout(400);
		await ref.click();
		const Q = '.modal.nimble-record-modal';
		await o.page.waitForSelector(`${Q} .nimble-creature-notes`, { timeout: 4000 });
		assert.match(await o.page.locator(`${Q} .nimble-creature-notes-body`).textContent(), /garlic/);
		assert.equal(await o.page.locator(`${Q} .lore-source`).count(), 2, 'both books in the quick look');
		assert.equal(await o.page.locator(`${Q} .record-btn`, { hasText: 'Open notes' }).count(), 1);
		await o.page.screenshot({ path: join(ARTIFACTS, 'player-quicklook-notes.png') });
		await o.page.keyboard.press('Escape');
	} finally {
		await o.eval(async (app, plugin) => {
			const f = app.vault.getAbstractFileByPath('Campaigns/Beast Lore');
			if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		});
	}
});

test('campaigns keep their monsters apart: a player campaign never opens the GM\'s monster notes', async (o) => {
	await resetEncounter(o);
	const p = o.page;
	try {
		await o.eval(async (app, plugin) => {
			for (const f of ['Campaigns/Iso Run', 'Campaigns/Iso Play']) { const old = app.vault.getAbstractFileByPath(f); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Iso Run', level: 2, heroes: 4, starter: false });
			await app.vault.createFolder('Campaigns/Iso Run/Monsters').catch(() => undefined);
			await app.vault.create('Campaigns/Iso Run/Monsters/Quicksilver Hound.md', '```nimble\nname: Quicksilver Hound\nlevel: 3\nhp: 30\nattacks:\n- Bite 1d8+2\n```\n');
			await app.vault.create('Campaigns/Iso Run/Monsters/Ogre.md', '```nimble\nname: Ogre\nlevel: 9\nhp: 999\nattacks:\n- Club 9d9\n```\n');
			await app.vault.create('Campaigns/Iso Run/Prep.md', 'Hounds: `nimble:Quicksilver Hound`, and `nimble:Ogre`.\n');
			await plugin.campaigns.createCampaign({ name: 'Iso Play', level: 2, heroes: 4, starter: false, role: 'player', character: 'Pip' });
			await app.vault.create('Campaigns/Iso Play/Session.md', '---\nnimble: session\n---\nWe met `nimble:Quicksilver Hound` and `nimble:Ogre`.\n\n```nimble-encounter\nname: Cellar\noutcome: won\nmonsters:\n- 2 Quicksilver Hound\n- 1 Ogre\n```\n');
		});
		await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').index.get('Quicksilver Hound', 'Campaigns/Iso Run/Prep.md')?.filePath === 'Campaigns/Iso Run/Monsters/Quicksilver Hound.md'), { what: 'the GM monster indexed' });
		const seen = await o.eval((app, plugin) => {
			const at = (name, from) => { const e = plugin.runtime('nimble').index.get(name, from); return e ? (e.bundled ? 'bundled' : e.filePath) : null; };
			return {
				gmHound: at('Quicksilver Hound', 'Campaigns/Iso Run/Prep.md'),
				gmOgre: at('Ogre', 'Campaigns/Iso Run/Prep.md'),
				playerHound: at('Quicksilver Hound', 'Campaigns/Iso Play/Session.md'),
				playerOgre: at('Ogre', 'Campaigns/Iso Play/Session.md'),
				playerAll: plugin.runtime('nimble').index.all('Campaigns/Iso Play/Session.md').some(e => e.filePath.startsWith('Campaigns/Iso Run/')),
			};
		});
		assert.deepEqual(seen, {
			gmHound: 'Campaigns/Iso Run/Monsters/Quicksilver Hound.md',
			gmOgre: 'Campaigns/Iso Run/Monsters/Ogre.md',
			playerHound: null,
			playerOgre: 'bundled',
			playerAll: false,
		});
		// In the player's session: the hound is just a name, the ogre is the book's lore card.
		await o.openFile('Campaigns/Iso Play/Session.md', 'preview');
		const R = '.markdown-reading-view';
		await p.waitForSelector(`${R} .nimble-battle-notes .battle-foe`, { timeout: 5000 });
		const refs = await p.evaluate((R) => [...document.querySelectorAll(`${R} p .nimble-inline-ref`)].map(r => ({ name: r.dataset.nimbleRef, found: r.classList.contains('nimble-inline-found'), bundled: r.classList.contains('is-bundled') })), R);
		assert.deepEqual(refs, [{ name: 'Quicksilver Hound', found: false, bundled: false }, { name: 'Ogre', found: true, bundled: true }]);
		const foes = await p.evaluate((R) => [...document.querySelectorAll(`${R} .battle-foe`)].map(f => ({ text: f.textContent.replace(/\s+/g, ' ').trim(), bundled: !!f.querySelector('.nimble-inline-ref.is-bundled') })), R);
		assert.deepEqual(foes, [{ text: '2×Quicksilver Hound', bundled: false }, { text: '1×Ogre', bundled: true }]);
		// The count has room on its left: it starts inside the chip's rounded end.
		const pad = await p.evaluate((R) => {
			const f = document.querySelector(`${R} .battle-foe`);
			const r = document.createRange();
			r.selectNodeContents(f.querySelector('.battle-foe-count'));
			return Math.round(r.getBoundingClientRect().left - f.getBoundingClientRect().left);
		}, R);
		assert.ok(pad >= 8, `count padding ${pad}px`);
		// The block can redraw as the index settles; a second try takes the fresh one.
		const notesShot = () => p.locator(`${R} .nimble-battle-notes`).screenshot({ path: join(ARTIFACTS, 'battle-notes-player.png') });
		await notesShot().catch(async () => { await p.waitForTimeout(300); await notesShot(); });
	} finally {
		await o.eval(async (app, plugin) => {
			for (const f of ['Campaigns/Iso Run', 'Campaigns/Iso Play']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x, true); }
			await plugin.campaigns.setActive(null);
		});
	}
});

test('GM party: character sheets in a Party section, and the encounter party read from them', async (o) => {
	await resetEncounter(o);
	const p = o.page;
	const V = '.nimble-campaign-view';
	try {
		// A campaign run with a party entered by hand: shown, with a button to make sheets for it.
		await o.eval(async (app, plugin) => {
			const old = app.vault.getAbstractFileByPath('Campaigns/Iron Road');
			if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Iron Road', level: 2, heroes: 4, starter: false });
			plugin.settings.party = [
				{ id: 'h1', name: 'Kestrel', level: 2, maxHp: 21, defense: 3, maxWounds: 6, className: 'Hunter' },
				{ id: 'h2', name: 'Bram', level: 2, maxHp: 26, maxWounds: 6, className: 'Berserker' },
			];
			await plugin.saveSettings();
			await plugin.openCampaignView();
			plugin.campaigns.trigger('changed');
		});
		await p.waitForSelector(`${V} .campaign-roster.is-gm .campaign-hero.is-plain`, { timeout: 5000 });
		assert.equal(await p.locator(`${V} .campaign-party`, { hasText: 'heroes ·' }).count(), 0, 'no heroes pill any more');
		assert.deepEqual(await p.locator(`${V} .campaign-hero.is-plain .campaign-hero-name`).allTextContents(), ['Kestrel', 'Bram']);
		// The first sheet arrives (a new hero, Wren): the heroes typed in before stay, in the party and on the panel.
		await o.eval(async (app) => {
			await app.vault.createFolder('Campaigns/Iron Road/Party').catch(() => undefined);
			await app.vault.create('Campaigns/Iron Road/Party/Wren.md', '---\nnimble: character\nclass: Hunter\nlevel: 2\nhp: 19\nhp_max: 19\n---\n\n```nimble-sheet\n```\n');
		});
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.settings.party.map(h => h.name).join())) === 'Wren,Kestrel,Bram', { what: 'Wren joins Kestrel and Bram' });
		await p.waitForSelector(`${V} a.campaign-hero[data-path="Campaigns/Iron Road/Party/Wren.md"]`, { timeout: 5000 });
		assert.deepEqual(await p.locator(`${V} .campaign-hero.is-plain .campaign-hero-name`).allTextContents(), ['Kestrel', 'Bram'], 'the typed-in heroes still show');
		await p.locator(`${V} .campaign-roster-empty`, { hasText: 'Make character sheets for these 2' }).click();
		// Two more sheets in Party, keeping HP, Defense and Wounds; the cards are now all sheets, with HP.
		await o.waitFor(() => o.eval((app) => ['Kestrel', 'Bram'].every(n => app.vault.getAbstractFileByPath(`Campaigns/Iron Road/Party/${n}.md`))), { what: 'sheets made' });
		await o.waitFor(async () => (await p.locator(`${V} .campaign-hero.is-plain`).count()) === 0, { what: 'no typed-in heroes left' });
		const kestrel = await sheetFmOf(o, 'Campaigns/Iron Road/Party/Kestrel.md');
		assert.equal(kestrel.class, 'Hunter');
		assert.equal(kestrel.level, 2);
		assert.equal(kestrel.hp_max, 21);
		assert.equal(kestrel.armor, 3);
		assert.equal(await p.locator(`${V} a.campaign-hero .campaign-hero-hp`).count(), 3, 'every hero shows HP on the GM side');
		assert.equal(await p.locator(`${V} .campaign-hero-you`).count(), 0);
		// The encounter party is read from the sheets: levelling a sheet up changes it.
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.settings.party.map(h => h.id).sort().join())) === 'sheet:Campaigns/Iron Road/Party/Bram.md,sheet:Campaigns/Iron Road/Party/Kestrel.md,sheet:Campaigns/Iron Road/Party/Wren.md', { what: 'party from sheets' });
		await o.eval(async (app) => { await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath('Campaigns/Iron Road/Party/Bram.md'), fm => { fm.level = 3; fm.hp_max = 33; }); });
		await o.waitFor(async () => {
			const bram = await o.eval((app, plugin) => plugin.settings.party.find(h => h.name === 'Bram'));
			return bram?.level === 3 && bram.maxHp === 33;
		}, { what: 'Bram at level 3 in the encounter party' });
		// A hero at a quarter HP or less: the bar gets darker red (more urgent), not amber.
		await o.eval(async (app) => { await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath('Campaigns/Iron Road/Party/Bram.md'), fm => { fm.hp = 5; }); });
		await p.waitForSelector(`${V} .campaign-hero-hp-fill.is-low`, { timeout: 5000 });
		const fills = await p.evaluate((V) => {
			const rgb = (el) => getComputedStyle(el).backgroundColor.match(/[\d.]+/g).slice(0, 3).map(Number);
			const low = rgb(document.querySelector(`${V} .campaign-hero-hp-fill.is-low`));
			const ok = rgb(document.querySelector(`${V} .campaign-hero-hp-fill:not(.is-low)`));
			return { low, ok };
		}, V);
		const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
		assert.ok(lum(fills.low) < lum(fills.ok), `low HP is darker than healthy: ${JSON.stringify(fills)}`);
		assert.ok(fills.low[0] > fills.low[1] * 1.5, `and still red, not amber: ${JSON.stringify(fills.low)}`);
		await p.locator(`${V} .campaign-roster`).screenshot({ path: join(ARTIFACTS, 'gm-party.png') });
		// Settings › Party: heroes with sheets are read-only rows (their sheet keeps them current), with no Level up.
		await o.eval((app) => { app.setting.open(); app.setting.openTabById('nimble-gm'); });
		await p.waitForSelector('.vertical-tab-content .nimble-party-row.is-sheet', { timeout: 5000 });
		assert.equal(await p.locator('.vertical-tab-content .nimble-party-row.is-sheet').count(), 3);
		assert.equal(await p.locator('.vertical-tab-content .nimble-party-row:not(.is-sheet) input').count(), 0);
		assert.equal(await p.locator('.vertical-tab-content .nimble-party-actions button', { hasText: 'Level up' }).count(), 0);
		await o.eval((app) => app.setting.close());
		// A new note's name never clashes with one already there, even by case ("wren" next to "Wren.md").
		assert.equal(await o.eval((app, plugin) => plugin.campaigns.available('Campaigns/Iron Road/Party/wren.md')), 'Campaigns/Iron Road/Party/wren 2.md');
		// + adds a hero (not yours): the new-character dialog, into Party.
		await p.locator(`${V} .campaign-roster-head [aria-label="Add a hero"]`).click();
		await p.locator('.modal.nimble-newchar-modal').waitFor({ timeout: 3000 });
		assert.equal(await p.locator('.modal.nimble-newchar-modal .modal-title').textContent(), 'New party member');
		await p.keyboard.press('Escape');
	} finally {
		await o.eval(async (app, plugin) => {
			const f = app.vault.getAbstractFileByPath('Campaigns/Iron Road');
			if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
			plugin.settings.party = [];
		});
	}
});

test('GM party: copy and move heroes to another campaign of the same game', async (o) => {
	const p = o.page;
	const V = '.nimble-campaign-view';
	const NAMES = ['Copy To', 'Copy Other', 'Copy From'];
	const clean = () => o.eval(async (app, plugin, names) => {
		for (const n of names) { const f = app.vault.getAbstractFileByPath(`Campaigns/${n}`); if (f) await app.vault.delete(f, true); }
		for (const n of names) delete plugin.settings.campaigns[`Campaigns/${n}`];
		await plugin.campaigns.setActive(null);
		plugin.settings.party = [];
	}, NAMES);
	try {
		await clean();
		// A player campaign and a 5e one beside the campaign the heroes come from, which is made last, so it's active.
		await o.eval(async (app, plugin) => {
			await plugin.campaigns.createCampaign({ name: 'Copy To', level: 2, heroes: 4, starter: false, role: 'player' });
			await plugin.campaigns.createCampaign({ name: 'Copy Other', level: 2, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await plugin.campaigns.createCampaign({ name: 'Copy From', level: 2, heroes: 4, starter: false });
			await app.vault.createFolder('Campaigns/Copy From/Party').catch(() => undefined);
			await app.vault.create('Campaigns/Copy From/Party/Wren.md', '---\nnimble: character\nmine: true\nclass: Hunter\nlevel: 2\nhp_max: 19\n---\n\n```nimble-sheet\n```\n');
			await app.vault.create('Campaigns/Copy From/Party/Ash.md', '---\nnimble: character\nmine: true\nclass: Mage\nlevel: 2\nhp_max: 14\n---\n\n```nimble-sheet\n```\n');
			plugin.settings.party = [{ id: 'k1', name: 'Kestrel', level: 2, maxHp: 21, className: 'Hunter' }];
			await plugin.saveSettings();
			await plugin.openCampaignView();
			plugin.campaigns.trigger('changed');
		});
		await p.waitForSelector(`${V} a.campaign-hero[data-path="Campaigns/Copy From/Party/Wren.md"]`, { timeout: 5000 });
		// A hero's card has the outline's note menu, and Open as Markdown shows the note behind the sheet.
		await p.locator(`${V} a.campaign-hero[data-path="Campaigns/Copy From/Party/Wren.md"]`).click({ button: 'right' });
		const titles = await menuTitles(o);
		for (const t of ['Open in new tab', 'Open as Markdown', 'Move to chapter or folder…', 'Rename…', 'Delete', 'Copy to campaign…', 'Move to campaign…']) assert.ok(titles.includes(t), `hero menu has ${t}: ${titles}`);
		await clickMenu(o, 'Open as Markdown');
		const mode = () => o.eval((app) => {
			const v = app.workspace.getLeavesOfType('markdown').map(l => l.view).find(v => v.file?.path === 'Campaigns/Copy From/Party/Wren.md');
			return v ? `${v.getMode()}:${v.getState().source}` : null;
		});
		await o.waitFor(async () => (await mode()) === 'source:true', { what: 'Wren open in source mode' });
		await p.waitForTimeout(400);
		assert.equal(await mode(), 'source:true', 'reading view leaves it in source mode');
		// The hero's row in the Party folder has Copy and Move too; another note's row doesn't.
		await o.eval(async (app) => { await app.vault.create('Campaigns/Copy From/Lore.md', '# Lore\n'); });
		await p.locator(`${V} .campaign-note[data-path="Campaigns/Copy From/Party/Wren.md"]`).click({ button: 'right' });
		assert.ok((await menuTitles(o)).includes('Copy to campaign…'), 'the Party folder row offers Copy to campaign…');
		await p.keyboard.press('Escape');
		await p.locator(`${V} .campaign-note[data-path="Campaigns/Copy From/Lore.md"]`).waitFor({ timeout: 5000 });
		await p.locator(`${V} .campaign-note[data-path="Campaigns/Copy From/Lore.md"]`).click({ button: 'right' });
		const lore = await menuTitles(o);
		assert.ok(lore.includes('Open as Markdown') && !lore.includes('Copy to campaign…'), `a plain note: ${lore}`);
		await p.keyboard.press('Escape');
		await p.screenshot({ path: join(ARTIFACTS, 'hero-as-markdown.png') });
		// Copy the party: only the other Nimble campaign is offered, not the 5e one.
		await p.locator(`${V} .campaign-roster-head [aria-label="Copy the party to another campaign"]`).click();
		await p.locator('.prompt .suggestion-item').first().waitFor({ timeout: 3000 });
		const offered = await p.locator('.prompt .suggestion-item').allTextContents();
		assert.ok(offered.includes('Copy To (Player)') && !offered.some(t => t.startsWith('Copy Other')), `other Nimble campaigns only: ${offered}`);
		await p.locator('.prompt .suggestion-item', { hasText: 'Copy To (Player)' }).click();
		// Both sheets are copied into its Party folder, and Kestrel (typed in by hand) joins its party.
		await o.waitFor(() => o.eval((app) => ['Wren', 'Ash'].every(n => app.vault.getAbstractFileByPath(`Campaigns/Copy To/Party/${n}.md`))), { what: 'sheets copied' });
		assert.ok(await o.eval((app) => !!app.vault.getAbstractFileByPath('Campaigns/Copy From/Party/Wren.md')), 'a copy leaves the hero where it was');
		assert.deepEqual(await o.eval((app, plugin) => plugin.settings.campaigns['Campaigns/Copy To'].party.map(h => h.name)), ['Kestrel']);
		// One of them stays yours in the player campaign; the other doesn't, since a player has one hero.
		const mineIn = (paths) => o.eval((app, _p, paths) => paths.map(path => app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(path))?.frontmatter?.mine === true), paths);
		const copied = ['Ash', 'Wren'].map(n => `Campaigns/Copy To/Party/${n}.md`);
		await o.waitFor(async () => (await mineIn(copied)).filter(Boolean).length === 1, { what: 'exactly one copied hero marked yours' });
		// Copying again leaves out the heroes already there.
		const again = await o.eval(async (app, plugin) => {
			const from = plugin.campaigns.campaigns.find(c => c.name === 'Copy From');
			const to = plugin.campaigns.campaigns.find(c => c.name === 'Copy To');
			return plugin.campaigns.sendHeroes(from, to, ['Campaigns/Copy From/Party/Wren.md'], [], false);
		});
		assert.deepEqual(again, { sent: [], skipped: ['Wren'] });
		// The hero card's menu moves one hero: the note goes, and it loses `mine` in a campaign you run.
		await o.eval(async (app, plugin) => {
			await app.vault.create('Campaigns/Copy From/Party/Vell.md', '---\nnimble: character\nclass: Cheat\nlevel: 2\nhp_max: 15\n---\n\n```nimble-sheet\n```\n');
			const from = plugin.campaigns.campaigns.find(c => c.name === 'Copy From');
			await plugin.campaigns.setMine(from, 'Campaigns/Copy From/Party/Vell.md');
		});
		const vell = `${V} a.campaign-hero[data-path="Campaigns/Copy From/Party/Vell.md"]`;
		await p.waitForSelector(vell, { timeout: 5000 });
		await p.locator(vell).click({ button: 'right' });
		assert.equal(await p.locator('.menu').count(), 1, 'one menu, not two');
		await clickMenu(o, 'Move to campaign…');
		await p.locator('.prompt .suggestion-item', { hasText: 'Copy To (Player)' }).click();
		await o.waitFor(() => o.eval((app) => !app.vault.getAbstractFileByPath('Campaigns/Copy From/Party/Vell.md') && !!app.vault.getAbstractFileByPath('Campaigns/Copy To/Party/Vell.md')), { what: 'Vell moved' });
		await waitFmAt(o, 'Campaigns/Copy To/Party/Vell.md', fm => fm.class && fm.mine === undefined, 'Vell not marked yours: the player campaign already has your hero');
	} finally {
		// A picker left open by a failure would block the next test's clicks.
		while (await p.locator('.prompt, .menu').count()) await p.keyboard.press('Escape');
		await clean();
	}
});
