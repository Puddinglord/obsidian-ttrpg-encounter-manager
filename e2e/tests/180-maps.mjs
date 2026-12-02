// Map pins and the tokens a campaign's game puts on a map.

import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { resetEncounter } from '../lib/helpers.mjs';

test('map pins: a click shows the note in a quick look over the map; Cmd/Ctrl-click opens the page', async (o) => {
	await resetEncounter(o);
	const M = '.workspace-leaf.mod-active .markdown-reading-view';
	try {
		await o.eval(async (app) => {
			for (const f of ['Pin Map.md', 'Pin NPC.md']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); }
			const c = document.createElement('canvas'); c.width = 400; c.height = 300;
			c.getContext('2d').fillRect(0, 0, 400, 300);
			const blob = await new Promise(r => c.toBlob(r, 'image/png'));
			if (!app.vault.getAbstractFileByPath('pin-map.png')) await app.vault.createBinary('pin-map.png', await blob.arrayBuffer());
			await app.vault.create('Pin NPC.md', '---\nnimble: npc\nrole: Ferryman\n---\nHe ferries smugglers.\n');
			await app.vault.create('Pin Map.md', '```nimble-map\nimage: [[pin-map.png]]\npins:\n- 50, 50 | The ferryman | [[Pin NPC]] | npc\n```\n');
		});
		await o.openFile('Pin Map.md', 'preview');
		// The pin's own box is a point; its badge is what you click.
		const pin = o.page.locator(`${M} .nimble-map-pin .nimble-map-pin-inner`).first();
		await o.waitFor(() => o.page.evaluate((M) => { const img = document.querySelector(`${M} .nimble-map img`); return !!img && img.naturalWidth > 0; }, M), { what: 'the map image' });
		await pin.waitFor({ state: 'visible', timeout: 10000 });
		// Show pin labels shows them (a small image counts as zoomed out; a label without a key still shows), and hides them.
		const label = o.page.locator(`${M} .nimble-map-pin .pin-label-full`).first();
		const toggle = o.page.locator(`${M} .nimble-map-btn[aria-label="Show pin labels"]`);
		assert.equal(await label.isVisible(), true, 'labels show by default');
		await toggle.click();
		await o.waitFor(async () => !(await label.isVisible()), { what: 'labels hidden' });
		await toggle.click();
		await o.waitFor(() => label.isVisible(), { what: 'labels back' });
		await pin.click();
		await o.waitFor(async () => (await o.page.locator('.modal-container .modal').count()) === 1, { what: 'a quick look' });
		assert.match(await o.page.locator('.modal-container .modal').innerText(), /Pin NPC|ferries smugglers/);
		assert.equal(await o.eval((app) => app.workspace.getActiveFile()?.path), 'Pin Map.md', 'still on the map');
		await o.page.keyboard.press('Escape');
		await o.waitFor(async () => (await o.page.locator('.modal-container').count()) === 0, { what: 'quick look closed' });
		await pin.click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
		await o.waitFor(async () => (await o.eval((app) => app.workspace.getLeavesOfType('markdown').some(l => l.view.file?.path === 'Pin NPC.md'))), { what: 'the page in a new tab' });
	} finally {
		await o.eval(async (app) => {
			app.workspace.getLeavesOfType('markdown').filter(l => l.view.file?.path === 'Pin NPC.md').forEach(l => l.detach());
			document.querySelectorAll('.modal-container').forEach(n => n.remove());
			for (const f of ['Pin Map.md', 'Pin NPC.md', 'pin-map.png']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); }
		});
	}
});

test('map tokens come from the campaign\'s game: Nimble\'s encounter, then 5e\'s fight', async (o) => {
	await resetEncounter(o);
	const C = 'Campaigns/Token Coast';
	const M = '.workspace-leaf.mod-active .markdown-reading-view';
	const trayNames = () => o.page.locator(`${M} .nimble-map-token.in-tray .nimble-map-token-name`).allInnerTexts();
	const openMap = async (path) => {
		await o.openFile(path, 'preview');
		const btn = o.page.locator(`${M} .nimble-map-btn[aria-label="Show the current encounter as tokens"]`);
		await btn.waitFor({ timeout: 5000 });
		await btn.click();
	};
	try {
		await o.eval(async (app, plugin, C) => {
			const c = document.createElement('canvas'); c.width = 400; c.height = 300;
			c.getContext('2d').fillRect(0, 0, 400, 300);
			const blob = await new Promise(r => c.toBlob(r, 'image/png'));
			if (!app.vault.getAbstractFileByPath('token-map.png')) await app.vault.createBinary('token-map.png', await blob.arrayBuffer());
			const md = '```nimble-map\nimage: [[token-map.png]]\n```\n';
			for (const f of ['Token Map.md', C]) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x, true); }
			await app.vault.create('Token Map.md', md);
		}, C);

		// Nimble (a map outside any campaign): the active campaign's Nimble encounter. Each campaign keeps its
		// own fight, so the goblin goes in once the map is open and whichever campaign is active has settled.
		await o.openFile('Token Map.md', 'preview');
		await o.page.waitForTimeout(300);
		await o.eval(async (app, plugin) => {
			const nb = plugin.runtime('nimble');
			await nb.addToEncounter(nb.index.get('Goblin Boss').monster, 'Bestiary/Goblin Boss.md', 1);
		});
		await openMap('Token Map.md');
		await o.waitFor(async () => (await trayNames()).some(n => /^Goblin Boss/.test(n)), { what: 'the Nimble encounter in the tray' });

		// 5e: Run the fight, and the 5e campaign's map shows its fighters, not Nimble's.
		await o.eval(async (app, plugin, C) => {
			await plugin.campaigns.createCampaign({ name: 'Token Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Ambush.md`, '```nimble-encounter\nname: Bridge\nmonsters:\n- 2 `5e:Goblin Warrior`\n```\n');
			await app.vault.create(`${C}/Bridge Map.md`, '```nimble-map\nimage: [[token-map.png]]\n```\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, `${C}/Ambush.md`)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(`${C}/Ambush.md`, 'preview');
		const block = o.page.locator(`${M} .dnd5e-encounter`);
		await block.locator('button', { hasText: 'Run' }).waitFor();
		await block.locator('button', { hasText: 'Run' }).click();
		await o.waitFor(() => o.eval((app, plugin) => { const f = plugin.runtime('dnd5e').fights.fight; return f.name === 'Bridge' && f.combatants.length === 2; }), { what: 'the 5e fight' });
		await openMap(`${C}/Bridge Map.md`);
		await o.waitFor(async () => {
			const n = await trayNames();
			return n.length === 2 && n.every(x => /^Goblin Warrior/.test(x));
		}, { what: '5e fighters in the tray' });
		await o.waitFor(async () => (await o.page.locator(`${M} .nimble-map-tray-title`).innerText().catch(() => '')) === 'Bridge', { what: 'the 5e fight\'s name over the tray' });
		// A change in the fight redraws the tokens.
		await o.eval((app, plugin) => { plugin.runtime("dnd5e").fights.change(f => { f.combatants[0].hp = 0; }); });
		await o.waitFor(async () => (await o.page.locator(`${M} .nimble-map-token.in-tray.is-down`).count()) === 1, { what: 'the downed goblin' });
	} finally {
		await o.eval(async (app, plugin, C) => {
			for (const f of ['Token Map.md', C]) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x, true); }
			if (plugin.settings.activeCampaign) await plugin.campaigns.setActive(null);
		}, C);
	}
});
