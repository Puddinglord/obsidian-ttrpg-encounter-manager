// 5e slash commands, fights per campaign, adding to a 5e fight.

import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { R } from '../lib/helpers.mjs';

test('5e slash commands: /monster, /spell, /encounter rated by 2024 XP, /statblock, /add into the 5e tracker, /roll with advantage, AC in /party-table', async (o) => {
	const C = 'Campaigns/Slash Coast';
	const note = `${C}/Prep.md`;
	const T = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			plugin.settings.party = [];
			if (plugin.settings.systemData) delete plugin.settings.systemData.dnd5e;
			await plugin.campaigns.createCampaign({ name: 'Slash Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Prep.md`, '# Prep\n\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, note)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(note, 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 2, ch: 0 }); ed.focus(); });
		const type = async (t) => { await o.page.keyboard.type(t, { delay: 15 }); await o.page.waitForTimeout(250); };
		const menu = o.page.locator('.suggestion-container .ev-slash-item');
		const titles = () => menu.locator('.ev-slash-title').allInnerTexts();

		// The bare menu offers 5e's commands, not Nimble's builders.
		await type('/');
		await o.waitFor(async () => (await menu.count()) > 10, { what: 'the slash menu' });
		const all = await titles();
		for (const c of ['/monster', '/spell', '/species', '/encounter', '/condition', '/new-monster', '/new-item']) assert.ok(all.includes(c), `${c} in ${all.join(' ')}`);
		for (const c of ['/legendary', '/minion', '/companion']) assert.ok(!all.includes(c), `${c} is Nimble's`);
		await o.page.keyboard.press('Backspace');

		// /encounter: four level-3 heroes, 4 Goblin Warriors + an Ogre = 650 XP, past Low: Moderate.
		await type('/enc 4 goblin warrior, ogre');
		await o.waitFor(async () => /Ogre/.test(await menu.first().textContent()), { what: 'encounter suggestion' });
		assert.match(await menu.first().locator('.ev-slash-badge').innerText(), /^Moderate$/i);
		assert.match(await menu.first().locator('.ev-slash-detail').innerText(), /650 XP/);
		await o.page.keyboard.press('Enter');
		await type('Boss: /monster ogre');
		await o.waitFor(async () => (await titles())[0] === 'Ogre', { what: 'Ogre first' });
		assert.match(await menu.first().locator('.ev-slash-detail').innerText(), /CR 2/);
		await o.page.keyboard.press('Enter');
		await type('/spell school:evocation level:3 class:wiz');
		await o.waitFor(async () => (await titles()).includes('Fireball'), { what: 'Fireball by its facets' });
		assert.ok(!(await titles()).includes('Magic Missile'));
		for (let i = 0; i < 'school:evocation level:3 class:wiz'.length + 7; i++) await o.page.keyboard.press('Backspace');
		await type('/spell firebal');
		await o.waitFor(async () => (await titles())[0] === 'Fireball', { what: 'Fireball' });
		await o.page.keyboard.press('Enter');
		await o.page.keyboard.press('Enter');
		await type('/roll +5');
		await o.waitFor(async () => (await titles()).some(t => /advantage/.test(t)), { what: 'advantage row' });
		await o.page.keyboard.press('ArrowDown');
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(300);
		await o.page.keyboard.press('Enter');
		await type('/statblock goblin war');
		await o.waitFor(async () => (await titles())[0] === 'Goblin Warrior', { what: 'Goblin Warrior stat block' });
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(300);

		const text = await o.eval((app) => app.workspace.activeEditor.editor.getValue());
		assert.match(text, /```nimble-encounter\nname: New encounter\nmonsters:\n- 4 Goblin Warrior\n- 1 Ogre\n```\nBoss: `5e:Ogre` `5e:spell:Fireball` /);
		assert.match(text, /🎲 1d20\+5 \(advantage\) → \*\*\d+\*\*/);
		assert.match(text, /```5e\nname: Goblin Warrior\n[\s\S]*\n```/);
		assert.match(await o.eval((app, plugin) => plugin.settings.rollLog[0]?.detail ?? ''), /\[\d+, \d+\]|drop/i);

		// /add: straight into the 5e tracker.
		await type('/add 2 ogre');
		await o.waitFor(async () => /Add 2 × Ogre/.test(await menu.first().textContent()), { what: 'add suggestion' });
		await o.page.keyboard.press('Enter');
		await o.page.locator(T).waitFor({ timeout: 5000 });
		await o.waitFor(async () => (await o.page.locator(`${T} .dnd5e-combatant`).count()) === 2, { what: 'two ogres' });
		assert.doesNotMatch(await o.eval((app, plugin, p) => app.vault.cachedRead(app.vault.getAbstractFileByPath(p)), note), /\/add/);

		// /add with nothing after it: the monster picker, as in Nimble.
		await o.openFile(note, 'source');
		const saved = await o.eval((app) => app.workspace.activeEditor.editor.getValue());
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: ed.lineCount() - 1, ch: ed.getLine(ed.lineCount() - 1).length }); ed.focus(); });
		await o.page.keyboard.press('Enter');
		await type('/add');
		await o.waitFor(async () => (await titles())[0] === '/add', { what: '/add' });
		await o.page.keyboard.press('Enter');
		const PICK = '.modal.dnd5e-cmpx-modal';
		await o.page.locator(PICK).waitFor({ timeout: 3000 });
		assert.match(await o.page.locator(`${PICK} .modal-title`).innerText(), /Add to the fight/);
		await o.page.keyboard.press('Escape');
		await o.waitFor(async () => (await o.page.locator(PICK).count()) === 0, { what: 'the picker to close' });
		assert.doesNotMatch(await o.eval((app) => app.workspace.activeEditor.editor.getValue()), /\/add/);
		// The note as it was, so the blank line left behind doesn't turn /party-table's lines below into a formatted table.
		await o.eval((app, _p, text) => app.workspace.activeEditor.editor.setValue(text), saved);

		// The palette's game commands, the same ids as Nimble's, act on the 5e fight: start, next turn, end.
		const can = (id) => o.eval((app, _p, id) => app.commands.findCommand(`nimble-gm:${id}`)?.checkCallback?.(true) ?? null, id);
		const fight = () => o.eval((app, plugin) => { const f = plugin.runtime('dnd5e').fights.fight; return { round: f.round, turn: f.turnId ?? null, n: f.combatants.length }; });
		assert.equal(await can('start-combat'), true, 'a fight to start');
		assert.equal(await can('next-turn'), false, 'no turns before it starts');
		assert.equal(await can('end-combat'), false, 'nothing to end');
		assert.equal(await can('next-round'), false, 'Nimble\'s rounds aren\'t 5e\'s');
		assert.equal(await can('resume-combat'), false);
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:start-combat'));
		await o.waitFor(async () => (await fight()).round === 1, { what: 'combat started from the palette' });
		const first = (await fight()).turn;
		assert.ok(first, 'someone is up');
		assert.equal(await can('start-combat'), false, 'already started');
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:next-turn'));
		await o.waitFor(async () => (await fight()).turn !== first, { what: 'the next turn' });
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:end-combat'));
		await o.waitFor(async () => (await fight()).round === 0, { what: 'combat ended from the palette' });
		// Add monster opens 5e's picker; Search the compendium, 5e's dialog; Add the party with no party, the party editor.
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:add-monster'));
		await o.page.locator(`${PICK} .modal-title`, { hasText: 'Add to the fight' }).waitFor({ timeout: 3000 });
		await o.page.keyboard.press('Escape');
		await o.waitFor(async () => (await o.page.locator(PICK).count()) === 0, { what: 'the picker to close' });
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:search-compendium'));
		await o.page.locator(`${PICK} .modal-title`, { hasText: 'Compendium' }).waitFor({ timeout: 3000 });
		await o.page.keyboard.press('Escape');
		await o.waitFor(async () => (await o.page.locator(PICK).count()) === 0, { what: 'the dialog to close' });
		const before = (await fight()).n;
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:add-party'));
		await o.waitFor(async () => (await o.page.locator('.modal-container .modal').count()) === 1, { what: 'the party editor' });
		assert.equal((await fight()).n, before, 'no heroes to add');
		await o.page.keyboard.press('Escape');
		await o.waitFor(async () => (await o.page.locator('.modal-container .modal').count()) === 0, { what: 'the party editor to close' });

		// /party-table says AC in a 5e campaign.
		await o.eval(async (app, plugin) => { plugin.settings.party = [{ id: 'h1', name: 'Ilse', level: 3, maxHp: 24, defense: 16 }]; });
		await o.openFile(note, 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: ed.lineCount() - 1, ch: ed.getLine(ed.lineCount() - 1).length }); ed.focus(); });
		await o.page.keyboard.press('Enter');
		await type('/party-table');
		await o.waitFor(async () => (await titles())[0] === '/party-table', { what: '/party-table' });
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(300);
		assert.match(await o.eval((app) => app.workspace.activeEditor.editor.getValue()), /\| Hero \| Class \| Level \| HP \| AC \|\n[^\n]*\n\| Ilse \| {2}\| 3 \| 24 \| 16 \|/);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-tracker');
			plugin.settings.party = [];
			if (plugin.settings.systemData) delete plugin.settings.systemData.dnd5e;
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('fights follow the campaign: each campaign keeps its own, and the tracker switches to the campaign\'s game', async (o) => {
	const A = 'Campaigns/Follow Coast', B = 'Campaigns/Follow Vale';
	const TR5 = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	const TRN = '.workspace-leaf-content[data-type="nimble-encounter-tracker"]';
	try {
		await o.eval(async (app, plugin, [A, B]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const c of [A, B]) { const old = app.vault.getAbstractFileByPath(c); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Follow Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await plugin.campaigns.createCampaign({ name: 'Follow Vale', level: 2, heroes: 4, starter: false });
			await app.vault.create(`${A}/Fight.md`, '```nimble-encounter\nname: Bridge toll\nmonsters:\n- 2 `5e:Goblin Warrior`\n```\n');
			await app.vault.create(`${B}/Note.md`, 'A Nimble note.\n');
		}, [A, B]);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, `${A}/Fight.md`)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(`${A}/Fight.md`, 'preview');
		await o.page.locator(`${R} .dnd5e-encounter button`, { hasText: 'Run' }).click();
		await o.waitFor(async () => (await o.page.locator(`${TR5} .dnd5e-combatant`).count()) === 2, { what: 'two goblins in the 5e tracker' });

		// A Nimble campaign: the same panel becomes Nimble's tracker, with no goblins in it.
		await o.openFile(`${B}/Note.md`, 'preview');
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.campaigns.active?.folder)) === B, { what: 'Nimble campaign active' });
		await o.waitFor(async () => (await o.page.locator(TRN).count()) === 1 && (await o.page.locator(TR5).count()) === 0, { what: 'the tracker switched to Nimble\'s' });
		assert.equal(await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.combatants.length), 0, 'the Nimble campaign has no 5e fight');

		// Back to the 5e campaign: its fight comes back.
		await o.openFile(`${A}/Fight.md`, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${TR5} .dnd5e-combatant`).count()) === 2, { what: 'the goblins came back with their campaign' });
		assert.equal(await o.page.locator(TRN).count(), 0);
	} finally {
		await o.eval(async (app, plugin, [A, B]) => {
			app.workspace.detachLeavesOfType('nimble-dnd5e-tracker');
			await plugin.campaigns.setActive(null);
			for (const c of [A, B]) { const f = app.vault.getAbstractFileByPath(c); if (f) await app.vault.delete(f, true); }
			if (plugin.settings.systemData) delete plugin.settings.systemData.dnd5e;
		}, [A, B]);
	}
});

test('5e: Add to fight from Omnisearch and the quick look; "2 goblin warrior" adds two', async (o) => {
	const C = 'Campaigns/Add Coast';
	const SP = '.modal-container .prompt.ev-omnisearch';
	const count = () => o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.combatants.map(c => c.label));
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Add Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Notes.md`, 'Notes.\n');
		}, C);
		await o.openFile(`${C}/Notes.md`, 'preview');
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });
		await o.eval((app, plugin) => { plugin.runtime('dnd5e').fights.put(undefined); });

		// Omnisearch → the Wyvern's quick look → Add to fight.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:spotlight'); });
		await o.page.locator(`${SP} .prompt-input`).fill('wyvern');
		await o.waitFor(async () => /Wyvern/.test(await o.page.locator(`${SP} .suggestion-item`).first().innerText().catch(() => '')), { what: 'Wyvern in Omnisearch' });
		await o.page.keyboard.press('Enter');
		const add = o.page.locator('.modal.dnd5e-quick-look button', { hasText: 'Add to fight' });
		await add.waitFor({ timeout: 3000 });
		await add.click();
		await o.waitFor(async () => (await count()).join() === 'Wyvern', { what: 'the Wyvern in the fight' });
		await o.page.keyboard.press('Escape');
		await o.page.waitForTimeout(200);
		await o.eval(() => document.querySelectorAll('.modal-container').forEach(n => n.remove()));

		// "2 goblin warrior": Enter adds two.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:spotlight'); });
		await o.page.locator(`${SP} .prompt-input`).fill('2 goblin warrior');
		await o.waitFor(async () => /Add 2 × Goblin Warrior/.test(await o.page.locator(`${SP} .suggestion-item`).first().innerText().catch(() => '')), { what: 'the add row' });
		await o.page.keyboard.press('Enter');
		await o.waitFor(async () => (await count()).length === 3, { what: 'two goblins added' });
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-tracker');
			plugin.runtime('dnd5e').fights.put(undefined);
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});
