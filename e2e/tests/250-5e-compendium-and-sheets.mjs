// The 5e compendium (and both compendium tabs' history) and 5e character sheets.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, cmpChips, cmpRow, cmpRows, openCompendiumTab, read } from '../lib/helpers.mjs';

test('5e compendium: spells, items and classes for both editions, 5e:spell: references, autocomplete, Omnisearch', async (o) => {
	const C = 'Campaigns/Sword Coast';
	const V = '.workspace-leaf-content[data-type="nimble-dnd5e-compendium"]';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Sword Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Spells.md`, 'She casts `5e:spell:Fireball`, drinks a `5e:item:Potion of Healing` and is `5e:Prone`.\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });

		// Open compendium in a 5e campaign is the 5e one: the shared browser, with tabs, typed filters and chips.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:open-bestiary'); });
		await o.page.locator(V).waitFor({ timeout: 5000 });
		const input = o.page.locator(`${V} .ev-cmpx-input`);
		const selected = () => o.page.locator(`${V} .ev-cmpx-row.is-selected .ev-cmpx-row-name`).innerText().catch(() => '');
		const tab = (name) => o.page.locator(`${V} .ev-cmpx-seg`, { hasText: name }).click();
		await tab('Spells');
		await input.fill('fireball');
		await o.waitFor(async () => (await selected()) === 'Fireball', { what: 'Fireball selected' });
		const card = o.page.locator(`${V} .ev-cmpx-detail .dnd5e-card`);
		assert.match(await card.innerText(), /Level 3 Evocation[\s\S]*Casting Time\s*Action[\s\S]*Range\s*150 feet/);
		await card.locator('.ev-dice-roll.is-clickable').first().click();
		await o.waitFor(async () => /8d6/.test(await o.eval((app, plugin) => plugin.settings.rollLog[0]?.expression ?? '')), { what: 'fireball damage rolled' });
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-compendium.png') });

		// Typed filters become chips: level 3 evocation wizard spells.
		await input.fill('');
		await input.pressSequentially('school:evocation level:3 class:wizard ', { delay: 20 });
		await o.waitFor(async () => (await o.page.locator(`${V} .ev-cmpx-chip`).count()) === 3, { what: 'three filter chips' });
		const rows = o.page.locator(`${V} .ev-cmpx-row.is-card .ev-cmpx-row-name`);
		await o.waitFor(async () => (await rows.allInnerTexts()).includes('Fireball'), { what: 'Fireball in the filtered list' });
		assert.ok(!(await rows.allInnerTexts()).includes('Magic Missile'));
		// Monsters sort by CR, with headings; a filter suggestion completes as you type.
		await tab('Monsters');
		await o.waitFor(async () => /^CR /.test(await o.page.locator(`${V} .ev-cmpx-group`).first().innerText().catch(() => '')), { what: 'CR headings' });
		await input.pressSequentially('type:und', { delay: 20 });
		await o.waitFor(async () => /type:\s*Undead/.test(await o.page.locator(`${V} .ev-cmpx-row.is-suggestion`).first().innerText().catch(() => '')), { what: 'type:Undead suggested' });
		await o.page.keyboard.press('Tab');
		await o.waitFor(async () => (await o.page.locator(`${V} .ev-cmpx-chip`, { hasText: /Undead/ }).count()) === 1, { what: 'Undead chip' });
		await o.waitFor(async () => (await rows.allInnerTexts()).includes('Zombie'), { what: 'Zombie listed' });

		// The 2014 rules print it the 2014 way.
		await o.page.locator(`${V} .dnd5e-cmp-editions button`, { hasText: '2014' }).click();
		await tab('Spells');
		await o.page.locator(`${V} .ev-cmpx-input`).fill('fireball');
		await o.waitFor(async () => /3rd-level evocation/.test(await o.page.locator(`${V} .ev-cmpx-detail .dnd5e-card-line`).innerText().catch(() => '')), { what: '2014 Fireball' });
		// A class page: hit die and the level table with spell slots.
		await tab('Classes');
		await o.page.locator(`${V} .ev-cmpx-input`).fill('wizard');
		await o.waitFor(async () => (await o.page.locator(`${V} .ev-cmpx-detail .dnd5e-level-table tr`).count()) === 21, { what: 'wizard level table' });
		assert.match(await o.page.locator(`${V} .ev-cmpx-detail .dnd5e-card`).innerText(), /Hit Die\s*d6/);

		// References: a spell, an item, and a bare name that's a condition.
		await o.openFile(`${C}/Spells.md`, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref.dnd5e-hit`).count()) === 3, { what: 'three compendium refs' });
		assert.deepEqual(await o.page.locator(`${R} .dnd5e-ref.dnd5e-hit`).evaluateAll(els => els.map(e => [...e.classList].find(c => c.startsWith('kind-')))), ['kind-spell', 'kind-item', 'kind-condition']);
		await o.page.locator(`${R} .dnd5e-ref.kind-spell .ev-inline-name`).hover();
		await o.waitFor(async () => (await o.page.locator('.ev-hover-preview .dnd5e-card.kind-spell').count()) === 1, { what: 'spell hover card' });
		await o.page.keyboard.press('Escape');
		await o.page.locator(`${R} .dnd5e-ref.kind-item .ev-inline-name`).click();
		await o.page.locator('.modal.dnd5e-card-modal .dnd5e-card.kind-item').waitFor({ timeout: 3000 });
		await o.page.keyboard.press('Escape');

		// Autocomplete: `5e:spell: lists spells and writes the kind.
		await o.eval(async (app, plugin, C) => {
			const f = await app.vault.create(`${C}/Scratch.md`, 'Cast \n');
			await app.workspace.getLeaf(false).openFile(f, { state: { mode: 'source' } });
			const editor = app.workspace.activeEditor.editor;
			editor.setCursor({ line: 0, ch: 5 });
			editor.focus();
		}, C);
		await o.page.keyboard.type('`5e:spell:magic miss', { delay: 30 });
		await o.waitFor(() => o.page.evaluate(() => document.querySelector('.suggestion-container .ev-suggestion-name')?.textContent === 'Magic Missile'), { timeout: 5000, what: 'Magic Missile suggested' });
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(200);
		assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(0)), 'Cast `5e:spell:Magic Missile`');
		// A bare name: monsters and the compendium in one ranking, so the spell spelled right beats a monster's near miss.
		await o.eval((app) => {
			const editor = app.workspace.activeEditor.editor;
			editor.setValue('Cast \n');
			editor.setCursor({ line: 0, ch: 5 });
			editor.focus();
		});
		await o.page.keyboard.type('`5e:magic missile', { delay: 30 });
		await o.waitFor(() => o.page.evaluate(() => document.querySelector('.suggestion-container .ev-suggestion-name')?.textContent === 'Magic Missile'), { timeout: 5000, what: 'Magic Missile first for a bare name' });
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(200);
		assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(0)), 'Cast `5e:spell:Magic Missile`');

		// Omnisearch finds spells in a 5e campaign.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:spotlight'); });
		const SP = '.modal-container .prompt.ev-omnisearch';
		await o.page.locator(`${SP} .prompt-input`).fill('magic missile');
		await o.waitFor(async () => /Magic Missile[\s\S]*Spell/i.test(await o.page.locator(`${SP} .suggestion-item`).first().innerText().catch(() => '')), { what: 'spell in Omnisearch' });
		// Typed filters work in a 5e campaign's Omnisearch too: a chip in 5e's words, 5e entries that match.
		await o.page.locator(`${SP} .prompt-input`).fill('school:evocation ');
		await o.waitFor(async () => (await cmpChips(o, SP)).length === 1, { timeout: 3000, what: 'the School chip in 5e Omnisearch' });
		assert.deepEqual(await cmpChips(o, SP), [['School', 'evocation']]);
		await o.waitFor(async () => (await o.page.locator(`${SP} .spot-entry .ev-spot-name`).allInnerTexts()).includes('Fireball'), { timeout: 3000, what: 'Fireball for school:evocation' });
		const evocation = await o.page.locator(`${SP} .spot-entry .ev-spot-name`).allInnerTexts();
		assert.ok(!evocation.includes('Mage Hand'), `only evocation spells: ${evocation.slice(0, 8)}`);
		assert.equal(await o.page.locator(`${SP} .suggestion-item.spot-lookup`).count(), 1, 'the lookup row');
		// "Search the compendium for …" opens 5e's compendium dialog with the filter, as Nimble's does.
		await o.page.locator(`${SP} .suggestion-item.spot-lookup`).click();
		const DLG = '.modal.dnd5e-cmpx-modal';
		await o.page.locator(DLG).waitFor({ timeout: 3000 });
		await o.waitFor(async () => (await o.page.locator(`${DLG} .ev-cmpx-row-name`).allInnerTexts()).includes('Fireball'), { timeout: 3000, what: 'Fireball in the dialog' });
		await o.page.keyboard.press('Escape');
		await o.page.waitForTimeout(200);
		await o.page.keyboard.press('Escape');
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-compendium');
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('compendium history: Back and Forward go between entries, and a reloaded tab comes back to its place, in Nimble and 5e (with its edition)', async (o) => {
	const C = 'Campaigns/Sword Coast';
	/** Back or Forward in a tab, as the tab header's arrows do. */
	const go = (type, dir) => o.eval(async (app, _p, [type, dir]) => {
		const leaf = app.workspace.getLeavesOfType(type)[0];
		app.workspace.setActiveLeaf(leaf, { focus: true });
		if (leaf.history?.[dir]) await leaf.history[dir]();
		else app.commands.executeCommandById(dir === 'back' ? 'app:go-back' : 'app:go-forward');
	}, [type, dir]);
	/** Where a tab is: its saved place, and the row and page it shows. */
	const place = (type) => o.eval((app, _p, type) => {
		const leaf = app.workspace.getLeavesOfType(type)[0];
		const st = leaf?.view.getState() ?? {};
		const root = leaf?.view.contentEl;
		return {
			selected: st.selected ?? null, query: st.query ?? '', segment: st.segment ?? '', edition: st.edition ?? null,
			row: root?.querySelector('.ev-cmpx-row.is-selected')?.getAttribute('data-id') ?? null,
			activeEdition: root?.querySelector('.dnd5e-cmp-editions .is-active')?.textContent ?? null,
		};
	}, type);
	/** Close the tab and open it again from what the workspace saved, as a restart does. */
	const reload = (type) => o.eval(async (app, _p, type) => {
		const leaf = app.workspace.getLeavesOfType(type)[0];
		const saved = leaf.getViewState();
		await leaf.setViewState({ type: 'empty' });
		await leaf.setViewState(saved);
	}, type);
	const idOf = (root, name) => cmpRow(o, name, root).getAttribute('data-id');
	try {
		// Nimble: two clicks are two steps back.
		await o.eval(async (app, plugin) => { await plugin.campaigns.setActive(null); });
		await openCompendiumTab(o);
		const NV = '.workspace-leaf-content[data-type="nimble-bestiary"]';
		await o.page.locator(`${NV} .ev-cmpx-input`).fill('basilisk');
		await o.waitFor(async () => (await cmpRows(o, NV).count()) === 2, { timeout: 3000, what: 'the two Basilisks' });
		const [king, gmg] = [await idOf(NV, 'Basilisk'), await idOf(NV, 'Basilisk (GM Guide)')];
		await cmpRow(o, 'Basilisk (GM Guide)', NV).click();
		await cmpRow(o, 'Basilisk', NV).click();
		await o.waitFor(async () => (await place('nimble-bestiary')).selected === king, { what: 'the Monsters & More Basilisk shown' });
		await go('nimble-bestiary', 'back');
		await o.waitFor(async () => (await place('nimble-bestiary')).row === gmg, { timeout: 3000, what: 'Back to the GM Guide Basilisk' });
		assert.equal((await place('nimble-bestiary')).query, 'basilisk', 'Back keeps the search');
		await go('nimble-bestiary', 'forward');
		await o.waitFor(async () => (await place('nimble-bestiary')).row === king, { timeout: 3000, what: 'Forward to the Monsters & More Basilisk' });
		await reload('nimble-bestiary');
		await o.waitFor(async () => (await place('nimble-bestiary')).row === king, { timeout: 3000, what: 'the reloaded Nimble tab on the Monsters & More Basilisk' });
		assert.equal(await o.page.locator(`${NV} .ev-cmpx-detail .monster-name`).textContent(), 'Basilisk');
		// The state saved before the tab moved into core still restores.
		await o.eval(async (app, _p, gmg) => {
			await app.workspace.getLeavesOfType('nimble-bestiary')[0].setViewState({ type: 'nimble-bestiary', state: { segment: 'adversaries', query: '', sorts: [], selected: gmg } });
		}, gmg);
		await o.waitFor(async () => (await place('nimble-bestiary')).row === gmg, { timeout: 3000, what: 'an old saved state restored' });
		// Opening it again (Open compendium, a monster's Compendium button) shows it where it was.
		await o.page.locator(`${NV} .ev-cmpx-input`).fill('krogg');
		await o.waitFor(async () => (await place('nimble-bestiary')).query === 'krogg', { what: 'krogg typed' });
		await o.eval((app, plugin) => plugin.runtime('nimble').openCompendium());
		await o.page.waitForTimeout(300);
		assert.equal((await place('nimble-bestiary')).query, 'krogg', 'opening the open tab keeps its search');
		assert.equal(await o.eval((app) => app.workspace.getLeavesOfType('nimble-bestiary').length), 1, 'no second tab');
		await o.eval((app) => app.workspace.detachLeavesOfType('nimble-bestiary'));

		// 5e: the same, and the edition comes back with the place.
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Sword Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:open-bestiary'); });
		const V = '.workspace-leaf-content[data-type="nimble-dnd5e-compendium"]';
		const T5 = 'nimble-dnd5e-compendium';
		await o.page.locator(V).waitFor({ timeout: 5000 });
		// An empty state (what the tab saved before it had a place) changes nothing.
		await o.eval(async (app, _p, T5) => { await app.workspace.getLeavesOfType(T5)[0].setViewState({ type: T5, state: {} }); }, T5);
		assert.equal((await place(T5)).activeEdition, '2024 rules');
		await o.page.locator(`${V} .dnd5e-cmp-editions button`, { hasText: '2014' }).click();
		await o.page.locator(`${V} .ev-cmpx-seg`, { hasText: 'Spells' }).click();
		await o.page.locator(`${V} .ev-cmpx-input`).fill('fire');
		await o.waitFor(async () => (await cmpRow(o, 'Fireball', V).count()) === 1 && (await cmpRow(o, 'Fire Bolt', V).count()) === 1, { timeout: 3000, what: 'Fireball and Fire Bolt listed' });
		const [fireball, bolt] = [await idOf(V, 'Fireball'), await idOf(V, 'Fire Bolt')];
		await cmpRow(o, 'Fire Bolt', V).click();
		await cmpRow(o, 'Fireball', V).click();
		await o.waitFor(async () => (await place(T5)).selected === fireball, { what: 'Fireball shown' });
		assert.equal((await place(T5)).edition, '2014', 'the edition is part of the place');
		await go(T5, 'back');
		await o.waitFor(async () => (await place(T5)).row === bolt, { timeout: 3000, what: 'Back to Fire Bolt' });
		await go(T5, 'forward');
		await o.waitFor(async () => (await place(T5)).row === fireball, { timeout: 3000, what: 'Forward to Fireball' });
		await o.waitFor(async () => /3rd-level evocation/.test(await o.page.locator(`${V} .ev-cmpx-detail .dnd5e-card-line`).innerText().catch(() => '')), { what: '2014 Fireball' });
		// Reloaded: the 2014 rules again (the campaign plays 2024), on Spells, on Fireball, with the search.
		await reload(T5);
		await o.waitFor(async () => (await place(T5)).row === fireball, { timeout: 3000, what: 'the reloaded 5e tab on Fireball' });
		const back = await place(T5);
		assert.deepEqual([back.activeEdition, back.segment, back.query], ['2014 rules', 'spells', 'fire']);
		assert.match(await o.page.locator(`${V} .ev-cmpx-detail .dnd5e-card-line`).innerText(), /3rd-level evocation/);
		// Opening it again, as Nimble's does: the campaign's edition (2024), on the tab and search it was on.
		await o.eval((app, plugin) => plugin.runtime('dnd5e').openCompendium());
		await o.waitFor(async () => (await place(T5)).activeEdition === '2024 rules', { timeout: 3000, what: 'the campaign\'s edition' });
		const again = await place(T5);
		assert.deepEqual([again.segment, again.query], ['spells', 'fire'], 'opening the open tab keeps its place');
		// Asked for a tab and a search, it goes there.
		await o.eval((app, plugin) => plugin.runtime('dnd5e').openCompendium({ tab: 'monsters', query: 'goblin' }));
		await o.waitFor(async () => { const p = await place(T5); return p.segment === 'monsters' && p.query === 'goblin'; }, { timeout: 3000, what: 'Monsters, searching goblin' });
		assert.equal(await o.eval((app, _p, T5) => app.workspace.getLeavesOfType(T5).length, T5), 1, 'no second tab');
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-compendium');
			app.workspace.detachLeavesOfType('nimble-bestiary');
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('5e character sheets: New character makes a 2024 wizard; the sheet rolls, tracks HP, skills, items, spells, slots, rests and levels', async (o) => {
	const C = 'Campaigns/Sword Coast';
	const note = `${C}/Party/Ilse Vane.md`;
	const fm = () => o.eval((app, _p, path) => app.metadataCache.getCache(path)?.frontmatter ?? {}, note);
	const S = `${R} .dnd5e-sheet`;
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			plugin.settings.party = [];
			await plugin.campaigns.createCampaign({ name: 'Sword Coast', level: 3, heroes: 4, starter: true, system: '5e', edition: '2024' });
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });

		// New character is 5e's wizard in a 5e campaign: who, abilities, skills, subclass and spells.
		const B = '.modal.ev-entity-builder';
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:new-character'); });
		await o.page.locator(B).waitFor({ timeout: 3000 });
		assert.equal(await o.page.locator(`${B} .eb-kind.is-active`).innerText(), 'Character');
		assert.equal(await o.page.locator(`${B} .eb-kind`).count(), 1);
		const panel = `${B} .eb-panel.is-active`;
		await o.page.locator(`${panel} input[data-field="Name"]`).fill('Ilse Vane');
		await o.page.locator(`${panel} select[data-field="Class"]`).selectOption('Wizard');
		await o.page.locator(`${panel} input[data-field="Level"]`).fill('3');
		await o.waitFor(async () => (await o.page.locator(`${B} .eb-dot`).allInnerTexts()).join() === 'Who,Abilities,Skills,Tools,Class,Equipment', { what: 'the wizard\'s steps' });
		// The standard array set out for a wizard (Int, then Con and Dex); a score's dropdown swaps it with another ability.
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Abilities' }).click();
		assert.equal(await o.page.locator(`${panel} .dnd5e-ab-card.is-int select`).inputValue(), 'int');
		assert.equal(await o.page.locator(`${panel} .dnd5e-ab-card.is-int .dnd5e-ab-card-final`).innerText(), '17');
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Skills' }).click();
		for (const sk of ['Arcana', 'History']) await o.page.locator(`${panel} .eb-pick[data-value="${sk}"]`).click();
		// Wizards pick two: the rest wait until one is taken off.
		assert.equal(await o.page.locator(`${panel} .eb-pick.is-active`).count(), 2);
		assert.equal(await o.page.locator(`${panel} .eb-pick[data-value="Investigation"]`).isDisabled(), true);
		// Common and two standard languages.
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Tools' }).click();
		for (const l of ['Elvish', 'Draconic']) await o.page.locator(`${panel} [data-key="languages"] .eb-pick[data-value="${l}"]`).click();
		assert.equal(await o.page.locator(`${panel} [data-key="languages"] .eb-pick[data-value="Dwarvish"]`).isDisabled(), true);
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Class' }).click();
		await o.page.locator(`${panel} select[data-field="Subclass"]`).selectOption({ index: 1 });
		for (const sp of ['Fire Bolt', 'Light']) await o.page.locator(`${panel} [data-key="cantrips"] .eb-pick[data-value="${sp}"]`).click();
		await o.page.locator(`${panel} [data-key="spells"] .eb-pick[data-value="Shield"]`).click();
		// A level 3 wizard's spellbook holds ten.
		assert.match(await o.page.locator(`${panel} [data-key="spells"] .eb-aside`).innerText(), /1 of 10/);
		assert.match(await o.page.locator(`${B} .eb-preview`).innerText(), /Ilse Vane[\s\S]*Level 3[\s\S]*Wizard[\s\S]*HP\s*20/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-new-character.png') });
		// Equipment: the Wizard's pack (A) or 55 GP (B), and the Acolyte's.
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Equipment' }).click();
		assert.equal(await o.page.locator(`${panel} .dnd5e-eq-option.is-active`).count(), 2);
		assert.match(await o.page.locator(`${B} .eb-preview`).innerText(), /Equipment[\s\S]*Spellbook/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-new-character-equipment.png') });
		await o.page.locator(`${B} .eb-next`).click();
		await o.page.locator(B).waitFor({ state: 'detached' });
		await o.waitFor(async () => o.eval((app, _p, path) => !!app.vault.getAbstractFileByPath(path), note), { what: 'character note' });
		await o.waitFor(async () => (await fm()).class === 'Wizard', { what: 'frontmatter indexed' });
		const f0 = await fm();
		// The standard array set out for a wizard, then the Acolyte's +2 Int and +1 Wis.
		assert.deepEqual([f0.level, f0.int, f0.wis, f0.con, f0.dex, f0.str, f0.cha, f0.hp_max, f0.edition], [3, 17, 11, 14, 13, 12, 8, 20, '2024']);
		assert.deepEqual([...f0.skills].sort(), ['Arcana', 'History', 'Insight', 'Religion']);
		assert.deepEqual(f0.spells, ['Fire Bolt', 'Light', 'Shield']);
		assert.deepEqual(f0.languages, ['Common', 'Elvish', 'Draconic']);
		assert.deepEqual(f0.tools, ["Calligrapher's Supplies"]);
		// The Wizard's option A and the Acolyte's: daggers and the quarterstaff in hand, 5 + 8 GP.
		assert.deepEqual(f0.inventory.slice(0, 3), [{ name: 'Dagger', qty: 2, equipped: true }, { name: 'Quarterstaff', equipped: true }, { name: 'Robe', qty: 2 }]);
		assert.equal(f0.gold, 13);
		assert.ok(f0.subclass);
		assert.match(await read(o, note), /```5e-sheet\n```/);

		await o.openFile(note, 'preview');
		await o.page.locator(S).waitFor({ timeout: 5000 });
		const tab = async (id) => { await o.page.locator(`${S} .dnd5e-tab[data-tab="${id}"]`).click(); await o.page.locator(`${S} .dnd5e-panel.is-${id}`).waitFor(); };
		// The sheet is the page: no inline title, no Properties box until its button shows them.
		// The view the sheet is drawn in (other tabs, left open by earlier tests, have reading views too).
		const pageShows = () => o.page.evaluate((S) => {
			const view = [...document.querySelectorAll(S)].find(n => n.checkVisibility())?.closest('.markdown-preview-view');
			return { title: !!view?.querySelector('.inline-title')?.checkVisibility(), props: !!view?.querySelector('.metadata-container')?.checkVisibility() };
		}, S);
		assert.deepEqual(await pageShows(), { title: false, props: false });
		await o.page.locator(`${S} .dnd5e-props-btn`).click();
		await o.waitFor(async () => (await pageShows()).props, { what: 'properties shown' });
		await o.page.locator(`${S} .dnd5e-props-btn`).click();
		await o.waitFor(async () => !(await pageShows()).props, { what: 'properties hidden again' });
		assert.match(await o.page.locator(`${S} .dnd5e-sheet-sub`).innerText(), /Level 3[\s\S]*Wizard/i);
		assert.match(await o.page.locator(`${S} .dnd5e-sheet-box`, { hasText: 'AC' }).innerText(), /11/);
		await tab('spells');
		assert.match(await o.page.locator(`${S} .dnd5e-sheet-cast`).innerText(), /Spellcasting\s*Intelligence[\s\S]*Save DC\s*13[\s\S]*Spell attack\s*\+5/i);
		// The class's scrollwork heads the tabs.
		assert.equal(await o.page.locator(`${S} .dnd5e-scroll .dnd5e-scroll-title`).innerText(), 'Wizard');
		assert.deepEqual(await o.page.locator(`${S} .dnd5e-slot-group`).evaluateAll(gs => gs.map(g => g.querySelectorAll('.ev-pip').length)), [4, 2]);
		await o.page.locator(`${S} .dnd5e-plate.is-init button.dnd5e-plate-n`).click();
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.settings.rollLog[0]?.label)) === 'Ilse Vane: initiative', { what: 'initiative rolled' });

		// Skills: the dot takes Nature from untrained (+3) to proficient (+5).
		const nature = o.page.locator(`${S} .dnd5e-sheet-skill`, { hasText: 'Nature' });
		assert.match(await nature.locator('.dnd5e-sheet-roll').innerText(), /\+3/);
		await nature.locator('.dnd5e-skill-dot').click();
		await o.waitFor(async () => (await fm()).skills?.includes('Nature'), { what: 'Nature proficient' });
		await o.waitFor(async () => /\+5/.test(await o.page.locator(`${S} .dnd5e-sheet-skill`, { hasText: 'Nature' }).locator('.dnd5e-sheet-roll').innerText()), { what: 'Nature +5' });

		// HP: 5 damage on the keypad, then − twice and + once add up to one change of 1 damage.
		await o.page.locator(`${S} .ns-meter-calc`).click();
		await o.page.locator('.ev-hp-pad').waitFor();
		await o.page.keyboard.type('5');
		assert.match(await o.page.locator('.ev-hp-pad .hp-pad-preview').innerText(), /→ 15\/20/);
		await o.page.keyboard.press('Enter');
		await o.waitFor(async () => (await fm()).hp === 15, { what: 'HP 15' });
		await o.waitFor(async () => (await o.page.locator(`${S} .dnd5e-sheet-hp-cur`).innerText()) === '15', { what: 'bar shows 15' });
		for (const step of ['Take 1 damage', 'Take 1 damage', 'Heal 1']) await o.page.locator(`${S} .ns-meter-step[aria-label="${step}"]`).click();
		await o.waitFor(async () => (await fm()).hp === 14, { what: 'HP 14 from the steps' });
		// Hit dice: a filled pip spends one.
		await o.page.locator(`${S} .ev-pips.is-hit-dice .ev-pip.is-on`).first().click();
		await o.waitFor(async () => (await fm()).hit_dice_used === 1, { what: 'a hit die spent' });
		// A condition from the rules' list, and off again.
		await o.page.locator(`${S} .dnd5e-sheet-condition-add`).click();
		await o.page.locator('.condition-picker button.condition-option[aria-label="Poisoned"]').click();
		await o.waitFor(async () => JSON.stringify((await fm()).conditions) === '["Poisoned"]', { what: 'Poisoned' });
		await o.page.locator(`${S} .dnd5e-sheet-condition-x[aria-label="Remove Poisoned"]`).click();
		await o.waitFor(async () => (await fm()).conditions === undefined, { what: 'Poisoned ends' });

		// A quarterstaff becomes an attack; Magic Missile joins the spells.
		await tab('inventory');
		// Add item and Add spell open the compendium, filtered to what they add.
		const pickIn = async (query, name) => {
			const M = '.modal.dnd5e-cmpx-modal';
			await o.page.locator(`${M} .ev-cmpx-input`).waitFor({ timeout: 3000 });
			await o.page.locator(`${M} .ev-cmpx-input`).fill(query);
			await o.waitFor(async () => (await o.page.locator(`${M} .ev-cmpx-row.is-selected .ev-cmpx-row-name > span:first-child`).textContent().catch(() => '')) === name, { what: `${name} selected` });
			await o.page.keyboard.press('Enter');
			await o.page.locator(M).waitFor({ state: 'detached' });
		};
		await o.page.locator(`${S} .dnd5e-sheet-add`, { hasText: 'Add item' }).click();
		await pickIn('Quarterstaff', 'Quarterstaff');
		await o.waitFor(async () => (await o.page.locator(`${S} .dnd5e-sheet-item`, { hasText: 'Quarterstaff' }).count()) === 1, { what: 'quarterstaff carried' });
		await tab('actions');
		await o.waitFor(async () => (await o.page.locator(`${S} .dnd5e-sheet-attack`, { hasText: 'Quarterstaff' }).count()) === 1, { what: 'quarterstaff attack' });
		const staff = o.page.locator(`${S} .dnd5e-sheet-attack`, { hasText: 'Quarterstaff' });
		assert.match(await staff.innerText(), /Quarterstaff[\s\S]*Versatile[\s\S]*\+3\s*1d6 \+ 1/);
		// The damage type is the button's icon; its name is in the tooltip.
		assert.match(await staff.locator('.dnd5e-dmg').getAttribute('aria-label'), /1d6 \+ 1 Bludgeoning damage/);
		assert.equal(await staff.locator('.dnd5e-dmg .ev-pill-icon svg').count(), 1);
		// Shield is a reaction: Cast spends a level 1 slot.
		const shield = o.page.locator(`${S} .dnd5e-sheet-attack`, { hasText: 'Shield' });
		await shield.locator('.dnd5e-cast-btn').click();
		await o.waitFor(async () => JSON.stringify((await fm()).slots_used) === '[1]', { what: 'Shield cast' });
		await tab('spells');
		await o.page.locator(`${S} .dnd5e-sheet-add`, { hasText: 'Add spell' }).click();
		await pickIn('Magic Missile', 'Magic Missile');
		await o.waitFor(async () => (await o.page.locator(`${S} .dnd5e-sheet-spell`, { hasText: 'Magic Missile' }).count()) === 1, { what: 'Magic Missile listed' });

		// Spend a slot, then a long rest brings everything back.
		await o.page.locator(`${S} .dnd5e-slot-group`).first().locator('.ev-pip.is-on').first().click();
		await o.waitFor(async () => JSON.stringify((await fm()).slots_used) === '[2]', { what: 'slot spent' });
		// Arcane Recovery is once per Long Rest: its pip spends it.
		await tab('features');
		const recovery = o.page.locator(`${S} .dnd5e-sheet-feature`, { hasText: 'Arcane Recovery' });
		await recovery.locator('.ev-pip.is-on').click();
		await o.waitFor(async () => JSON.stringify((await fm()).uses_spent) === '{"Arcane Recovery":1}', { what: 'Arcane Recovery used' });
		// Its name opens its own words.
		await recovery.locator('.dnd5e-feature-toggle').click();
		await o.waitFor(async () => /spell slots/i.test(await o.page.locator(`${S} .dnd5e-sheet-feature`, { hasText: 'Arcane Recovery' }).locator('.dnd5e-sheet-feature-text').innerText().catch(() => '')), { what: 'Arcane Recovery text' });
		await tab('spells');
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-sheet.png') });
		await o.page.locator(`${S} .dnd5e-sheet-actions button`, { hasText: 'Long rest' }).click();
		await o.waitFor(async () => { const f = await fm(); return f.hp === 20 && f.slots_used === undefined && f.hit_dice_used === undefined && f.uses_spent === undefined; }, { what: 'long rest' });
		// The Features tab ends with what the character is trained in.
		await tab('features');
		assert.match(await o.page.locator(`${S} .dnd5e-prof-list`).innerText(), /Tools\s*Calligrapher's Supplies[\s\S]*Languages\s*Common, Elvish, Draconic/);

		// Level up in the wizard: d6 average (4) + Con (2), level 4's increase (+2 Int, the best score), a cantrip and two spells.
		await o.page.locator(`${S} .dnd5e-sheet-actions button`, { hasText: 'Level up' }).click();
		await o.page.locator(B).waitFor({ timeout: 3000 });
		assert.deepEqual(await o.page.locator(`${B} .eb-dot`).allInnerTexts(), ['Hit points', 'Increase', 'Spells']);
		assert.match(await o.page.locator(`${B} .eb-preview`).innerText(), /Ilse Vane[\s\S]*level 3 → 4[\s\S]*HP\s*\+6\s*max 26/);
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Spells' }).click();
		assert.match(await o.page.locator(`${panel} [data-key="cantrips"] .eb-aside`).innerText(), /0 of 1/);
		assert.match(await o.page.locator(`${panel} [data-key="spells"] .eb-aside`).innerText(), /0 of 2/);
		await o.page.locator(`${panel} [data-key="cantrips"] .eb-pick[data-value="Mage Hand"]`).click();
		await o.page.locator(`${panel} .eb-pick[data-value="Misty Step"]`).click();
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-level-up.png') });
		await o.page.locator(`${B} .eb-next`).click();
		await o.page.locator(B).waitFor({ state: 'detached' });
		await o.waitFor(async () => { const f = await fm(); return f.level === 4 && f.hp_max === 26 && f.int === 19; }, { what: 'level 4' });
		assert.ok((await fm()).spells.includes('Misty Step'));
		assert.ok((await fm()).spells.includes('Mage Hand'));

		// Another note in the same tab has its title and properties back.
		await o.eval(async (app, _p, C) => { await app.vault.create(`${C}/Plain note.md`, '---\ntags: [x]\n---\nJust a note.\n'); }, C);
		await o.openFile(`${C}/Plain note.md`, 'preview');
		const activeShows = () => o.page.evaluate(() => {
			const view = document.querySelector('.workspace-leaf.mod-active .markdown-preview-view');
			return { title: !!view?.querySelector('.inline-title')?.checkVisibility(), props: !!view?.querySelector('.metadata-container')?.checkVisibility() };
		});
		await o.waitFor(async () => { const v = await activeShows(); return v.title && v.props; }, { what: 'a plain note shows its title and properties' });

		// The encounter party reads the sheet: level and AC.
		await o.eval((app, plugin) => plugin.syncPartyFromSheets());
		await o.waitFor(async () => (await o.eval((app, plugin) => JSON.stringify(plugin.settings.party.map(p => [p.name, p.level, p.maxHp, p.defense])))) === JSON.stringify([['Ilse Vane', 4, 26, 11]]), { what: 'party from the sheet' });
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			plugin.settings.party = [];
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});
