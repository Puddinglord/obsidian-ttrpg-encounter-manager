// The phone layout, a 3D attack roll, and the NPC card.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, S, T, PARTY, resetEncounter, creatures, exact, endCampaign } from '../lib/helpers.mjs';

test('phone: touch HP pad, bottom sheets, narrow bestiary, pinch-zoom map', async (o) => {
	const p = o.page;
	await resetEncounter(o, { party: PARTY });
	const cdp = await p.context().newCDPSession(p);
	const tap = async (loc) => {
		await loc.scrollIntoViewIfNeeded().catch(() => {});
		const b = await loc.boundingBox();
		assert.ok(b, 'tap target is visible');
		const x = b.x + b.width / 2, y = b.y + b.height / 2;
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await p.waitForTimeout(250);
	};
	await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
	await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
	await o.eval((app) => app.emulateMobile(true));
	await p.waitForTimeout(1200);
	try {
		assert.ok(await p.evaluate(() => matchMedia('(pointer: coarse)').matches), 'coarse pointer under touch emulation');

		// HP pad: tap the HP, key in 15, Damage. Medium armor takes 10 off.
		await o.eval(async (app, plugin) => {
			await plugin.runtime('nimble').activateEncounterView(true);
			await plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin Taskmaster').monster, undefined, 1);
		});
		await p.waitForTimeout(400);
		const before = (await creatures(o)).find(c => c.label.startsWith('Goblin Taskmaster'));
		await tap(p.locator(`${T} .creature-item`).filter({ hasText: 'Goblin Taskmaster' }).locator('.hp-display'));
		assert.equal(await p.locator('.nimble-hp-pad').count(), 1, 'HP calculator opens on tap');
		for (const k of ['1', '5']) await tap(p.locator('.hp-pad-keys button', { hasText: exact(k) }));
		assert.match(await p.locator('.hp-pad-preview').innerText(), /15 − 10 \(Medium armor\) = 5/);
		assert.equal(await p.locator('.nimble-hp-pad.is-sheet').count(), 1, 'a bottom sheet on phones');
		await tap(p.locator('.hp-pad-apply'));
		const after = (await creatures(o)).find(c => c.label.startsWith('Goblin Taskmaster'));
		assert.equal(after.hp, before.hp - 5);

		// The condition picker is a bottom sheet: tap the row to put it on the card, then its condition button.
		await tap(p.locator(`${T} .creature-item`).filter({ hasText: 'Goblin Taskmaster' }).locator('.creature-label'));
		await tap(p.locator(`${T} .ev-card.creature-item`).filter({ hasText: 'Goblin Taskmaster' }).locator('.add-condition-btn'));
		assert.equal(await p.locator('.nimble-popover.is-sheet').count(), 1, 'popover is a sheet on phones');
		await p.evaluate(() => document.querySelectorAll('.nimble-popover').forEach(n => n.remove()));

		// Narrow compendium: list → monster → back; filters behind a toggle.
		await o.eval(async (app, plugin) => { await plugin.runtime('nimble').openBestiary(); });
		await p.waitForTimeout(500);
		const layout = p.locator('.nimble-compendium .nimble-cmpx-layout');
		assert.match(await layout.getAttribute('class'), /is-narrow/);
		assert.equal(await p.locator('.nimble-compendium .nimble-cmpx-panel').isVisible(), false, 'filters start collapsed');
		assert.notEqual(await p.evaluate(() => document.activeElement?.className ?? ''), 'nimble-cmpx-input', 'no keyboard popping up on open');
		const third = p.locator('.nimble-compendium .nimble-cmpx-row[data-id]').nth(2);
		const thirdName = await third.locator('.nimble-cmpx-row-name > span:first-child').textContent();
		await tap(third);
		assert.match(await layout.getAttribute('class'), /show-detail/);
		assert.equal(await p.locator('.nimble-compendium .nimble-cmpx-list').isVisible(), false);
		assert.equal(await p.locator('.nimble-compendium .nimble-cmpx-detail .monster-name').textContent(), thirdName);
		await tap(p.locator('.nimble-compendium .nimble-cmpx-detail .bestiary-back'));
		assert.doesNotMatch(await layout.getAttribute('class'), /show-detail/);
		await tap(p.locator('.nimble-compendium .nimble-cmpx-filter'));
		assert.equal(await p.locator('.nimble-compendium .nimble-cmpx-panel').isVisible(), true);
		await o.eval((app) => app.workspace.getLeavesOfType('nimble-bestiary').forEach(l => l.detach()));

		// Map: two-finger pinch zooms in; a tap on a pin opens its card.
		await o.eval(async (app) => {
			const c = document.createElement('canvas'); c.width = 800; c.height = 600;
			const g = c.getContext('2d'); g.fillStyle = '#556'; g.fillRect(0, 0, 800, 600);
			const blob = await new Promise(r => c.toBlob(r, 'image/png'));
			if (!app.vault.getAbstractFileByPath('touch-map.png')) await app.vault.createBinary('touch-map.png', await blob.arrayBuffer());
			const md = '```nimble-map\nimage: [[touch-map.png]]\npins:\n- 20, 20 | Gate | | place\n```\n';
			const f = app.vault.getAbstractFileByPath('Touch Map.md') || await app.vault.create('Touch Map.md', md);
			await app.workspace.getLeaf(false).openFile(f, { state: { mode: 'preview' } });
		});
		await p.waitForTimeout(900);
		const vp = p.locator(`${R} .nimble-map-viewport`);
		const scale = () => p.evaluate((r) => Number(/scale\(([\d.]+)\)/.exec(document.querySelector(`${r} .nimble-map-stage`).style.transform)?.[1] ?? 0), R);
		const s0 = await scale();
		assert.ok(s0 > 0, 'map fitted');
		const b = await vp.boundingBox();
		const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 20, y: cy, id: 1 }, { x: cx + 20, y: cy, id: 2 }] });
		for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 20 - i * 12, y: cy, id: 1 }, { x: cx + 20 + i * 12, y: cy, id: 2 }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		const s1 = await scale();
		assert.ok(s1 > s0 * 2, `pinch zooms in (${s0} → ${s1})`);
		await o.eval((app, plugin) => document.querySelector('.markdown-reading-view .nimble-map-viewport').focus());
		await p.keyboard.press('0'); // fit again so the pin is on screen
		await tap(p.locator(`${R} .nimble-map-pin`).first());
		assert.equal(await p.locator('.nimble-popover.nimble-pin-card').count(), 1, 'tapping a pin opens its card');
		assert.equal(await p.locator('.menu').count(), 0, 'no stray long-press menu');
	} finally {
		await p.evaluate(() => document.querySelectorAll('.nimble-popover, .modal-container, .menu').forEach(n => n.remove()));
		await o.eval((app) => app.emulateMobile(false));
		await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
		await cdp.send('Emulation.clearDeviceMetricsOverride');
		await p.waitForTimeout(800);
		await o.eval(async (app) => { for (const f of ['Touch Map.md', 'touch-map.png']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); } });
	}
});

test('3D dice: an attack roll animates, then the notice shows the result', async (o) => {
	await resetEncounter(o);
	const supported = await o.page.evaluate(() => { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); });
	if (!supported) { console.log('      (skipped: no WebGL in this run)'); return; }
	await o.eval(async (app, plugin) => {
		plugin.settings.dice3d = true;
		document.querySelectorAll('.notice').forEach(n => n.remove());
		plugin.rollDice('3d6+2', 'Dice test', 'attack');
	});
	await o.waitFor(async () => (await o.page.locator('canvas.nimble-dice3d-overlay').count()) === 1, { what: 'the 3D dice overlay' });
	assert.equal(await o.page.locator('.nimble-roll-notice').count(), 0, 'the notice waits for the dice');
	await o.waitFor(async () => (await o.page.locator('.nimble-roll-notice').count()) === 1, { what: 'the roll notice after landing', timeout: 8000 });
	assert.match(await o.page.locator('.nimble-roll-notice').innerText(), /Dice test/);
	// Dice are the top layer, above modals, notices and menus.
	const layers = await o.page.evaluate(() => {
		const z = (sel) => { const el = document.querySelector(sel); return el ? Number(getComputedStyle(el).zIndex) : null; };
		const probe = (cls) => { const d = document.createElement('div'); d.className = cls; document.body.appendChild(d); const v = Number(getComputedStyle(d).zIndex); d.remove(); return v; };
		return { dice: z('canvas.nimble-dice3d-overlay'), modal: probe('modal-container'), notice: probe('notice-container'), menu: probe('menu') };
	});
	assert.ok(layers.dice > layers.modal && layers.dice > layers.notice && layers.dice > layers.menu, `dice above everything ${JSON.stringify(layers)}`);
	// The overlay fades away afterwards and never blocks clicks.
	assert.equal(await o.page.evaluate(() => getComputedStyle(document.querySelector('canvas.nimble-dice3d-overlay') ?? document.body).pointerEvents), 'none');
	await o.waitFor(async () => (await o.page.locator('canvas.nimble-dice3d-overlay').count()) === 0, { what: 'the overlay to go away', timeout: 8000 });
	await o.eval((app, plugin) => { plugin.settings.dice3d = false; document.querySelectorAll('.notice').forEach(n => n.remove()); });
});

test('NPC card: empty portrait slot, choose an image, secret blur, lightbox, panel avatar', async (o) => {
	await resetEncounter(o);
	// A 2×3 PNG, so the image has a real size to lay out.
	const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAFklEQVR4nGP4z8Dwn4GBgYGJAQoYGAAeBgEEhSb/JAAAAABJRU5ErkJggg==';
	await o.eval(async (app, plugin, png) => {
		for (const f of ['Campaigns/Card/NPCs/Marta Hale.md', 'Campaigns/Card/Assets/marta.png', 'Campaigns/Card/Card.md']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); }
		for (const d of ['Campaigns', 'Campaigns/Card', 'Campaigns/Card/NPCs', 'Campaigns/Card/Assets']) if (!app.vault.getAbstractFileByPath(d)) await app.vault.createFolder(d);
		await app.vault.create('Campaigns/Card/Card.md', '---\nnimble: campaign\n---\n');
		const bin = Uint8Array.from(atob(png), c => c.charCodeAt(0));
		await app.vault.createBinary('Campaigns/Card/Assets/marta.png', bin.buffer);
		await app.vault.create('Campaigns/Card/NPCs/Marta Hale.md', '---\nnimble: npc\nrole: Miller\'s widow\n---\n```nimble-npc\nlook: Soot on her apron\nwants: The mill back\nvoice:\nsecret: She sold the water rights\n```\n\nShe runs the mill.\n');
	}, PNG);
	// Active before its note is opened: opening it would make it active, which redraws the card mid-test.
	await o.waitFor(() => o.eval((app, plugin) => plugin.campaigns.campaigns.some(c => c.folder === 'Campaigns/Card')), { what: 'the campaign indexed' });
	await o.eval((app, plugin) => plugin.campaigns.setActive('Campaigns/Card'));
	await o.openFile('Campaigns/Card/NPCs/Marta Hale.md', 'preview');
	const cardEl = o.page.locator(`${R} .nimble-npc-card`);
	await o.waitFor(async () => (await cardEl.count()) === 1, { what: 'the NPC card' });
	assert.equal(await cardEl.locator('.nimble-npc-name').innerText(), 'Marta Hale', 'name from the note title');
	assert.match(await cardEl.locator('.nimble-npc-role').innerText(), /miller's widow/i, 'role from properties');
	assert.equal(await cardEl.locator('.nimble-npc-field').count(), 4);
	assert.equal(await cardEl.locator('.nimble-npc-value.is-empty').count(), 1, 'empty voice shows a dash');
	assert.equal(await cardEl.locator('.nimble-npc-portrait.is-empty').count(), 1, 'no portrait yet: an add slot');

	// Secret starts blurred and reveals on click.
	const secret = cardEl.locator('.nimble-npc-field.is-secret');
	assert.notEqual(await secret.locator('.nimble-npc-value').evaluate(el => getComputedStyle(el).filter), 'none');
	await secret.locator('.nimble-npc-value').click();
	await o.waitFor(async () => (await secret.locator('.nimble-npc-value').evaluate(el => getComputedStyle(el).filter)) === 'none', { what: 'the secret to unblur' });

	// Choose an image from the vault through the slot's menu.
	await cardEl.locator('.nimble-npc-portrait').click();
	await o.page.locator('.menu .menu-item', { hasText: 'Choose from vault' }).click();
	await o.page.keyboard.type('marta.png', { delay: 10 });
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => /portrait: "?\[\[.*marta\.png\]\]/.test(await o.eval((app) => app.vault.adapter.read('Campaigns/Card/NPCs/Marta Hale.md'))), { what: 'the portrait property' });
	const img = o.page.locator(`${R} .nimble-npc-card .nimble-npc-portrait img`);
	await o.waitFor(async () => (await img.count()) === 1 && await img.evaluate(el => el.complete && el.naturalWidth > 0), { what: 'the portrait to render' });

	// Click to enlarge.
	await o.page.locator(`${R} .nimble-npc-card .nimble-npc-portrait`).click();
	const modal = o.page.locator('.modal.nimble-portrait-modal');
	await o.waitFor(async () => (await modal.count()) === 1, { what: 'the portrait lightbox' });
	assert.match(await modal.locator('.nimble-portrait-caption').innerText(), /Marta Hale/);
	await o.page.keyboard.press('Escape');

	// Campaign panel shows the portrait as the NPC's avatar.
	await o.eval(async (app, plugin) => { await plugin.campaigns.setActive('Campaigns/Card'); await plugin.openCampaignView(); });
	const avatar = o.page.locator('.campaign-note[data-path="Campaigns/Card/NPCs/Marta Hale.md"] .campaign-note-avatar img');
	await o.waitFor(async () => (await avatar.count()) === 1, { what: 'the panel avatar' });

	// Narrow places keep the card readable: Obsidian's page preview (Cmd/Ctrl + hover) is about 370px wide inside.
	await o.eval(async (app) => {
		const x = app.vault.getAbstractFileByPath('Campaigns/Card/Hello.md');
		if (x) await app.vault.delete(x);
		await app.vault.create('Campaigns/Card/Hello.md', 'Ask [[Marta Hale]] about the mill.\n\n![[Marta Hale]]\n');
	});
	await o.openFile('Campaigns/Card/Hello.md', 'preview');
	const npcLink = o.page.locator(`${R} a.internal-link`, { hasText: 'Marta Hale' }).first();
	await npcLink.waitFor();
	const popCard = o.page.locator('.popover.hover-popover .nimble-npc-card');
	await o.waitFor(async () => {
		if (await popCard.count()) return true;
		await o.page.mouse.move(5, 5);
		await o.page.keyboard.down('Meta');
		await npcLink.hover();
		await o.page.waitForTimeout(900);
		await o.page.keyboard.up('Meta');
		return (await popCard.count()) > 0;
	}, { what: 'the page preview of the NPC note', interval: 100 });
	const readable = (loc) => loc.evaluate((card) => {
		const box = (sel) => card.querySelector(sel).getBoundingClientRect();
		const c = card.getBoundingClientRect();
		return {
			card: Math.round(c.width), portrait: Math.round(box('.nimble-npc-portrait').width),
			name: Math.round(box('.nimble-npc-name').width), nameLines: Math.round(box('.nimble-npc-name').height / parseFloat(getComputedStyle(card.querySelector('.nimble-npc-name')).lineHeight)),
			value: Math.round(box('.nimble-npc-value').width), inside: box('.nimble-npc-value').right <= c.right + 1,
		};
	});
	const inPop = await readable(popCard);
	await o.page.screenshot({ path: join(ARTIFACTS, 'npc-card-hover-preview.png') });
	assert.ok(inPop.card < 420, `the preview is a narrow place: ${JSON.stringify(inPop)}`);
	assert.ok(inPop.portrait < inPop.card / 2, `the portrait leaves room for the text: ${JSON.stringify(inPop)}`);
	assert.ok(inPop.value > inPop.card / 2 && inPop.inside, `rows have room to read: ${JSON.stringify(inPop)}`);
	assert.equal(inPop.nameLines, 1, `the name sits on one line: ${JSON.stringify(inPop)}`);
	await o.page.mouse.move(5, 5);
	await o.page.keyboard.press('Escape');
	// The same card embedded in another note (![[Marta Hale]]) at full width keeps the wide layout.
	const embedded = o.page.locator(`${R} .markdown-embed .nimble-npc-card`);
	await o.waitFor(async () => (await embedded.count()) === 1, { what: 'the embedded card' });
	const wide = await readable(embedded);
	assert.ok(wide.card > 420 && wide.value > 150, `embedded card is readable: ${JSON.stringify(wide)}`);

	// Live Preview renders the card too.
	await o.openFile('Campaigns/Card/NPCs/Marta Hale.md', 'source');
	await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: ed.lastLine(), ch: 0 }); });
	await o.waitFor(async () => (await o.page.locator(`${S} .nimble-npc-card img`).count()) === 1, { what: 'the card in Live Preview' });
	// Left behind, a lone campaign is made active again by the next change to any note, redrawing every open one mid-test.
	await endCampaign(o, 'Card');
});
