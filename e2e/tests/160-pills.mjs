// Pill alignment in both games (with the 5e campaign test that sits between them).

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pillOffenders, PILL_SELECTORS } from '../align.mjs';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, S, T, PREVIEW, PARTY, resetEncounter, card, typeHp, mainButton, parkMouse, CMP, openCompendiumTab, CP, clickMenu, pickCondition5e, read, SHEET_NOTE, camp, withSheetNote, measurePills } from '../lib/helpers.mjs';

test('pills: every icon and label sits on its pill centre line (within 1px)', async (o) => {
	await resetEncounter(o);
	const measure = async (root) => o.page.evaluate(pillOffenders, { root, tolerance: 1, selectors: PILL_SELECTORS });
	const bad = [];
	await withSheetNote(o, async () => {
		await o.openFile(SHEET_NOTE, 'preview');
		await o.page.waitForTimeout(600);
		bad.push(...await measure('.markdown-reading-view .nimble-sheet'));
		// The level-up wizard, every step.
		await camp(o, o.page.locator('.markdown-reading-view .nimble-sheet'), 'Level up');
		const lv = o.page.locator('.modal.nimble-levelup');
		await lv.waitFor();
		const steps = await lv.locator('.lu-dot').count();
		for (let k = 0; k < steps; k++) {
			await lv.locator('.lu-dot').nth(k).click();
			if (k === 1) await lv.locator('.lu-hp-option', { hasText: 'Take the flat bonus' }).click();
			await o.page.waitForTimeout(450);
			bad.push(...await measure('.modal.nimble-levelup'));
		}
		await o.page.keyboard.press('Escape');
	});
	// New character, every step of a level 4 Songweaver (a school, Utility Spells, a subclass, the stat boxes).
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
	const m = o.page.locator('.modal.nimble-newchar-modal');
	await m.waitFor();
	await m.locator('input.lu-name-input').fill('Pill Check');
	await m.locator('select[data-k="class"]').selectOption('Songweaver');
	await m.locator('select[data-k="background"]').selectOption('Academy Dropout');
	for (let i = 0; i < 3; i++) await m.locator('[data-k="level-plus"]').click();
	const steps = await m.locator('.lu-dot').count();
	for (let k = 0; k < steps; k++) {
		await m.locator('.lu-dot').nth(k).click();
		await o.page.waitForTimeout(450);
		const panel = m.locator('.lu-panel.is-active');
		if (await panel.locator('.lu-sub-band-choose').count()) await panel.locator('.lu-sub-band-choose').click();
		if (await panel.locator('.lu-school').count()) await panel.locator('.lu-school').first().click();
		if (await panel.locator('.lu-place').count()) await panel.locator('.lu-place .ns-stat-box').first().click();
		await o.page.waitForTimeout(300);
		bad.push(...(await measure('.modal.nimble-newchar-modal')).map(b => ({ step: k, ...b })));
	}
	await o.page.keyboard.press('Escape');
	assert.deepEqual(bad, [], 'misaligned pills');
});

test('pills: Nimble references, stat block buttons, compendium, Omnisearch and the slash menu line up', async (o) => {
	const bad = [];
	// The tracker mid-fight: the ticker, the side switch, a hero's card with a timed condition, the turn control;
	// then the legendary beat, a Bloodied moment, and a hero's keypad with Defend and Interpose.
	await resetEncounter(o, { party: PARTY });
	await o.eval((app, plugin) => {
		const st = plugin.runtime('nimble').encounters;
		const enc = st.ensureActive();
		st.addParty(enc.id);
		st.add(plugin.runtime('nimble').index.get('Krogg, Goblin King').monster, undefined, 1, enc.id);
		st.start(enc.id);
		const aria = enc.creatures.find(c => c.label === 'Aria');
		st.addCondition(enc.id, aria.id, 'Dazed', { rounds: 2 });
		st.setActing(enc.id, aria.id);
	});
	await o.waitFor(async () => (await o.page.locator(`${T} .ev-card .creature-label`).allTextContents()).join() === 'Aria', { what: 'Aria on the card' });
	await measurePills(o, bad, 'Nimble tracker (a hero acting)', T);
	await mainButton(o).click();
	await o.page.locator(`${T} .ev-card.is-beat`).waitFor({ timeout: 2000 });
	await typeHp(o, 'Krogg, Goblin King', '50');
	await o.page.locator(`${T} .ev-moment`).first().waitFor({ timeout: 2000 });
	await measurePills(o, bad, 'Nimble tracker (the legendary beat)', T);
	await card(o, 'Bram').locator('.hp-display').click();
	await o.page.keyboard.type('6');
	await o.page.locator('.nimble-hp-pad .qa-defend').click();
	await o.page.locator('.nimble-hp-pad .qa-interpose').click();
	await o.page.waitForTimeout(200);
	await measurePills(o, bad, 'Nimble HP keypad', '.nimble-hp-pad');
	await o.page.keyboard.press('Escape');
	await resetEncounter(o);
	// Inline references: monsters [level | name | +], compendium entries [icon | name], unknown names; both views.
	await o.openFile('Compendium refs.md', 'preview');
	await o.waitFor(async () => (await o.page.locator(`${R} .nimble-inline-ref.is-compendium`).count()) >= 8, { what: 'compendium refs' });
	await o.page.waitForTimeout(200);
	await o.page.locator(`${R} .nimble-inline-ref.kind-spell`).first().screenshot({ path: join(ARTIFACTS, 'pill-nimble-spell.png') });
	await measurePills(o, bad, 'Nimble refs (reading)', `${R}`);
	await o.openFile('Adventure.md', 'preview');
	await o.waitFor(async () => (await o.page.locator(`${R} .nimble-inline-ref.nimble-inline-found`).count()) >= 2, { what: 'monster refs' });
	await measurePills(o, bad, 'Nimble monster refs (reading)', `${R}`);
	// A monster's quick look: its buttons and the stat block's badges.
	await o.page.locator(`${R} .nimble-inline-ref.nimble-inline-found .nimble-inline-name`).first().click();
	await o.page.locator('.modal.nimble-record-modal').waitFor({ timeout: 3000 });
	await o.page.waitForTimeout(200);
	await measurePills(o, bad, 'Nimble quick look', '.modal.nimble-record-modal');
	await o.page.keyboard.press('Escape');
	// The hover card, with its Add button.
	await o.page.locator(`${R} .nimble-inline-ref.nimble-inline-found .nimble-inline-name`).first().hover();
	await o.page.locator('.nimble-hover-preview .nimble-statblock').waitFor({ timeout: 3000 });
	await o.page.waitForTimeout(200);
	await measurePills(o, bad, 'Nimble hover card', '.nimble-hover-preview');
	await parkMouse(o);
	await o.openFile('Compendium refs.md', 'source');
	await o.waitFor(async () => (await o.page.locator(`${S} .nimble-inline-ref.is-compendium`).count()) >= 8, { what: 'Live Preview refs' });
	await measurePills(o, bad, 'Nimble refs (Live Preview)', `${S}`);
	// A stat block and its buttons.
	await o.openFile('Bestiary/Goblin Boss.md', 'preview');
	await o.page.locator(`${R} .nimble-statblock`).first().waitFor();
	await measurePills(o, bad, 'Nimble stat block', `${R}`);
	// The compendium: tabs, rows with their pills and tags, a page with its buttons, a filter chip.
	await openCompendiumTab(o);
	await o.page.locator(`${CMP} .nimble-cmpx-input`).pressSequentially('level:1 ', { delay: 20 });
	await o.waitFor(async () => (await o.page.locator(`${CMP} .nimble-cmpx-chip`).count()) === 1, { what: 'a filter chip' });
	await o.page.waitForTimeout(300);
	await measurePills(o, bad, 'Nimble compendium', CMP);
	// The filter and sort panels, then a spell's card and a class's page (its facts, level boxes, folding rows).
	await o.page.locator(`${CMP} .nimble-cmpx-filter`).click();
	await o.page.waitForTimeout(200);
	await measurePills(o, bad, 'Nimble compendium (filters)', CMP);
	await o.page.locator(`${CMP} .nimble-cmpx-sort`).click();
	await o.page.waitForTimeout(200);
	await measurePills(o, bad, 'Nimble compendium (sorting)', CMP);
	await o.page.locator(`${CMP} .nimble-cmpx-sort`).click();
	await o.eval((app) => { const leaf = app.workspace.getLeavesOfType('nimble-bestiary')[0]; app.workspace.revealLeaf(leaf); leaf?.view.select('spell:pyroclasm'); });
	await o.page.locator(`${CMP} .nimble-cmpx-detail .nimble-cmp-card.kind-spell`).waitFor({ timeout: 3000 });
	await measurePills(o, bad, 'Nimble compendium (a spell)', `${CMP} .nimble-cmpx-detail`);
	await o.eval((app) => { const leaf = app.workspace.getLeavesOfType('nimble-bestiary')[0]; app.workspace.revealLeaf(leaf); leaf?.view.select('class:oathsworn'); });
	await o.page.locator(`${CMP} .nimble-cmpx-detail .nimble-cmp-card.kind-class`).waitFor({ timeout: 3000 });
	await o.page.locator(`${CMP} .nimble-cmpx-detail .nimble-cmp-summary`).first().click();
	await o.page.waitForTimeout(200);
	await measurePills(o, bad, 'Nimble compendium (a class)', `${CMP} .nimble-cmpx-detail`);
	// Omnisearch with a typed filter.
	await o.eval((app) => { app.commands.executeCommandById('nimble-gm:spotlight'); });
	const SP = '.modal-container .prompt.nimble-omnisearch';
	await o.page.locator(`${SP} .prompt-input`).fill('level:2 gob');
	await o.waitFor(async () => (await o.page.locator(`${SP} .nimble-cmpx-chip`).count()) >= 1, { what: 'Omnisearch chip' });
	await o.page.waitForTimeout(300);
	await measurePills(o, bad, 'Nimble Omnisearch', SP);
	await o.page.keyboard.press('Escape');
	// The slash menu, with a difficulty badge.
	await o.eval(async (app) => {
		const old = app.vault.getAbstractFileByPath('Pill slash.md');
		if (old) await app.vault.delete(old);
		await app.vault.create('Pill slash.md', '# Prep\n\n');
	});
	await o.openFile('Pill slash.md', 'source');
	await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 2, ch: 0 }); ed.focus(); });
	await o.page.keyboard.type('/', { delay: 15 });
	await o.waitFor(async () => (await o.page.locator('.suggestion-container .nimble-slash-item').count()) > 10, { what: 'the slash menu' });
	await o.page.keyboard.type('enc', { delay: 15 });
	await o.page.waitForTimeout(250);
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(250);
	await o.page.keyboard.type('3 goblin minion, krogg', { delay: 15 });
	await o.waitFor(async () => (await o.page.locator('.suggestion-container .nimble-slash-badge').count()) >= 1, { what: 'slash menu badge' });
	await measurePills(o, bad, 'Slash menu (encounter)', '.suggestion-container');
	await o.page.keyboard.press('Escape');
	await o.eval(async (app) => { const f = app.vault.getAbstractFileByPath('Pill slash.md'); if (f) await app.vault.delete(f); });
	assert.deepEqual(bad, [], 'misaligned pills');
});

test('pills: 5e references, stat block, compendium, tracker and character sheet line up', async (o) => {
	const C = 'Campaigns/Pill Coast';
	const note = `${C}/Session.md`;
	const V = '.workspace-leaf-content[data-type="nimble-dnd5e-compendium"]';
	const TR = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	const bad = [];
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			plugin.settings.party = [];
			await plugin.campaigns.createCampaign({ name: 'Pill Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Session.md`, [
				'# Session', '',
				'A `5e:Goblin Warrior` casts `5e:spell:Fireball`, drinks a `5e:item:Potion of Healing`, falls `5e:Prone` and meets a `5e:Nobody Knows`.', '',
				'```5e', 'name: Ash Wight', 'type: Undead', 'ac: 14 (studded leather)', 'hp: 45 (6d8 + 18)', 'speed: 30 ft.',
				'str: 15', 'dex: 14', 'con: 16', 'int: 10', 'wis: 13', 'cha: 15', 'cr: 3',
				'actions:', '- Claw: Melee Attack Roll: +4, reach 5 ft. Hit: 6 (1d8 + 2) Slashing damage.', '```', '',
				'```nimble-encounter', 'name: Road ambush', 'monsters:', '- 2 `5e:Goblin Warrior`', '- Ogre', '```', '',
			].join('\n'));
			await app.vault.create(`${C}/Ilse.md`, [
				'---', 'title: Ilse', 'class: Wizard', 'level: 5', 'edition: "2024"', 'str: 8', 'dex: 14', 'con: 13', 'int: 17', 'wis: 12', 'cha: 10',
				'skills: [Arcana, History]', 'spells: [Fire Bolt, Sacred Flame, Shield, Hellish Rebuke, Fireball, Hold Person]', 'conditions: [Prone]', 'exhaustion: 1', 'inspiration: true', 'inventory:', '  - { name: Dagger, equipped: true }', '  - { name: Potion of Healing, qty: 2 }', 'gold: 12', '---', '', '```5e-sheet', '```', '',
			].join('\n'));
			// An NPC on the Priest's stats, with her own AC: the mini sheet under her card.
			await app.vault.create(`${C}/Odile.md`, ['---', 'nimble: npc', 'role: Keeper of the chapel', 'statblock: Priest', 'ac: 15', 'hp: 30', 'cr: 2', '---', '', '```nimble-npc', 'Wants: The bell raised.', '```', ''].join('\n'));
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, note)) === 'dnd5e', { what: '5e campaign' });

		// References in both views, the stat block, the encounter block.
		await o.openFile(note, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref.dnd5e-hit`).count()) >= 3, { what: 'compendium refs' });
		await o.page.locator(`${R} .dnd5e-encounter`).waitFor();
		await o.page.waitForTimeout(300);
		await o.page.locator(`${R} p`, { has: o.page.locator('.dnd5e-ref') }).first().screenshot({ path: join(ARTIFACTS, 'pill-5e-refs.png') });
		// Every reference sits on the line the same way: a spell's (icon first) as high as a monster's (level first).
		const tops = await o.page.locator(`${R} p`, { has: o.page.locator('.dnd5e-ref') }).first().evaluate((p) => {
			const line = (n) => Math.round(n.getBoundingClientRect().top / 4);
			const refs = [...p.querySelectorAll('.nimble-inline-ref')];
			const first = refs.filter(r => line(r) === line(refs[0]));
			return first.map(r => ({ cls: r.className, top: r.getBoundingClientRect().top }));
		});
		assert.ok(tops.length >= 2, 'two references on the first line');
		for (const t of tops) assert.ok(Math.abs(t.top - tops[0].top) < 0.6, `${t.cls} sits ${(t.top - tops[0].top).toFixed(1)}px off the monster reference`);
		await measurePills(o, bad, '5e note (reading)', `${R}`);
		await o.openFile(note, 'source');
		await o.waitFor(async () => (await o.page.locator(`${S} .dnd5e-ref.dnd5e-hit`).count()) >= 3, { what: 'Live Preview refs' });
		await measurePills(o, bad, '5e note (Live Preview)', `${S}`);
		// A monster's quick look: the stat block with its buttons.
		await o.openFile(note, 'preview');
		await o.page.locator(`${R} .dnd5e-ref`).first().locator('.nimble-inline-name').click();
		await o.page.locator('.modal.dnd5e-quick-look .dnd5e-statblock').waitFor({ timeout: 3000 });
		await measurePills(o, bad, '5e quick look', '.modal.dnd5e-quick-look');
		await o.page.keyboard.press('Escape');

		// The compendium: spells with a filter chip and Fireball's page; monsters with their tags.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:open-bestiary'); });
		await o.page.locator(V).waitFor({ timeout: 5000 });
		const input = o.page.locator(`${V} .nimble-cmpx-input`);
		await o.page.locator(`${V} .nimble-cmpx-seg`, { hasText: 'Spells' }).click();
		await input.fill('');
		await input.pressSequentially('level:3 fireball', { delay: 20 });
		await o.waitFor(async () => (await o.page.locator(`${V} .nimble-cmpx-row.is-selected .nimble-cmpx-row-name`).innerText().catch(() => '')) === 'Fireball', { what: 'Fireball selected' });
		await o.page.waitForTimeout(300);
		await measurePills(o, bad, '5e compendium (spells)', V);
		await o.page.locator(`${V} .nimble-cmpx-seg`, { hasText: 'Monsters' }).click();
		await input.fill('goblin');
		await o.waitFor(async () => (await o.page.locator(`${V} .nimble-cmpx-row.is-selected`).count()) === 1, { what: 'a monster selected' });
		await o.page.waitForTimeout(300);
		await measurePills(o, bad, '5e compendium (monsters)', V);
		// By challenge, under their CR headings.
		await input.fill('');
		await o.waitFor(async () => (await o.page.locator(`${V} .nimble-cmpx-group`).count()) > 0, { what: 'CR headings' });
		await measurePills(o, bad, '5e compendium (by challenge)', V);

		// The tracker before the fight (Roll all, the boxes), then mid-fight: the Ogre's card with a condition, the queue.
		await o.openFile(note, 'preview');
		await o.page.locator(`${R} .dnd5e-encounter button`, { hasText: 'Run' }).click();
		await o.page.locator(TR).waitFor({ timeout: 5000 });
		await o.waitFor(async () => (await o.page.locator(`${TR} .dnd5e-combatant`).count()) === 3, { what: 'three combatants' });
		await measurePills(o, bad, '5e tracker (setting up)', TR);
		await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.change(f => { for (const c of f.combatants) c.init = c.name === 'Ogre' ? 20 : 10; }));
		await o.page.locator(`${TR} button`, { hasText: 'Start combat' }).click();
		const ogre = o.page.locator(`${TR} .dnd5e-combatant.is-turn`);
		await ogre.waitFor({ timeout: 3000 });
		await pickCondition5e(o, ogre, 'Prone');
		await o.waitFor(async () => (await ogre.locator('.dnd5e-condition').count()) === 1, { what: 'Prone chip' });
		await measurePills(o, bad, '5e tracker', TR);

		// The character sheet, and a rules term's card.
		await o.openFile(`${C}/Ilse.md`, 'preview');
		await o.page.locator(`${R} .dnd5e-sheet`).waitFor({ timeout: 5000 });
		await o.page.waitForTimeout(300);
		await measurePills(o, bad, '5e sheet', `${R} .dnd5e-sheet`);
		for (const t of ['spells', 'features', 'inventory']) {
			await o.page.locator(`${R} .dnd5e-tab[data-tab="${t}"]`).click();
			await o.page.locator(`${R} .dnd5e-panel.is-${t}`).waitFor();
			await measurePills(o, bad, `5e sheet (${t})`, `${R} .dnd5e-sheet`);
		}
		// The NPC's mini sheet: its buttons, skills, saves, actions (one opened to its words).
		await o.openFile(`${C}/Odile.md`, 'preview');
		await o.page.locator(`${R} .dnd5e-npc-stats .dnd5e-npc-act`).first().waitFor({ timeout: 5000 });
		await o.page.locator(`${R} .dnd5e-npc-act-name`).first().click();
		await o.page.waitForTimeout(300);
		await measurePills(o, bad, '5e NPC stats', `${R} .dnd5e-npc-stats`);
		await o.openFile(`${C}/Ilse.md`, 'preview');
		await o.page.locator(`${R} .dnd5e-sheet`).waitFor({ timeout: 5000 });
		await o.page.locator(`${R} .dnd5e-tab[data-tab="actions"]`).click();
		const term = o.page.locator(`${R} .dnd5e-sheet .ev-term`).first();
		if (await term.count()) {
			await term.click();
			await o.page.locator('.ev-term-popover').waitFor({ timeout: 3000 });
			await measurePills(o, bad, 'rules term card', '.ev-term-popover');
			await o.page.keyboard.press('Escape');
		}

		// New character: the skill chips (the background's ticked, the class's to pick) and the sheet in brief.
		const B = '.modal.nimble-entity-builder';
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:new-character'); });
		await o.page.locator(B).waitFor({ timeout: 3000 });
		await o.page.locator(`${B} .eb-panel.is-active select[data-field="Class"]`).selectOption('Wizard');
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Skills' }).click();
		await o.page.locator(`${B} .eb-panel.is-active .eb-pick[data-value="Arcana"]`).click();
		await o.page.waitForTimeout(500);
		await measurePills(o, bad, '5e New character', B);
		// Closed as a person would: with choices made, it asks first.
		await o.page.keyboard.press('Escape');
		await o.page.locator('.modal-container button.mod-warning', { hasText: 'Discard' }).click();
		await o.page.locator(B).waitFor({ state: 'detached' });

		// Omnisearch in a 5e campaign, with a typed filter.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:spotlight'); });
		const SP = '.modal-container .prompt.nimble-omnisearch';
		await o.page.locator(`${SP} .prompt-input`).fill('school:evocation fire');
		await o.waitFor(async () => (await o.page.locator(`${SP} .nimble-cmpx-chip`).count()) >= 1, { what: 'Omnisearch chip' });
		await o.page.waitForTimeout(300);
		await measurePills(o, bad, '5e Omnisearch', SP);
		await o.page.keyboard.press('Escape');
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container, .ev-term-popover').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-tracker');
			app.workspace.detachLeavesOfType('nimble-dnd5e-compendium');
			plugin.settings.party = [];
			if (plugin.settings.systemData) delete plugin.settings.systemData.dnd5e;
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
	assert.deepEqual(bad, [], 'misaligned pills');
});

test('game systems: a new campaign can be 5e (2014 rules), and Campaign settings switch it back to Nimble', async (o) => {
	const home = 'Campaigns/Dragon Coast/Dragon Coast.md';
	try {
		await o.eval(async (app) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath('Campaigns/Dragon Coast');
			if (old) await app.vault.delete(old, true);
			app.commands.executeCommandById('nimble-gm:new-campaign');
		});
		const modal = o.page.locator('.modal.nimble-new-campaign');
		await modal.waitFor({ timeout: 3000 });
		const options = await modal.locator('select').first().locator('option').allInnerTexts();
		assert.deepEqual(options, ['Nimble', '5e, 2024 rules (SRD 5.2)', '5e, 2014 rules (SRD 5.1)']);
		assert.equal(await modal.locator('select').first().inputValue(), 'nimble');
		await modal.locator('input[type="text"]').first().fill('Dragon Coast');
		await modal.locator('select').first().selectOption({ label: '5e, 2014 rules (SRD 5.1)' });
		await modal.locator('button', { hasText: 'Create campaign' }).click();
		await o.waitFor(async () => o.eval((app, _p, path) => !!app.vault.getAbstractFileByPath(path), home), { what: 'home note' });
		const text = await read(o, home);
		assert.match(text, /system: 5e/);
		assert.match(text, /edition: 2014/);
		await o.waitFor(async () => (await o.eval((app, plugin, path) => plugin.system(path).id, home)) === 'dnd5e', { what: '5e resolved' });
		assert.equal(await o.eval((app, plugin, path) => plugin.edition(path), home), '2014');
		assert.equal(await o.eval((app, plugin, path) => plugin.system(path).conditions(plugin.edition(path)).length, home), 15);

		// Campaign settings show the same picker, set to this campaign's system, and switch it.
		await o.eval(async (app, plugin) => { await plugin.openCampaignView(); });
		await o.page.locator(`${CP} .campaign-switch-btn`).first().click();
		await clickMenu(o, 'Campaign settings…');
		const settings = o.page.locator('.modal.nimble-campaign-settings');
		await settings.waitFor({ timeout: 3000 });
		const select = settings.locator('select').filter({ has: o.page.locator('option', { hasText: '5e, 2014 rules' }) });
		assert.equal(await select.inputValue(), 'dnd5e:2014');
		await select.selectOption({ label: 'Nimble' });
		await settings.locator('button', { hasText: 'Save' }).click();
		await o.waitFor(async () => /system: Nimble/.test(await read(o, home)), { what: 'system: Nimble written' });
		assert.doesNotMatch(await read(o, home), /edition:/);
		await o.waitFor(async () => (await o.eval((app, plugin, path) => plugin.system(path).id, home)) === 'nimble', { what: 'Nimble resolved' });
		assert.equal(await o.eval((app, plugin, path) => plugin.edition(path), home), undefined);
	} finally {
		await o.eval(async (app, plugin) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath('Campaigns/Dragon Coast');
			if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		});
	}
});

test('pills: builders and dialogs line up (Add several, encounter builder, party, entity builder, roll toast, maps in both games)', async (o) => {
	const C = 'Campaigns/Tool Coast';
	const MAP = 'Tool Map.md';
	const bad = [];
	await resetEncounter(o);
	try {
		await o.eval(async (app, plugin, [C, MAP]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, MAP]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
			const c = document.createElement('canvas'); c.width = 400; c.height = 300;
			c.getContext('2d').fillRect(0, 0, 400, 300);
			const blob = await new Promise(r => c.toBlob(r, 'image/png'));
			if (!app.vault.getAbstractFileByPath('tool-map.png')) await app.vault.createBinary('tool-map.png', await blob.arrayBuffer());
			await app.vault.create(MAP, '```nimble-map\nimage: [[tool-map.png]]\npins:\n- 30, 30 | Q1. Gate | [[Adventure]] | encounter\n- 60, 60 | Hoard | | treasure\n```\n');
		}, [C, MAP]);

		// Add several, from a reference's Add menu.
		await o.openFile('Adventure.md');
		await parkMouse(o);
		await o.page.locator(`${R} .nimble-inline-name`, { hasText: /^Goblin$/ }).first().hover();
		await o.page.waitForSelector(`${PREVIEW} .statblock-action-more`, { timeout: 3000 });
		await o.page.locator(`${PREVIEW} .statblock-action-more`).click();
		await clickMenu(o, 'Add several…');
		await o.page.waitForSelector('.modal.nimble-count-modal');
		await o.page.locator('.modal.nimble-count-modal .nimble-count-seg', { hasText: 'Tougher' }).click();
		await o.page.waitForTimeout(350);
		await measurePills(o, bad, 'Add several', '.modal.nimble-count-modal');
		await o.page.keyboard.press('Escape');

		// Add monster: the line over the list.
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:add-monster'));
		await o.page.locator('.modal.nimble-cmpx-modal .is-then .nimble-difficulty').waitFor({ timeout: 4000 });
		await measurePills(o, bad, 'Add monster', '.modal.nimble-cmpx-modal .nimble-cmpx-status');
		await o.page.keyboard.press('Escape');
		await o.page.locator('.modal.nimble-cmpx-modal').waitFor({ state: 'detached', timeout: 3000 });

		// The encounter builder with two monsters in it, and its balance suggestions.
		const B = '.modal.nimble-entity-builder[data-kind="encounter"]';
		const measureBuilder = async (what) => {
			await o.eval((app) => app.commands.executeCommandById('nimble-gm:build-encounter'));
			await o.page.waitForSelector(B);
			await o.page.waitForTimeout(350);
			await measurePills(o, bad, `${what}: plan`, B);
			for (const [i, id] of ['Monsters', 'Tune', 'Notes', 'Review'].entries()) {
				await o.page.locator(`${B} .eb-dot`, { hasText: id }).click();
				await o.page.waitForTimeout(500);
				if (!i) {
					await o.page.locator(`${B} .nimble-cmpx-input`).fill('goblin');
					await o.page.waitForTimeout(200);
					await o.page.locator(`${B} .nimble-cmpx-row.is-card`).first().click();
					await o.page.locator(`${B} .nimble-cmpx-row.is-card`).nth(1).click();
					await o.page.waitForTimeout(250);
				}
				await measurePills(o, bad, `${what}: ${id.toLowerCase()}`, B);
				if (!i) {
					await o.page.locator(`${B} .nimble-cmpx-row.is-card .nimble-cmpx-row-btn`).nth(2).click();
					await o.page.waitForTimeout(300);
					await measurePills(o, bad, `${what}: peek`, `${B} .xb-peek-head`);
				}
			}
			await o.page.keyboard.press('Escape');
			await o.page.locator('.modal button', { hasText: 'Discard' }).click();
			await o.page.waitForSelector(B, { state: 'detached' });
		};
		await measureBuilder('encounter builder');

		// The party editor (outside a campaign it's a dialog).
		const active = await o.eval(async (app, plugin) => {
			document.querySelectorAll('.modal-container').forEach(n => n.remove());
			await plugin.campaigns.setActive(null);
			plugin.settings.party = [{ id: 'p1', name: 'Brakka', className: 'Berserker', level: 3, maxHp: 34, defense: 13, maxWounds: 6 }];
			plugin.openParty();
			return plugin.settings.activeCampaign ?? null;
		});
		assert.equal(active, null, 'no campaign active, so the party is a dialog');
		await o.page.waitForSelector('.modal.nimble-party-modal');
		await measurePills(o, bad, 'party editor', '.modal.nimble-party-modal');
		await o.page.keyboard.press('Escape');

		// New monster: the builder's step and kind chips, the verdict tag.
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-monster'));
		await o.page.waitForSelector('.nimble-entity-builder .eb-panel.is-active');
		await o.page.waitForTimeout(300);
		await measurePills(o, bad, 'Nimble monster builder', '.modal.nimble-entity-builder');
		await o.page.keyboard.press('Escape');
		await o.page.waitForSelector('.modal.nimble-entity-builder', { state: 'detached' });

		// A crit's toast: its CRIT tag.
		await o.eval((app, plugin) => plugin.rollDice('1d6+2', 'Pill test', 'attack', [6, 6, 3]));
		await o.page.waitForSelector('.notice .ev-roll-toast.is-crit');
		await measurePills(o, bad, 'roll toast', '.notice .ev-roll-toast');

		// A map with Nimble's encounter as tokens: the toolbar, pin labels, the tray.
		await o.eval(async (app, plugin) => {
			const nb = plugin.runtime('nimble');
			await nb.addToEncounter(nb.index.get('Goblin Boss').monster, 'Bestiary/Goblin Boss.md', 1);
		});
		await o.openFile(MAP, 'preview');
		await o.page.locator(`${R} .nimble-map-btn[aria-label="Show the current encounter as tokens"]`).click();
		await o.page.locator(`${R} .nimble-map-token.in-tray`).first().waitFor();
		await measurePills(o, bad, 'Nimble map', `${R} .nimble-map`);

		// 5e: the builder's edition tag, and a 5e campaign's map.
		await o.eval(async (app, plugin, C) => {
			await plugin.campaigns.createCampaign({ name: 'Tool Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Forge.md`, '# Forge\n');
			await app.vault.create(`${C}/Coast Map.md`, '```nimble-map\nimage: [[tool-map.png]]\npins:\n- 40, 40 | The bridge | | encounter\n```\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, `${C}/Forge.md`)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(`${C}/Forge.md`, 'preview');
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-monster'));
		await o.page.waitForSelector('.nimble-entity-builder.ev-sys-dnd5e .eb-panel.is-active');
		await o.page.waitForTimeout(300);
		await measurePills(o, bad, '5e monster builder', '.modal.nimble-entity-builder');
		// Its saves step: chips with the bonus each would come to.
		await o.page.locator('.modal.nimble-entity-builder .eb-dot', { hasText: 'Abilities' }).click();
		await o.page.waitForTimeout(400);
		await measurePills(o, bad, '5e monster builder: saves', '.modal.nimble-entity-builder');
		await o.page.keyboard.press('Escape');
		await o.page.locator('.modal.nimble-entity-builder').waitFor({ state: 'detached' });
		await measureBuilder('5e encounter builder');
		// 5e's character wizard: the roll, the skill and language chips (given and to pick), the summary's chips with their diamonds.
		const W = '.modal.nimble-entity-builder';
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
		await o.page.waitForSelector(`${W}.ev-sys-dnd5e .eb-panel.is-active`);
		await o.page.locator(`${W} .eb-dot`, { hasText: 'Abilities' }).click();
		await o.page.locator(`${W} .eb-panel.is-active [data-key="method"] .eb-seg-btn`, { hasText: 'Roll' }).click();
		await o.page.locator(`${W} .eb-panel.is-active .dnd5e-roll-btn`).waitFor();
		await o.page.waitForTimeout(400);
		await measurePills(o, bad, '5e character wizard: abilities', W);
		await o.page.locator(`${W} .eb-dot`, { hasText: 'Skills' }).click();
		await o.page.locator(`${W} .eb-panel.is-active [data-key="skills"] .eb-pick`).first().click();
		await o.page.waitForTimeout(400);
		await measurePills(o, bad, '5e character wizard: skills', W);
		await o.page.locator(`${W} .eb-dot`, { hasText: 'Tools' }).click();
		await o.page.waitForTimeout(400);
		await measurePills(o, bad, '5e character wizard: tools and languages', W);
		await o.page.keyboard.press('Escape');
		const discard = o.page.locator('.modal-container button.mod-warning', { hasText: 'Discard' });
		await discard.waitFor();
		await discard.click();
		await o.page.locator(W).waitFor({ state: 'detached' });
		await o.openFile(`${C}/Coast Map.md`, 'preview');
		await o.page.locator(`${R} .nimble-map.ev-sys-dnd5e .nimble-map-btn`).first().waitFor();
		await measurePills(o, bad, '5e map', `${R} .nimble-map`);
	} finally {
		await o.eval(async (app, plugin, [C, MAP]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, MAP]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
			plugin.settings.party = [];
		}, [C, MAP]);
	}
	assert.deepEqual(bad, [], 'misaligned pills');
});
