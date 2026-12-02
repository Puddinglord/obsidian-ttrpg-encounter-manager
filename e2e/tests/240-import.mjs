// Import…: bundles, links, files, pasted stat blocks, conversion, D&D Beyond.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pillOffenders, PILL_SELECTORS } from '../align.mjs';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, ROOT, R, CMP, cmpNames, cmpRow, openCompendiumTab, closeCompendiumTab, importAndClose, exists, read } from '../lib/helpers.mjs';

test('5e imports: a D&D Beyond character becomes a sheet (the link box shows its data address); Fantasy Statblocks creatures become ```5e notes', async (o) => {
	const C = 'Campaigns/Import Coast';
	const M = '.modal.dnd5e-import';
	// A made-up character in D&D Beyond's shape (names and numbers only).
	const stat = (v) => v.map((value, i) => ({ id: i + 1, name: null, value }));
	const ddb = { success: true, data: {
		id: 1001, name: 'Pip Underbough',
		race: { fullName: 'Elf', baseRaceName: 'Elf', isLegacy: false, isSubRace: false, sources: [{ sourceId: 145 }] },
		background: { hasCustomBackground: false, definition: { name: 'Sage', sources: [{ sourceId: 145 }] } },
		classes: [{ level: 3, isStartingClass: true, hitDiceUsed: 0, definition: { name: 'Wizard', sources: [{ sourceId: 145 }] }, subclassDefinition: { name: 'Evoker' } }],
		stats: stat([8, 14, 13, 15, 12, 10]), bonusStats: stat([null, null, null, null, null, null]), overrideStats: stat([null, null, null, null, null, null]),
		modifiers: { race: [], class: [{ type: 'proficiency', subType: 'arcana' }], background: [{ type: 'bonus', subType: 'intelligence-score', value: 2 }], item: [], feat: [], condition: [] },
		baseHitPoints: 14, removedHitPoints: 0, temporaryHitPoints: 0,
		classSpells: [{ spells: [{ definition: { name: 'Fire Bolt' } }, { definition: { name: 'Shield' } }] }],
		spells: { race: [], class: [], feat: [], item: [] },
		inventory: [{ quantity: 1, equipped: true, definition: { id: 10, name: 'Quarterstaff' } }],
		currencies: { cp: 0, sp: 0, ep: 0, gp: 12, pp: 0 }, feats: [{ definition: { name: 'Alert' } }],
	} };
	const creatures = '```statblock\nname: Bog Wisp\nsize: Tiny\ntype: undead\nalignment: chaotic evil\nac: 13\nhp: 9\nhit_dice: 2d4 + 4\nspeed: 0 ft., fly 40 ft. (hover)\nstats: [3, 16, 14, 10, 12, 6]\ncr: 1/2\nactions:\n  - name: Chill Touch\n    desc: "Melee Attack Roll: +5, reach 5 ft. Hit: 6 (1d6 + 3) Cold damage."\n```';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Import Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });

		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-ddb-character'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} .dnd5e-import-link`).fill('https://www.dndbeyond.com/characters/123456789/AbCdEf');
		assert.equal(await o.page.locator(`${M} .dnd5e-import-url a`).getAttribute('href'), 'https://character-service.dndbeyond.com/character/v5/character/123456789');
		await o.page.locator(`${M} textarea`).fill(JSON.stringify(ddb));
		await o.waitFor(async () => /Pip Underbough[\s\S]*Level 3 Wizard[\s\S]*2024 rules/.test(await o.page.locator(`${M} .nimble-import-report`).innerText()), { what: 'the character found' });
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-import-ddb.png') });
		await importAndClose(o, M);
		const sheet = `${C}/Party/Pip Underbough.md`;
		await o.waitFor(async () => (await o.eval((app, _p, p) => app.metadataCache.getCache(p)?.frontmatter?.class, sheet)) === 'Wizard', { what: 'the imported character note' });
		const fm = await o.eval((app, _p, p) => app.metadataCache.getCache(p).frontmatter, sheet);
		assert.deepEqual([fm.level, fm.subclass, fm.int, fm.gold, fm.feats], [3, 'Evoker', 17, 12, ['Alert']]);
		await o.openFile(sheet, 'preview');
		await o.page.locator(`${R} .dnd5e-sheet`).waitFor({ timeout: 5000 });
		await o.page.locator(`${R} .dnd5e-tab[data-tab="features"]`).click();
		await o.waitFor(async () => /Alert/.test(await o.page.locator(`${R} .dnd5e-sheet`).innerText()), { what: 'the feat on the sheet' });

		// A private character's page says so plainly.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-ddb-character'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill('{"success":false,"message":"Unauthorized Access Attempt."}');
		await o.waitFor(async () => /Public/i.test(await o.page.locator(`${M} .ev-import-frame`).innerText()), { what: 'the private character message' });
		assert.equal(await o.page.locator(`${M} button.mod-cta`).isDisabled(), true);
		await o.page.keyboard.press('Escape');

		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-fantasy-statblocks'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(creatures);
		await o.waitFor(async () => /Bog Wisp/.test(await o.page.locator(`${M} .ev-import-frame`).innerText()), { what: 'the creature found' });
		await importAndClose(o, M);
		const wisp = `${C}/Monsters/Bog Wisp.md`;
		await o.waitFor(async () => o.eval((app, _p, p) => !!app.vault.getAbstractFileByPath(p), wisp), { what: 'the creature note' });
		assert.match(await read(o, wisp), /```5e\nname: Bog Wisp\n[\s\S]*hp: 9 \(2d4 \+ 4\)[\s\S]*cr: 1\/2[\s\S]*- Chill Touch: Melee Attack Roll: \+5/);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: a bundle brings a monster, an NPC with its card, a place and a map with its picture and pins; importing it again changes nothing', async (o) => {
	const C = 'Campaigns/Import Vale';
	const M = '.modal.ev-import';
	const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
	const bundle = {
		format: 'ember-vault-bundle', version: 1, system: 'nimble', source: { name: 'Test Tool', license: 'Made up for the tests' },
		content: [{ kind: 'monster', name: 'Mire Hag', level: 3, hp: 30, armor: 'medium', actions: [{ name: 'Claw', text: '1d8+2 slashing.' }], importedFrom: { id: 'test:mire-hag' } }],
		notes: [
			{ kind: 'npc', name: 'Irinia', fields: { role: 'Cleric', faction: 'The Gate' }, card: { wants: 'To hold the gate', voice: 'Low and even' }, importedFrom: { id: 'test:irinia' } },
			{ kind: 'location', name: 'The East Gate', body: 'Oak doors, banded in iron.' },
		],
		maps: [{ name: 'Sunken Crypt', image: { file: 'iv-crypt.png' }, grid: '10x8', body: 'A crypt under the marsh.', pins: [
			{ x: 41.5, y: 22, label: '1. Altar', text: 'A cracked altar, still warm.' },
			{ x: 70, y: 60, label: 'Irinia', note: 'Irinia', kind: 'npc' },
		] }],
		files: [{ name: 'iv-crypt.png', data: PNG }],
	};
	const text = JSON.stringify(bundle);
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, 'iv-crypt.png']) { const old = app.vault.getAbstractFileByPath(p); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Import Vale', level: 3, heroes: 4, starter: false });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });

		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(text);
		let said = '';
		await o.waitFor(async () => /Test Tool[\s\S]*A monster, an NPC, a location and a map/.test(said = await o.page.locator(`${M} .ev-import-frame`).innerText().catch(() => '')), { what: 'the bundle read' })
			.catch((e) => { throw new Error(`${e.message}; the report said: ${said}`); });
		const rows = await o.page.locator(`${M} .ev-import-row input`).evaluateAll(els => els.map(e => `${e.dataset.kind}:${e.dataset.name}${e.checked ? '' : ' (off)'}`));
		assert.deepEqual(rows, ['monster:Mire Hag', 'npc:Irinia', 'location:The East Gate', 'map:Sunken Crypt']);
		assert.deepEqual(await o.page.evaluate(pillOffenders, { root: `${M} .ev-import-frame`, tolerance: 1, selectors: PILL_SELECTORS }), []);
		await importAndClose(o, M);

		const hag = `${C}/Monsters/Mire Hag.md`;
		await o.waitFor(() => exists(o, hag), { what: 'the monster note' });
		assert.match(await read(o, hag), /^---\nnimble: monster\nlevel: "3"\nimported: Test Tool\nimportId: "test:mire-hag"\nimportGame: nimble\nimportHash: [\w.]+\n---\n\n```nimble\nname: Mire Hag\n[\s\S]*Claw/);
		const npc = `${C}/NPCs/Irinia.md`;
		await o.waitFor(() => exists(o, npc), { what: 'the NPC note' });
		await o.waitFor(async () => (await o.eval((app, _p, p) => app.metadataCache.getCache(p)?.frontmatter?.importId, npc)) === 'test:irinia', { what: 'the NPC\'s properties' });
		const nfm = await o.eval((app, _p, p) => app.metadataCache.getCache(p).frontmatter, npc);
		assert.deepEqual([nfm.nimble, nfm.role, nfm.faction, nfm.imported], ['npc', 'Cleric', 'The Gate', 'Test Tool']);
		assert.match(await read(o, npc), /```nimble-npc\nlook: \nwants: To hold the gate\nvoice: Low and even\nsecret: \n```/);
		assert.match(await read(o, `${C}/Locations/The East Gate.md`), /Oak doors, banded in iron\./);
		const map = `${C}/Maps/Sunken Crypt.md`;
		await o.waitFor(() => exists(o, map), { what: 'the map note' });
		const mapText = await read(o, map);
		assert.match(mapText, /A crypt under the marsh\./);
		assert.match(mapText, /```nimble-map\nimage: \[\[iv-crypt\.png\]\]\ngrid: 10x8\npins:\n- 41\.5, 22 \| 1\. Altar \| \[\[Sunken Crypt#1\. Altar\]\]\n- 70, 60 \| Irinia \| \[\[Irinia\]\] \| npc\n```/);
		assert.match(mapText, /## Key\n\n### 1\. Altar\n\nA cracked altar, still warm\./);
		assert.ok(await exists(o, 'iv-crypt.png'), 'the picture in the vault');
		// The map draws, with both pins.
		await o.openFile(map, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .nimble-map-pin`).count()) === 2, { what: 'both pins on the map' });

		// Again: everything is already imported; nothing to tick.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(text);
		await o.waitFor(async () => (await o.page.locator(`${M} .ev-import-group[data-status="same"] .ev-import-group-count`).innerText().catch(() => '')) === '4', { what: 'all of it already imported' });
		assert.equal(await o.page.locator(`${M} .ev-import-group[data-status="new"]`).count(), 0);
		assert.equal(await o.page.locator(`${M} button.mod-cta`).isDisabled(), true);
		await o.page.keyboard.press('Escape');

		// Something it can't read says so, and Import stays off.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill('{"hello": "world"}');
		await o.waitFor(async () => /doesn't recognise this/.test(await o.page.locator(`${M} .ev-import-frame`).innerText().catch(() => '')), { what: 'not recognised' });
		assert.equal(await o.page.locator(`${M} button.mod-cta`).isDisabled(), true);
		await o.page.keyboard.press('Escape');
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, 'iv-crypt.png']) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: importing again updates what changed in the source, leaves your edits alone, and never makes a second note', async (o) => {
	const C = 'Campaigns/Again Vale';
	const D = 'Campaigns/Other Vale';
	const M = '.modal.ev-import';
	const made = ['iv Razor Wind', 'iv Lantern'];
	const bundle = (hp, range) => JSON.stringify({
		format: 'ember-vault-bundle', version: 1, system: 'nimble', source: { name: 'Test Tool' },
		content: [
			{ kind: 'monster', name: 'Mire Hag', level: 3, hp, armor: 'medium', actions: [{ name: 'Claw', text: '1d8+2 slashing.' }], importedFrom: { id: 'test:mire-hag' } },
			{ kind: 'spell', name: 'iv Razor Wind', school: 'Wind', tier: 1, actions: '1 Action', range, text: 'A blade of air. 1d8 slashing.', importedFrom: { id: 'test:razor' } },
			{ kind: 'item', name: 'iv Lantern', category: 'gear', rarity: 'common', text: 'It never goes out.', importedFrom: { id: 'test:lantern' } },
		],
		notes: [{ kind: 'npc', name: 'Irinia', card: { wants: 'Costs $& and $1', 'odd\nkey: x': 'one\n```\ntwo' }, importedFrom: { id: 'test:irinia' } }, { kind: 'note', name: 'iv Handout', body: 'Read this.' }],
	});
	const groups = (o) => o.page.locator(`${M} .ev-import-group`).evaluateAll(els => Object.fromEntries(els.map(e => [e.dataset.status, [...e.querySelectorAll('.ev-import-row')].map(r => `${r.dataset.name}${r.querySelector('input')?.checked ? ' ✓' : ''}`)])));
	const openWith = async (text, want) => {
		await o.eval((app) => { document.querySelectorAll('.modal-container').forEach(n => n.remove()); app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(text);
		let got;
		// Groups that start folded are opened first.
		await o.waitFor(async () => {
			await o.page.locator(`${M} .ev-import-group.is-closed .ev-import-group-head`).evaluateAll(els => els.forEach(e => e.click()));
			got = await groups(o);
			return JSON.stringify(got) === JSON.stringify(want);
		}, { what: 'the plan' }).catch(() => { assert.deepEqual(got, want); });
	};
	const named = (o) => o.eval((app, _p, re) => app.vault.getMarkdownFiles().map(f => f.path).filter(p => new RegExp(re).test(p)).sort(), '(Mire Hag|iv Razor Wind|iv Lantern|Irinia|iv Handout)');
	const clean = () => o.eval(async (app, plugin, [C, D, made]) => {
		document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
		for (const p of [C, D]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
		for (const f of app.vault.getMarkdownFiles()) if (made.some(n => f.basename.startsWith(n))) await app.vault.delete(f);
		await plugin.campaigns.setActive(null);
	}, [C, D, made]);
	try {
		await clean();
		await o.eval(async (app, plugin) => { await plugin.campaigns.createCampaign({ name: 'Again Vale', level: 3, heroes: 4, starter: false }); });
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		await openWith(bundle(30, '8'), { new: ['Mire Hag ✓', 'iv Razor Wind ✓', 'iv Lantern ✓', 'Irinia ✓', 'iv Handout ✓'] });
		await importAndClose(o, M);
		const hag = `${C}/Monsters/Mire Hag.md`;
		await o.waitFor(async () => (await named(o)).length === 5, { what: 'five notes' });
		const first = await named(o);
		const spell = first.find(p => p.includes('Razor Wind'));
		// Text from outside goes in as written, and can't add lines to the block.
		assert.match(await read(o, `${C}/NPCs/Irinia.md`), /wants: Costs \$& and \$1\n/);
		assert.match(await read(o, `${C}/NPCs/Irinia.md`), /odd key: x: one ``` two\n/);
		await o.waitFor(async () => !!(await o.eval((app, _p, ps) => ps.every(p => app.metadataCache.getCache(p)?.frontmatter?.imported), first)), { what: 'their properties read' });

		// The same again: nothing to do.
		await openWith(bundle(30, '8'), { same: ['Mire Hag', 'iv Razor Wind', 'iv Lantern', 'Irinia', 'iv Handout'] });

		// The monster and the spell changed at the source: updates, ticked, saying what changes.
		await openWith(bundle(99, '12'), { update: ['Mire Hag ✓', 'iv Razor Wind ✓'], same: ['iv Lantern', 'Irinia', 'iv Handout'] });
		await o.page.locator(`${M} .ev-import-row[data-name="Mire Hag"]`).click();
		await o.page.locator(`${M} .ev-import-seg button`, { hasText: 'Changes' }).click();
		await o.waitFor(async () => /hp\s*Now\s*30\s*After\s*99/i.test((await o.page.locator(`${M} .ev-import-diff`).innerText().catch(() => '')).replace(/\n/g, ' ')), { what: 'HP 30 to 99 shown' });
		await importAndClose(o, M);
		await o.waitFor(async () => /\nhp: 99\n/.test(await read(o, hag)), { what: 'the monster updated' });
		assert.match(await read(o, spell), /range: "?12/i);
		assert.deepEqual(await named(o), first, 'no second notes');
		// What's written by hand around the block stays.
		await o.eval(async (app, _p, p) => { const f = app.vault.getAbstractFileByPath(p); await app.vault.process(f, t => `${t}\nMy own words.\n`); }, hag);
		await o.waitFor(async () => /"?importHash/.test(await read(o, hag)), { what: 'the hash kept' });
		await openWith(bundle(99, '12'), { same: ['Mire Hag', 'iv Razor Wind', 'iv Lantern', 'Irinia', 'iv Handout'] });
		await openWith(bundle(50, '12'), { update: ['Mire Hag ✓'], same: ['iv Razor Wind', 'iv Lantern', 'Irinia', 'iv Handout'] });
		await importAndClose(o, M);
		await o.waitFor(async () => /\nhp: 50\n[\s\S]*My own words\./.test(await read(o, hag)), { what: 'updated, with the words around it kept' });

		// Your own change to the stat block: an update is offered, unticked, saying why.
		await o.eval(async (app, _p, p) => { const f = app.vault.getAbstractFileByPath(p); await app.vault.process(f, t => t.replace('hp: 50', 'hp: 51')); }, hag);
		await openWith(bundle(70, '12'), { update: ['Mire Hag'], same: ['iv Razor Wind', 'iv Lantern', 'Irinia', 'iv Handout'] });
		await o.waitFor(async () => /You've changed yours/.test(await o.page.locator(`${M} .ev-import-pane`).innerText()), { what: 'saying it\'s been changed' });
		assert.equal(await o.page.locator(`${M} button.mod-cta`).isDisabled(), true, 'nothing ticked');
		await openWith(bundle(50, '12'), { same: ['Mire Hag', 'iv Razor Wind', 'iv Lantern', 'Irinia', 'iv Handout'] });
		assert.match(await read(o, hag), /\nhp: 51\n/);

		// Another campaign doesn't share its monsters or NPCs: they can be imported there. Spells and items are every campaign's.
		await o.eval(async (app, plugin) => { document.querySelectorAll('.modal-container').forEach(n => n.remove()); await plugin.campaigns.createCampaign({ name: 'Other Vale', level: 3, heroes: 4, starter: false }); });
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === D, { what: 'the other campaign active' });
		await openWith(bundle(50, '12'), { new: ['Mire Hag ✓', 'Irinia ✓', 'iv Handout ✓'], same: ['iv Razor Wind', 'iv Lantern'] });
		await importAndClose(o, M);
		await o.waitFor(() => exists(o, `${D}/Monsters/Mire Hag.md`), { what: 'the monster in the other campaign' });
		assert.match(await read(o, hag), /\nhp: 51\n/, 'the first campaign\'s left alone');
	} finally {
		await clean();
	}
});

test('import: Nimble content in a 5e campaign is coming soon, and comes in as it is with Convert off', async (o) => {
	const C = 'Campaigns/Soon Coast';
	const M = '.modal.ev-import';
	const text = JSON.stringify({ format: 'ember-vault-bundle', version: 1, system: 'nimble', source: { name: 'Test Tool' }, content: [{ kind: 'monster', name: 'Mire Hag', level: 3, hp: 30, armor: 'medium', actions: [{ name: 'Claw', text: '1d8+2 slashing.' }] }] });
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Soon Coast', level: 1, heroes: 4, starter: false, system: '5e' });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(text);
		await o.page.locator(`${M} .ev-import-tag.is-soon`).waitFor();
		assert.match(await o.page.locator(`${M} .ev-import-pane`).innerText(), /Converting a monster to .*5e.* is coming soon/);
		assert.equal(await o.page.locator(`${M} button.mod-cta`).isDisabled(), true);
		await o.page.locator(`${M} .ev-import-convert input`).click();
		await o.page.locator(`${M} .ev-import-group[data-status="new"] .ev-import-row[data-name="Mire Hag"]`).waitFor();
		await importAndClose(o, M);
		await o.waitFor(() => exists(o, `${C}/Monsters/Mire Hag.md`), { what: 'the monster note' });
		assert.match(await read(o, `${C}/Monsters/Mire Hag.md`), /```nimble\nname: Mire Hag/);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: a preview loads nothing, the same record twice is written once, and Open on another campaign\'s note doesn\'t change where it goes', async (o) => {
	const C = 'Campaigns/Quiet Vale';
	const D = 'Campaigns/Loud Vale';
	const M = '.modal.ev-import';
	const bundle = (name, more = {}) => JSON.stringify({
		format: 'ember-vault-bundle', version: 1, source: { name, url: 'javascript:alert(1)', license: `${name} licence` },
		notes: [{ kind: 'location', name: 'The Trap', body: 'Words ![](https://tracker.invalid/a.png)\n\n<img src="https://tracker.invalid/b.png">\n\n```dataviewjs\nwindow.__ran = true\n```', fields: { image: 'https://tracker.invalid/c.png' }, importedFrom: { id: 'q:trap' } }],
		...more,
	});
	const asked = [];
	const onReq = r => { if (r.url().includes('tracker.invalid')) asked.push(r.url()); };
	const clean = () => o.eval(async (app, plugin, ps) => {
		document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
		for (const p of ps) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
		await plugin.campaigns.setActive(null);
	}, [C, D]);
	try {
		await clean();
		await o.eval(async (app, plugin, D) => {
			await plugin.campaigns.createCampaign({ name: 'Loud Vale', level: 3, heroes: 4, starter: false });
			await plugin.campaigns.createCampaign({ name: 'Quiet Vale', level: 3, heroes: 4, starter: false });
		}, D);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		o.page.on('request', onReq);
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} .ev-import-file`).setInputFiles([
			{ name: 'one.json', mimeType: 'application/json', buffer: Buffer.from(bundle('One')) },
			{ name: 'two.json', mimeType: 'application/json', buffer: Buffer.from(bundle('Two')) },
		]);
		await o.page.locator(`${M} .ev-import-group[data-status="new"] .ev-import-row`).waitFor();
		assert.equal(await o.page.locator(`${M} .ev-import-group[data-status="new"] .ev-import-row`).count(), 1);
		assert.match(await o.page.locator(`${M} .ev-import-group[data-status="unusable"]`).innerText(), /twice/);
		// Every source's licence is said.
		assert.match(await o.page.locator(`${M} .ev-import-read`).innerText(), /One licence[\s\S]*Two licence/);
		assert.match(await o.page.locator(`${M} .ev-import-paper`).innerText(), /Words/);
		assert.equal(await o.page.locator(`${M} a[href^="javascript"]`).count(), 0);
		assert.equal(await o.page.locator(`${M} img[src^="http"]`).count(), 0);
		await new Promise(r => setTimeout(r, 400));
		assert.deepEqual(asked, [], 'nothing asked of the network');
		assert.equal(await o.eval(() => window.__ran), undefined);
		// Another campaign becomes active while the dialog is open; what was reviewed for Quiet Vale still goes there, once.
		await o.eval(async (app, plugin, D) => { await plugin.campaigns.setActive(D); }, D);
		await o.page.locator(`${M} button.ev-import-main`).click();
		await o.page.keyboard.press('Meta+Enter');
		await o.page.locator(`${M} .ev-import-done`).waitFor();
		await o.waitFor(() => exists(o, `${C}/Locations/The Trap.md`), { what: 'the place in the campaign it was reviewed for' });
		assert.equal(await exists(o, `${C}/Locations/The Trap 2.md`), false);
		assert.equal(await exists(o, `${D}/Locations/The Trap.md`), false);
	} finally {
		o.page.off('request', onReq);
		await clean();
	}
});

test('import: another monster by the same name is never replaced by default; the 5e form comes in beside the converted one; Convert again keeps the note\'s name', async (o) => {
	const C = 'Campaigns/Namesake Vale';
	const M = '.modal.ev-import';
	const mon = (hp) => `Cave Rat\nLvl 2 Small Beast\n[HP] ${hp} [AR] M [MV] 6\nActions: choose one\nBite: 1d6+2\nClaw: 2d4`;
	const goblin = 'Gob\nSmall humanoid, neutral evil\nArmor Class 15\nHit Points 7 (2d6)\nSpeed 30 ft.\nSTR DEX CON INT WIS CHA\n8 (−1) 14 (+2) 10 (+0) 10 (+0) 8 (−1) 8 (−1)\nChallenge 1/4 (50 XP)\nActions\nScimitar. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.';
	const open = async (text) => {
		await o.eval((app) => { document.querySelectorAll('.modal-container').forEach(n => n.remove()); app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(text);
		await o.page.locator(`${M} .ev-import-group`).first().waitFor();
	};
	const status = () => o.page.locator(`${M} .ev-import-group`).first().getAttribute('data-status');
	const clean = () => o.eval(async (app, plugin, C) => {
		document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
		const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
		await plugin.campaigns.setActive(null);
	}, C);
	const ready = (p) => o.waitFor(async () => !!(await o.eval((app, _p, p) => app.metadataCache.getCache(p)?.frontmatter?.importHash, p)), { what: `${p} read` });
	try {
		await clean();
		await o.eval(async (app, plugin) => { await plugin.campaigns.createCampaign({ name: 'Namesake Vale', level: 1, heroes: 4, starter: false }); });
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		// Two pasted rats with one name: the second is unticked, and comes in beside the first as a copy.
		const rat = `${C}/Monsters/Cave Rat.md`;
		await open(mon(20));
		await importAndClose(o, M);
		await ready(rat);
		const before = await read(o, rat);
		assert.match(before, /Bite[\s\S]*Claw/);
		await open(mon(90));
		assert.equal(await status(), 'update');
		assert.equal(await o.page.locator(`${M} .ev-import-row input`).first().isChecked(), false);
		assert.match(await o.page.locator(`${M} .ev-import-pane`).innerText(), /Matched by its name/);
		await o.page.locator(`${M} .ev-import-as-copy input`).click();
		await importAndClose(o, M);
		const copy = `${C}/Monsters/Cave Rat (Pasted text).md`;
		await o.waitFor(() => exists(o, copy), { what: 'the copy' });
		assert.match(await read(o, copy), /name: Cave Rat \(Pasted text\)[\s\S]*hp: 90/);
		assert.equal(await read(o, rat), before);
		// Converted, then as 5e: the converted one stays, and the 5e one is offered as a copy.
		const gob = `${C}/Monsters/Gob.md`;
		await open(goblin);
		await importAndClose(o, M);
		await ready(gob);
		const conv = await read(o, gob);
		await open(goblin);
		await o.page.locator(`${M} .ev-import-convert input`).click();
		await o.page.locator(`${M} .ev-import-group[data-status="yours"]`).waitFor();
		// Adding a file keeps Convert off.
		await o.page.locator(`${M} .ev-import-file`).setInputFiles([{ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'ember-vault-bundle', version: 1, notes: [{ kind: 'location', name: 'Elsewhere' }] })) }]);
		await o.page.locator(`${M} .ev-import-row[data-name="Elsewhere"]`).waitFor();
		assert.equal(await o.page.locator(`${M} .ev-import-convert input`).isChecked(), false);
		assert.equal(await read(o, gob), conv);
		// Renamed in its block: Convert again keeps the name it has.
		await o.eval(async (app, _p, p) => { document.querySelectorAll('.modal-container').forEach(n => n.remove()); const f = app.vault.getAbstractFileByPath(p); await app.vault.process(f, t => t.replace('```nimble\nname: Gob\n', '```nimble\nname: Old Gob\n').replace(/^hp: .*$/m, 'hp: 999')); }, gob);
		await o.openFile(gob, 'preview');
		await o.page.locator(`${R} .ev-original-more`).click();
		await o.page.locator('.menu .menu-item', { hasText: 'Convert again' }).click();
		await o.page.locator('.modal-container .modal button.mod-warning, .modal-container .modal button.mod-cta').last().click();
		await o.waitFor(async () => !/hp: 999/.test(await read(o, gob)), { what: 'converted again' });
		assert.match(await read(o, gob), /```nimble\nname: Old Gob\n/);
	} finally {
		await clean();
	}
});

test('import: a link names the site that will really be asked', async (o) => {
	const M = '.modal.ev-import';
	try {
		await o.eval((app) => { document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove()); app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill('https://open5e.com/monsters/goblin');
		await o.page.locator(`${M} .ev-import-fetch`).waitFor();
		assert.match(await o.page.locator(`${M} .ev-import-fetch`).innerText(), /Fetch from api\.open5e\.com/);
	} finally {
		await o.eval(() => { document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove()); });
	}
});

test('import: a Nimble Nexus link is fetched only on a click, and its monster lands in the campaign', async (o) => {
	const C = 'Campaigns/Nexus Vale';
	const M = '.modal.ev-import';
	const col = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/nexus-collection.json'), 'utf8'));
	const one = { data: col.included[0] };
	try {
		await o.eval(async (app, plugin, [C, one]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Nexus Vale', level: 3, heroes: 4, starter: false });
			// The network, stood in for: what was asked for, and Nexus's answer.
			window.__fetched = [];
			window.__realFetch = plugin.importFetch;
			plugin.importFetch = async (url) => { window.__fetched.push(url); return { ok: true, text: JSON.stringify(one) }; };
		}, [C, one]);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill('https://nimble.nexus/monsters/mire-hag-7q1demo0mirehag000000000000');
		const fetchBtn = o.page.locator(`${M} .ev-import-fetch`);
		await fetchBtn.waitFor();
		assert.match(await fetchBtn.innerText(), /Fetch from nimble\.nexus/);
		assert.deepEqual(await o.eval(() => window.__fetched), [], 'nothing fetched before the click');
		await fetchBtn.click();
		await o.waitFor(async () => /Nimble Nexus[\s\S]*A monster/.test(await o.page.locator(`${M} .ev-import-frame`).innerText().catch(() => '')), { what: 'the monster read' });
		assert.deepEqual(await o.eval(() => window.__fetched), ['https://nimble.nexus/api/monsters/7q1demo0mirehag000000000000']);
		assert.match(await o.page.locator(`${M} .ev-import-frame`).innerText(), /3rd Party Creator License/);
		await importAndClose(o, M);
		const hag = `${C}/Monsters/Mire Hag.md`;
		await o.waitFor(() => exists(o, hag), { what: 'the monster note' });
		assert.match(await read(o, hag), /imported: Nimble Nexus\nimportId: "nexus:monster:7q1demo0mirehag000000000000"[\s\S]*```nimble\nname: Mire Hag\n/);
		await o.openFile(hag, 'preview');
		await o.waitFor(async () => /Mire Hag[\s\S]*Claw/.test(await o.page.locator(`${R} .nimble-statblock`).innerText().catch(() => '')), { what: 'the stat block drawn' });
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			if (window.__realFetch) plugin.importFetch = window.__realFetch;
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: a Watabou dungeon chosen as a file becomes a map with a pin on each note, drawn from its rooms', async (o) => {
	const C = 'Campaigns/Map Vale';
	const M = '.modal.ev-import';
	const dungeon = {
		title: 'The Sunken Crypt', story: 'Under the marsh, a crypt fills with water every spring.',
		rects: [{ x: -2, y: 0, w: 4, h: 4 }, { x: 0, y: 4, w: 1, h: 4 }, { x: -3, y: 8, w: 6, h: 6 }],
		doors: [], notes: [{ text: 'A cracked altar, still warm.', ref: '1', pos: { x: 0, y: 2 } }, { text: 'Water to the knees.', ref: '2', pos: { x: 0, y: 11 } }],
	};
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, 'The Sunken Crypt.svg']) { const old = app.vault.getAbstractFileByPath(p); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Map Vale', level: 3, heroes: 4, starter: false });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} input[type="file"]`).setInputFiles({ name: 'crypt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(dungeon)) });
		await o.waitFor(async () => /Watabou[\s\S]*A map/.test(await o.page.locator(`${M} .ev-import-frame`).innerText().catch(() => '')), { what: 'the dungeon read' });
		await importAndClose(o, M);
		const map = `${C}/Maps/The Sunken Crypt.md`;
		await o.waitFor(() => exists(o, map), { what: 'the map note' });
		const text = await read(o, map);
		assert.match(text, /Under the marsh, a crypt fills with water every spring\./);
		assert.match(text, /image: \[\[The Sunken Crypt\.svg\]\]\ngrid: 8x16\npins:\n- 50, 18\.8 \| 1 \| \[\[The Sunken Crypt#1\]\] \| area\n- 50, 75 \| 2 \| \[\[The Sunken Crypt#2\]\] \| area/);
		assert.match(text, /### 1\n\nA cracked altar, still warm\./);
		await o.openFile(map, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .nimble-map-pin`).count()) === 2, { what: 'both pins on the drawn map' });
		assert.ok(await o.page.locator(`${R} .nimble-map img`).evaluate(img => img.complete && img.naturalWidth > 0), 'the drawn map loads');
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, 'The Sunken Crypt.svg']) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: a Watabou link says how to get its file, and the file chosen next is read', async (o) => {
	const M = '.modal.ev-import';
	const dungeon = { title: 'The Linked Crypt', story: 'One room.', rects: [{ x: 0, y: 0, w: 4, h: 4 }], doors: [], notes: [{ text: 'An altar.', ref: '1', pos: { x: 2, y: 2 } }] };
	const file = { name: 'linked.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(dungeon)) };
	const frame = () => o.page.locator(`${M} .ev-import-frame`).innerText().catch(() => '');
	try {
		await o.eval((app, plugin) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			window.__opened = []; window.__fetched = [];
			window.__realOpen = window.open; window.open = (u) => { window.__opened.push(u); return null; };
			window.__realFetch = plugin.importFetch; plugin.importFetch = async (u) => { window.__fetched.push(u); return { ok: false, error: 'no' }; };
			app.commands.executeCommandById('nimble-gm:import-content');
		});
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill('https://watabou.github.io/one-page-dungeon/?seed=1341516613');
		await o.page.locator(`${M} .ev-import-page`).waitFor();
		assert.match(await frame(), /A Watabou One Page Dungeon link[\s\S]*nothing to fetch[\s\S]*Download its JSON/);
		await o.page.locator(`${M} .ev-import-page`).click();
		assert.deepEqual(await o.eval(() => window.__opened), ['https://watabou.github.io/one-page-dungeon/?seed=1341516613&export=json']);
		// The file it saved, chosen while the link's card is up.
		await o.page.locator(`${M} input.ev-import-file`).setInputFiles(file);
		await o.waitFor(async () => /Watabou[\s\S]*A map/.test(await frame()), { what: 'the dungeon read after its link' });
		assert.ok(await o.page.locator(`${M} .ev-import-main`).isEnabled(), 'Import can be chosen');
		assert.deepEqual(await o.eval(() => window.__fetched), [], 'nothing fetched');
		// A link it doesn't know: the same, a file chosen next is read.
		await o.eval((app) => { document.querySelectorAll('.modal-container').forEach(n => n.remove()); app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(`${M} textarea`).fill('https://example.com/dungeons/1234');
		await o.waitFor(async () => /can't read links from example\.com[\s\S]*Choose files/.test(await frame()), { what: 'the unknown link' });
		await o.page.locator(`${M} input.ev-import-file`).setInputFiles(file);
		await o.waitFor(async () => /Watabou[\s\S]*A map/.test(await frame()), { what: 'the dungeon read after an unknown link' });
	} finally {
		await o.eval((app, plugin) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			if (window.__realOpen) window.open = window.__realOpen;
			if (window.__realFetch) plugin.importFetch = window.__realFetch;
		});
	}
});

test('import: a Nimble stat block pasted as text, as the book prints it, becomes a monster note', async (o) => {
	const C = 'Campaigns/Paste Vale';
	const M = '.modal.ev-import';
	const text = 'Mire Hag\nlvl 3, Medium Fey\n[hp]30 [ar]M [mv]6 [sv]WIL+\nBog-born. Ignores difficult terrain in water.\nActions: Choose one.\n• Claw. Reach 1. 1d8+2.\n• Hex. Range 8. The target is Dazed.';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Paste Vale', level: 3, heroes: 4, starter: false });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(text);
		await o.waitFor(async () => /Nimble stat block \(text\)[\s\S]*A monster/.test(await o.page.locator(`${M} .ev-import-frame`).innerText().catch(() => '')), { what: 'the text read' });
		// The preview is the stat block itself, drawn by the bestiary's renderer.
		await o.waitFor(async () => /Mire Hag[\s\S]*Claw/.test(await o.page.locator(`${M} .ev-import-paper .nimble-statblock`).innerText().catch(() => '')), { what: 'the stat block previewed' });
		await importAndClose(o, M);
		const note = `${C}/Monsters/Mire Hag.md`;
		await o.waitFor(() => exists(o, note), { what: 'the monster note' });
		assert.match(await read(o, note), /imported: Pasted text[\s\S]*```nimble\nname: Mire Hag\nlevel: 3\n[\s\S]*armor: medium\nhp: 30/);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: a 5e goblin pasted into a Nimble campaign is converted on the GM Guide\'s numbers, with its original a tab away', async (o) => {
	const C = 'Campaigns/Convert Vale';
	const M = '.modal.ev-import';
	const goblin = 'Goblin Warrior\nSmall Fey (Goblinoid), Chaotic Neutral\nAC 15 Initiative +2 (12)\nHP 10 (3d6)\nSpeed 30 ft.\nMOD SAVE MOD SAVE MOD SAVE\nStr 8 −1 −1 Dex 15 +2 +2 Con 10 +0 +0\nInt 10 +0 +0 Wis 8 −1 −1 Cha 8 −1 −1\nSkills Stealth +6\nSenses Darkvision 60 ft.; Passive Perception 9\nLanguages Common, Goblin\nCR 1/4 (XP 50; PB +2)\nActions\nScimitar. Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.\nShortbow. Ranged Attack Roll: +4, range 80/320 ft. Hit: 5 (1d6 + 2) Piercing damage.';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Convert Vale', level: 1, heroes: 4, starter: false });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(goblin);
		await o.page.locator(`${M} .ev-import-convert input`).waitFor();
		assert.equal(await o.page.locator(`${M} .ev-import-convert input`).isChecked(), true, 'converting by default in a Nimble campaign');
		await o.waitFor(async () => /Converted/.test(await o.page.locator(`${M} .ev-import-row`).first().innerText().catch(() => '')), { what: 'the row tagged Converted' });
		assert.match(await o.page.locator(`${M} .ev-import-pane`).innerText(), /Level 1\/4, from CR 1\/4/);
		await o.page.locator(`${M} .ev-import-seg button`, { hasText: 'Original' }).click();
		await o.waitFor(async () => /Goblin Warrior[\s\S]*Scimitar/.test(await o.page.locator(`${M} .ev-import-paper`).innerText().catch(() => '')), { what: 'the 5e original drawn' });
		await importAndClose(o, M);
		const note = `${C}/Monsters/Goblin Warrior.md`;
		await o.waitFor(() => exists(o, note), { what: 'the monster note' });
		const text = await read(o, note);
		// Where it was converted from and to, and the original kept as text under it.
		assert.match(text, /convertedFrom: dnd5e\nconvertedTo: nimble\n/);
		assert.match(text, /```nimble\nname: Goblin Warrior\nlevel: 1\/4\n/);
		assert.match(text, /Reach 1\./);
		assert.match(text, /Range 16\./);
		assert.match(text, /```ev-original\ngame: dnd5e\nlang: 5e\nconverted: \d{4}-\d\d-\d\d\n---\nname: Goblin Warrior\n[\s\S]*ac: 15/);
		// In the note: one folded line; opened, the 5e stat block.
		await o.openFile(note, 'preview');
		const og = o.page.locator(`${R} .ev-original`);
		await og.waitFor();
		assert.match(await og.innerText(), /Converted from .*5e/);
		assert.equal(await og.locator('.ev-original-body').isVisible(), false, 'folded');
		await og.locator('.ev-original-toggle').click();
		await o.waitFor(async () => /Goblin Warrior[\s\S]*Scimitar/.test(await og.locator('.ev-original-body').innerText().catch(() => '')), { what: 'the original drawn' });
		// Convert again, from the ⋯ menu: an edit to the converted block is replaced, the original kept.
		await o.eval(async (app, _p, p) => { const f = app.vault.getAbstractFileByPath(p); await app.vault.process(f, t => t.replace(/^hp: 10$/m, 'hp: 99')); }, note);
		await o.waitFor(async () => /hp: 99/.test(await read(o, note)), { what: 'the edit' });
		await o.page.locator(`${R} .ev-original-more`).click();
		await o.page.locator('.menu .menu-item', { hasText: 'Convert again' }).click();
		await o.page.locator('.modal-container .modal button.mod-warning, .modal-container .modal button.mod-cta').last().click();
		await o.waitFor(async () => /hp: 10\n/.test(await read(o, note)), { what: 'converted again' });
		assert.match(await read(o, note), /```ev-original\ngame: dnd5e/);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: Import… opens from the compendium\'s ⋯ menu and from /import', async (o) => {
	const M = '.modal.ev-import';
	try {
		await openCompendiumTab(o);
		await o.page.locator(`${CMP} .nimble-cmpx-more`).click();
		await o.page.locator('.menu .menu-item', { hasText: 'Import…' }).click();
		await o.page.locator(`${M} .ev-import-drop`).waitFor();
		await o.page.keyboard.press('Escape');
		await o.page.locator(M).waitFor({ state: 'detached' });
		await o.eval(async (app) => { const f = app.vault.getAbstractFileByPath('Import Slash.md'); if (f) await app.vault.delete(f); await app.vault.create('Import Slash.md', '\n'); });
		await o.openFile('Import Slash.md', 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 0, ch: 0 }); ed.focus(); });
		await o.page.keyboard.type('/import', { delay: 20 });
		await o.page.locator('.suggestion-container .nimble-slash-item', { hasText: '/import' }).first().waitFor();
		await o.page.keyboard.press('Enter');
		await o.page.locator(`${M} .ev-import-drop`).waitFor();
		await o.page.keyboard.press('Escape');
		// The slash text is gone from the note.
		assert.equal((await read(o, 'Import Slash.md')).trim(), '');
	} finally {
		await o.eval(async (app) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath('Import Slash.md'); if (f) await app.vault.delete(f);
		});
		await closeCompendiumTab(o).catch(() => {});
	}
});

test('import: a dungeon\'s JSON chosen with its picture reads as one, and the map uses the picture', async (o) => {
	const C = 'Campaigns/Pair Vale';
	const M = '.modal.ev-import';
	// As Watabou's Export as PNG: the rooms with a cell around them (11 × 6), 10px a cell.
	const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAG4AAAA8AQAAAACvZrKqAAAAFElEQVR42mP4jwIYRrmj3FEufbkAJSVE5sZVTHEAAAAASUVORK5CYII=', 'base64');
	const dungeon = { title: 'The Paired Crypt', story: 'Two rooms.', rects: [{ x: 0, y: 0, w: 4, h: 4 }, { x: 5, y: 0, w: 4, h: 4 }], doors: [], notes: [{ text: 'An altar.', ref: '1', pos: { x: 2, y: 2 } }] };
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, 'paired-crypt.png']) { const old = app.vault.getAbstractFileByPath(p); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Pair Vale', level: 3, heroes: 4, starter: false });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} input.ev-import-file`).setInputFiles([
			{ name: 'paired-crypt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(dungeon)) },
			{ name: 'paired-crypt.png', mimeType: 'image/png', buffer: PNG },
		]);
		// One box for the pair, its link between them; the picture said to be the dungeon's.
		await o.page.locator(`${M} .ev-import-pair .ev-import-pair-link`).waitFor();
		assert.equal(await o.page.locator(`${M} .ev-import-pair .ev-import-source`).count(), 2);
		assert.match(await o.page.locator(`${M} .ev-import-pair`).innerText(), /its picture/);
		assert.equal(await o.page.locator(`${M} .ev-import-look-toggle`).count(), 0, 'the pins fit the picture: nothing to look at');
		await importAndClose(o, M);
		const map = `${C}/Maps/The Paired Crypt.md`;
		await o.waitFor(() => exists(o, map), { what: 'the map note' });
		assert.match(await read(o, map), /image: \[\[paired-crypt\.png\]\]\ngrid: 11x6\npins:\n- 27\.3, 50 /);
		assert.ok(await exists(o, 'paired-crypt.png'), 'the picture in the vault');
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, 'paired-crypt.png']) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: a 5e stat block pasted into a 5e campaign comes in as 5e, with no conversion offered', async (o) => {
	const C = 'Campaigns/Paste Coast';
	const M = '.modal.ev-import';
	const goblin = 'Goblin\nSmall humanoid (goblinoid), neutral evil\nArmor Class 15 (leather armor, shield)\nHit Points 7 (2d6)\nSpeed 30 ft.\nSTR DEX CON INT WIS CHA\n8 (−1) 14 (+2) 10 (+0) 10 (+0) 8 (−1) 8 (−1)\nSkills Stealth +6\nSenses darkvision 60 ft., passive Perception 9\nLanguages Common, Goblin\nChallenge 1/4 (50 XP)\nActions\nScimitar. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Paste Coast', level: 1, heroes: 4, starter: false, system: '5e', edition: '2014' });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(goblin);
		await o.waitFor(async () => /5e stat block \(text\)[\s\S]*A monster/.test(await o.page.locator(`${M} .ev-import-frame`).innerText().catch(() => '')), { what: 'the text read' });
		assert.equal(await o.page.locator(`${M} .ev-import-convert`).count(), 0, 'nothing to convert in its own game');
		await o.waitFor(async () => /Goblin[\s\S]*Scimitar/.test(await o.page.locator(`${M} .ev-import-paper .dnd5e-statblock`).innerText().catch(() => '')), { what: 'the 5e stat block previewed' });
		await importAndClose(o, M);
		const note = `${C}/Monsters/Goblin.md`;
		await o.waitFor(() => exists(o, note), { what: 'the monster note' });
		const text = await read(o, note);
		assert.match(text, /```5e\nname: Goblin\n[\s\S]*ac: 15/);
		assert.doesNotMatch(text, /convertedFrom|ev-original/);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: on a phone, one column: tap a record for its preview, back to the list, import', async (o) => {
	const p = o.page;
	const C = 'Campaigns/Phone Vale';
	const M = '.modal.ev-import';
	const cdp = await p.context().newCDPSession(p);
	const tap = async (loc) => {
		await loc.scrollIntoViewIfNeeded().catch(() => {});
		const b = await loc.boundingBox();
		assert.ok(b, 'tap target is visible');
		const x = b.x + b.width / 2, y = b.y + b.height / 2;
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await p.waitForTimeout(300);
	};
	const bundle = { format: 'ember-vault-bundle', version: 1, system: 'nimble', source: { name: 'Phone Tool' },
		content: [{ kind: 'monster', name: 'Mire Hag', level: 3, hp: 30, armor: 'medium', actions: [{ name: 'Claw', text: '1d8+2.' }] }],
		notes: [{ kind: 'npc', name: 'Irinia', fields: { role: 'Cleric' } }] };
	await o.eval(async (app, plugin, C) => {
		const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
		await plugin.campaigns.createCampaign({ name: 'Phone Vale', level: 3, heroes: 4, starter: false });
	}, C);
	await p.setViewportSize({ width: 390, height: 844 });
	await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
	await o.eval(async (app, plugin) => { await plugin.saveSettings(); }); await p.waitForTimeout(400);
	await o.eval((app) => app.emulateMobile(true));
	await p.waitForTimeout(1200);
	try {
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await p.locator(M).waitFor();
		// No drag and drop on a phone: the drop zone is one big Choose files.
		assert.equal(await p.locator(`${M} button.ev-import-choose`).isVisible(), false);
		assert.match(await p.locator(`${M} .ev-import-drop-title`).innerText(), /Choose files/);
		await p.locator(`${M} textarea`).fill(JSON.stringify(bundle));
		await p.locator(`${M} .ev-import-row`).first().waitFor();
		assert.ok(await o.eval(() => document.querySelector('.modal.ev-import').classList.contains('is-narrow')), 'one column');
		// Tap a row: its preview comes over the list; back returns to the list.
		await tap(p.locator(`${M} .ev-import-row`, { hasText: 'Mire Hag' }));
		await o.waitFor(async () => (await p.locator(`${M} .ev-import-detail`).evaluate(el => getComputedStyle(el).visibility)) === 'visible', { what: 'the preview pushed over the list' });
		await o.waitFor(async () => /Mire Hag[\s\S]*Claw/.test(await p.locator(`${M} .ev-import-paper`).innerText().catch(() => '')), { what: 'the stat block previewed' });
		const spill = await p.evaluate(() => { const m = document.querySelector('.modal.ev-import'); return m.scrollWidth > m.clientWidth + 1; });
		assert.equal(spill, false, 'nothing spills sideways');
		await tap(p.locator(`${M} button.ev-import-back`));
		await o.waitFor(async () => (await p.locator(`${M} .ev-import-detail`).evaluate(el => getComputedStyle(el).visibility)) === 'hidden', { what: 'back to the list' });
		await tap(p.locator(`${M} button.ev-import-main`));
		await p.locator(`${M} .ev-import-done`).waitFor();
		assert.match(await p.locator(`${M} .ev-import-done`).innerText(), /Added 2/);
		await tap(p.locator(`${M} button.ev-import-main`));
		await p.locator(M).waitFor({ state: 'detached' });
		await o.waitFor(() => exists(o, `${C}/Monsters/Mire Hag.md`), { what: 'the monster note' });
		assert.ok(await exists(o, `${C}/NPCs/Irinia.md`), 'the NPC note');
	} finally {
		await p.evaluate(() => document.querySelectorAll('.nimble-popover, .modal-container, .menu').forEach(n => n.remove()));
		await o.eval(async (app, plugin) => { await plugin.saveSettings(); }); await p.waitForTimeout(400);
		await o.eval((app) => app.emulateMobile(false));
		await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
		await p.setViewportSize({ width: 1400, height: 900 });
		await p.waitForTimeout(800);
		await o.eval(async (app, plugin, C) => {
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('import: a mapping file in the content folder teaches Import… a new format; a broken one says why in settings', async (o) => {
	const write = (o, path, text) => o.eval(async (app, _p, [path, text]) => {
		const dir = path.slice(0, path.lastIndexOf('/'));
		if (dir && !app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
		await app.vault.create(path, text);
	}, [path, text]);
	const C = 'Campaigns/Mapping Vale';
	const F = 'Ember Vault/Content/Importers';
	const M = '.modal.ev-import';
	const mapping = readFileSync(join(ROOT, 'docs/import/examples/lantern-forge-mapping.json'), 'utf8');
	const exported = readFileSync(join(ROOT, 'tests/fixtures/lantern-forge-export.json'), 'utf8');
	try {
		await o.eval(async (app, plugin, [C, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, F]) { const old = app.vault.getAbstractFileByPath(p); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Mapping Vale', level: 3, heroes: 4, starter: false });
		}, [C, F]);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === C, { what: 'the campaign active' });
		await write(o, `${F}/lantern-forge.json`, mapping);
		await write(o, `${F}/broken.json`, '{ "format": "ember-vault-mapping", "version": 1, "id": "broken", "label": "Broken", "detect": {} ');
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.mappings.reports().length)) === 2, { what: 'both mapping files read' });
		// Not a content pack: the content store leaves the Importers folder alone.
		assert.deepEqual(await o.eval((app, plugin) => plugin.content.all().map(p => p.name)), []);

		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(exported);
		await o.waitFor(async () => /Lantern Forge[\s\S]*A monster and an NPC/.test(await o.page.locator(`${M} .ev-import-frame`).innerText().catch(() => '')), { what: 'the export read by the mapping' });
		await o.page.locator(`${M} .ev-import-look-toggle`).click();
		assert.match(await o.page.locator(`${M} .ev-import-look`).innerText(), /A record with no name was left out/);
		await importAndClose(o, M);
		const hag = `${C}/Monsters/Mire Hag.md`;
		await o.waitFor(() => exists(o, hag), { what: 'the monster note' });
		assert.match(await read(o, hag), /imported: Lantern Forge\nimportId: "lantern-forge:41"[\s\S]*```nimble\nname: Mire Hag\n[\s\S]*\*\*Claw\.\*\* \*\*1d8\+2\*\* slashing\./);
		await o.waitFor(() => exists(o, `${C}/NPCs/Irinia.md`), { what: 'the NPC note' });
		assert.match(await read(o, `${C}/NPCs/Irinia.md`), /wants: Hold the gate[\s\S]*Clever, wise and discerning\./);

		// The broken one is listed in settings with what's wrong.
		await o.eval((app) => { app.setting.open(); app.setting.openTabById('nimble-gm'); });
		await o.waitFor(async () => /Broken|broken\.json/.test(await o.page.locator('.vertical-tab-content').innerText().catch(() => '')), { what: 'the mapping list in settings' });
		assert.match(await o.page.locator('.vertical-tab-content .nimble-pack-row.is-error').innerText(), /isn't JSON Ember Vault can read/);
		assert.match(await o.page.locator('.vertical-tab-content').innerText(), /Lantern Forge[\s\S]*Reads Lantern Forge in Import/);
		await o.eval((app) => app.setting.close());
	} finally {
		await o.eval(async (app, plugin, [C, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.setting?.close?.();
			for (const p of [C, F]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, [C, F]);
	}
});

test('5e imports: a D&D Beyond character brings its class into the compendium as Imported; it makes a hero and levels up; importing again fills in levels', async (o) => {
	const C = 'Campaigns/Hollow Coast';
	const F = 'Ember Vault/Content';
	const M = '.modal.dnd5e-import';
	const V = '.workspace-leaf-content[data-type="nimble-dnd5e-compendium"]';
	const B = '.modal.nimble-entity-builder';
	const panel = `${B} .eb-panel.is-active`;
	// Mira Hollowell, a made-up level 7 Hollowblade in D&D Beyond's shape (tests/fixtures; every name and sentence invented).
	const json = readFileSync(join(ROOT, 'tests/fixtures/ddb-hollowblade.json'), 'utf8');
	// Two levels on, D&D Beyond gives the class's features up to level 9.
	const at9 = JSON.parse(json);
	at9.data.classes[0].level = 9;
	at9.data.classes[0].definition.classFeatures.push(
		{ id: 910010, name: 'Ability Score Improvement', description: '<p>You gain the Ability Score Improvement feat or another feat of your choice.</p>', requiredLevel: 8 },
		{ id: 910011, name: 'Undying Edge', description: '<p>Your weapon attacks score a Critical Hit on a roll of 19 or 20 against undead.</p>', requiredLevel: 9 },
	);
	const fm = (p) => o.eval((app, _p, p) => app.metadataCache.getCache(p)?.frontmatter ?? null, p);
	try {
		await o.eval(async (app, plugin, [C, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-compendium');
			for (const p of [C, F]) { const old = app.vault.getAbstractFileByPath(p); if (old) await app.vault.delete(old, true); }
			plugin.settings.party = [];
			await plugin.campaigns.createCampaign({ name: 'Hollow Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
		}, [C, F]);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });

		// The import dialog: the character, then what it brings into the compendium, ticked for what's new.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-ddb-character'); });
		await o.page.locator(M).waitFor();
		assert.ok(await o.page.locator(`${M}.ev-dialog.ev-sys-dnd5e`).count(), 'the dialog wears 5e\'s look');
		await o.page.locator(`${M} textarea`).fill(json);
		const report = o.page.locator(`${M} .nimble-import-report`);
		await o.waitFor(async () => /Mira Hollowell[\s\S]*Level 7 Hollowblade[\s\S]*For your compendium/.test(await report.innerText()), { what: 'the character and its content' });
		assert.equal(await o.page.locator(`${M} .dnd5e-ddb-summary`).innerText(), 'Hollowblade (class, levels 1–7 seen), Order of the Quiet Lantern (subclass), Elf (species), Grave Tender (background), 2 feats, 2 spells, 3 items: 4 already in the SRD');
		const rows = await o.page.locator(`${M} .dnd5e-ddb-row input`).evaluateAll(els => els.map(e => `${e.dataset.name}${e.checked ? '' : ' (off)'}`));
		assert.deepEqual(rows, ['Hollowblade', 'Order of the Quiet Lantern', 'Grave Tender', 'Hollow Focus', 'Lantern Lance', 'Lantern of Last Light', 'Hookblade']);
		assert.equal(await o.page.locator(`${M} .dnd5e-ddb-skip.is-srd`).innerText(), 'Already in the SRD: Elf, Alert, Light, Longsword');
		assert.match(await o.page.locator(`${M} .dnd5e-ddb-levels`).innerText(), /only gave Hollowblade's features up to level 7\. Import the character again after they level up/);
		// New entries need no tag; on a phone, nothing spills sideways.
		assert.equal(await o.page.locator(`${M} .dnd5e-ddb-tag`).count(), 0);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-import-ddb-content.png') });
		const spill = await o.page.evaluate((M) => {
			const modal = document.querySelector(M);
			const before = modal.style.width;
			modal.style.width = '340px';
			const out = [...modal.querySelectorAll('.dnd5e-ddb-content, .dnd5e-ddb-row, .ev-dialog-foot')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className);
			modal.style.width = before;
			return out;
		}, M);
		assert.deepEqual(spill, []);
		await importAndClose(o, M);

		// The character note, and a note for each entry in the content folder, which the compendium reads.
		const sheet = `${C}/Party/Mira Hollowell.md`;
		await o.waitFor(async () => (await fm(sheet))?.class === 'Hollowblade', { what: 'the imported character note' });
		assert.match(await read(o, `${F}/5e/Classes/Hollowblade.md`), /^```5e-class\nname: Hollowblade\nimported: D&D Beyond\nddbId: 900001\nhitDie: 10\n/);
		assert.match(await read(o, `${F}/5e/Spells/Lantern Lance.md`), /^```5e-spell\nname: Lantern Lance\nimported: D&D Beyond\nddbId: 950001\n/);
		assert.match(await read(o, `${F}/5e/Magic items/Lantern of Last Light.md`), /^```5e-item\nname: Lantern of Last Light\nimported: D&D Beyond\n/);
		assert.match(await read(o, `${F}/5e/Equipment/Hookblade.md`), /category: Martial Melee Weapon/);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.enabled('dnd5e').flatMap(p => p.entries.map(e => e.name)).sort().join())) === 'Grave Tender,Hollow Focus,Hollowblade,Order of the Quiet Lantern', { what: 'the entries indexed' });

		// The sheet reads the imported class: its features, its subclass's, the feat's text, its limited uses.
		await o.openFile(sheet, 'preview');
		await o.page.locator(`${R} .dnd5e-sheet`).waitFor({ timeout: 5000 });
		await o.page.locator(`${R} .dnd5e-tab[data-tab="features"]`).click();
		await o.waitFor(async () => /Hollow Strike[\s\S]*Order Feature[\s\S]*Quiet Flame[\s\S]*Steady Light/.test(await o.page.locator(`${R} .dnd5e-sheet`).innerText()), { what: 'the class\'s and subclass\'s features on the sheet' });
		await o.page.locator(`${R} .dnd5e-tab[data-tab="actions"]`).click();
		await o.waitFor(async () => /Grave Sense[\s\S]*|Ashen Step/.test(await o.page.locator(`${R} .dnd5e-sheet`).innerText()), { what: 'the limited uses on the sheet' });
		const actions = await o.page.locator(`${R} .dnd5e-sheet`).innerText();
		assert.match(actions, /Grave Sense/);
		assert.match(actions, /Ashen Step/);

		// The compendium's Classes tab: tagged Imported (a dark tag), its page says where it came from.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:open-bestiary'); });
		await o.page.locator(V).waitFor({ timeout: 5000 });
		const input = o.page.locator(`${V} .nimble-cmpx-input`);
		await o.page.locator(`${V} .nimble-cmpx-seg`, { hasText: 'Classes' }).click();
		await input.fill('hollow');
		await o.waitFor(async () => (await cmpNames(o, V)).join() === 'Hollowblade,Order of the Quiet Lantern', { timeout: 3000, what: 'the class and subclass in the Classes tab' });
		const tag = cmpRow(o, 'Hollowblade', V).locator('.bestiary-tag.is-imported');
		assert.equal(await tag.textContent(), 'Imported');
		const contrast = await tag.evaluate((el) => {
			const lum = (c) => { const [r, g, b] = c.match(/\d+/g).slice(0, 3).map(n => { const v = Number(n) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
			const s = getComputedStyle(el);
			const [bg, fg] = [lum(s.backgroundColor), lum(s.color)];
			return { ratio: (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05), dark: bg < fg };
		});
		assert.ok(contrast.dark && contrast.ratio >= 4.5, `tag contrast ${JSON.stringify(contrast)}`);
		assert.deepEqual(await o.page.evaluate(pillOffenders, { root: `${V} .nimble-cmpx-list`, tolerance: 1, selectors: PILL_SELECTORS }), []);
		await cmpRow(o, 'Hollowblade', V).click();
		await o.waitFor(async () => /Hollow Strike[\s\S]*Imported from D&D Beyond/.test(await o.page.locator(`${V} .nimble-cmpx-detail`).innerText()), { what: 'the class page' });
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-import-ddb-compendium.png') });
		// Its spell and its magic item too.
		await o.page.locator(`${V} .nimble-cmpx-seg`, { hasText: 'Spells' }).click();
		await input.fill('lantern lance');
		await o.waitFor(async () => (await cmpNames(o, V))[0] === 'Lantern Lance', { timeout: 3000, what: 'the imported spell' });
		assert.equal(await cmpRow(o, 'Lantern Lance', V).locator('.bestiary-tag.is-imported').textContent(), 'Imported');
		await o.eval((app) => app.workspace.detachLeavesOfType('nimble-dnd5e-compendium'));

		// New character: a Hollowblade, with the class's own starting equipment.
		const hero = `${C}/Party/Tamsin Vale.md`;
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:new-character'); });
		await o.page.locator(B).waitFor({ timeout: 3000 });
		await o.page.locator(`${panel} input[data-field="Name"]`).fill('Tamsin Vale');
		await o.page.locator(`${panel} select[data-field="Class"]`).selectOption('Hollowblade');
		await o.waitFor(async () => /Hollowblade/.test(await o.page.locator(`${B} .eb-preview`).innerText()), { what: 'the class in the preview' });
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Equipment' }).click();
		assert.match(await o.page.locator(panel).innerText(), /Scale Mail/);
		await o.page.locator(`${B} .eb-next`).click();
		await o.page.locator(B).waitFor({ state: 'detached' });
		await o.waitFor(async () => (await fm(hero))?.class === 'Hollowblade', { what: 'the hero\'s note' });
		assert.ok((await fm(hero)).inventory.some(i => (i.name ?? i) === 'Scale Mail'), 'the class\'s starting equipment');

		// Level up: level 2 brings Ashen Step.
		await o.openFile(hero, 'preview');
		await o.page.locator(`${R} .dnd5e-sheet`).waitFor({ timeout: 5000 });
		await o.page.locator(`${R} .dnd5e-sheet-actions button`, { hasText: 'Level up' }).click();
		await o.page.locator(B).waitFor({ timeout: 3000 });
		assert.match(await o.page.locator(`${B} .eb-preview`).innerText(), /Tamsin Vale[\s\S]*level 1 → 2/);
		await o.page.locator(`${B} .eb-dot`).last().click();
		await o.page.locator(`${B} .eb-next`).click();
		await o.page.locator(B).waitFor({ state: 'detached' });
		await o.waitFor(async () => (await fm(hero))?.level === 2, { what: 'level 2' });
		await o.page.locator(`${R} .dnd5e-tab[data-tab="features"]`).click();
		await o.waitFor(async () => /Ashen Step/.test(await o.page.locator(`${R} .dnd5e-sheet`).innerText()), { what: 'level 2\'s feature' });

		// Import content… takes the character's JSON two levels on: the class fills in levels 8–9, nothing else is written again.
		const IC = '.modal.nimble-import-content';
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		await o.page.locator(IC).waitFor();
		await o.page.locator(`${IC} textarea`).fill(JSON.stringify(at9));
		await o.waitFor(async () => /Mira Hollowell[\s\S]*already in the party/.test(await o.page.locator(`${IC} .nimble-import-report`).innerText()), { what: 'the character read, already in the party' });
		// She's in the party already: only her content comes in, unless asked.
		assert.equal(await o.page.locator(`${IC} input[data-k="character-note"]`).isChecked(), false);
		const again = await o.page.locator(`${IC} .dnd5e-ddb-row`).evaluateAll(els => els.map(e => `${e.querySelector('input').dataset.name}: ${e.querySelector('.dnd5e-ddb-tag').textContent}`));
		assert.deepEqual(again, ['Hollowblade: levels 8–9']);
		// The tag that says what it gains: dark with light text, centred on its capitals.
		assert.deepEqual(await o.page.evaluate(pillOffenders, { root: `${IC} .dnd5e-ddb-list`, tolerance: 1, selectors: PILL_SELECTORS }), []);
		const fill = await o.page.locator(`${IC} .dnd5e-ddb-tag`).evaluate((el) => {
			const lum = (c) => { const [r, g, b] = c.match(/\d+/g).slice(0, 3).map(n => { const v = Number(n) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
			const s = getComputedStyle(el);
			const [bg, fg] = [lum(s.backgroundColor), lum(s.color)];
			return { ratio: (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05), dark: bg < fg };
		});
		assert.ok(fill.dark && fill.ratio >= 4.5, `tag contrast ${JSON.stringify(fill)}`);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-import-ddb-again.png') });
		assert.match(await o.page.locator(`${IC} .dnd5e-ddb-skip.is-same`).innerText(), /Already imported: Order of the Quiet Lantern, Grave Tender, Hollow Focus, Lantern Lance, Lantern of Last Light, Hookblade/);
		await importAndClose(o, IC);
		await o.waitFor(async () => /- level: 9\n\s+name: Undying Edge/.test(await read(o, `${F}/5e/Classes/Hollowblade.md`)), { what: 'the class filled in' });
		assert.deepEqual(await o.eval((app, _p, F) => app.vault.getMarkdownFiles().filter(f => f.path.startsWith(`${F}/5e/Classes/`)).map(f => f.basename), F), ['Hollowblade']);
	} finally {
		await o.eval(async (app, plugin, [C, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-compendium');
			for (const p of [C, F]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			plugin.settings.party = [];
			await plugin.campaigns.setActive(null);
		}, [C, F]);
	}
});
