// 5e monsters and encounters: blocks, the 5e tracker, conditions, encounter settings.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, exact, clickMenu, pickCondition5e, hpPad5e, read, notices } from '../lib/helpers.mjs';

test('5e monsters: ```5e blocks in both layouts, 5e: references with CR, hover card, quick look, Copy to vault', async (o) => {
	const C = 'Campaigns/Sword Coast';
	const note = `${C}/Session 1.md`;
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, 'Campaigns/Old Rules']) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.createCampaign({ name: 'Sword Coast', level: 3, heroes: 4, starter: true, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Session 1.md`, [
				'# Session 1', '',
				'An ambush by `5e:Goblin Warrior`, an old-rules `5e:Goblin`, and a `5e:Nobody Knows`.', '',
				'```5e', 'name: Ash Wight', 'type: Undead', 'ac: 14 (studded leather)', 'hp: 45 (6d8 + 18)', 'speed: 30 ft.',
				'str: 15', 'dex: 14', 'con: 16', 'int: 10', 'wis: 13', 'cha: 15', 'saves: Con +5', 'cr: 3',
				'actions:', '- Claw: Melee Attack Roll: +4, reach 5 ft. Hit: 6 (1d8 + 2) Slashing damage.', '```', '',
			].join('\n'));
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, note)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(note, 'preview');
		const block = o.page.locator(`${R} .dnd5e-statblock`);
		await o.waitFor(async () => (await block.count()) === 1, { what: '5e stat block' });
		assert.ok(await block.evaluate(el => el.classList.contains('ed-2024')), '2024 layout in a 2024 campaign');
		assert.match(await block.locator('.dnd5e-name').innerText(), /Ash Wight/i);
		assert.match(await block.innerText(), /AC\s*14[\s\S]*Initiative\s*\+2 \(12\)[\s\S]*HP\s*45/);
		assert.match(await block.locator('.ab-con').innerText(), /16\s*\+3\s*\+5/);
		assert.match(await block.innerText(), /CR\s*3 \(XP 700; PB \+2\)/);
		// The attack bonus rolls a d20.
		await block.locator('.dnd5e-feature .dnd5e-roll.is-clickable').first().click();
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.settings.rollLog[0]?.expression)) === '1d20+4', { what: 'attack roll logged' });

		// References: the edition's monster, the other edition's when this one hasn't got it, and an unknown name.
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref.ev-inline-found`).count()) === 2, { what: 'two found refs' });
		const refs = await o.page.evaluate((R) => [...document.querySelectorAll(`${R} .dnd5e-ref`)].map(r => ({ name: r.dataset.dnd5eRef, cr: r.querySelector('.ev-inline-level')?.textContent ?? null, found: r.classList.contains('ev-inline-found') })), R);
		assert.deepEqual(refs, [{ name: 'Goblin Warrior', cr: '1/4', found: true }, { name: 'Goblin', cr: '1/4', found: true }, { name: 'Nobody Knows', cr: null, found: false }]);

		// Hover: the stat block card. Click: a quick look.
		const warrior = o.page.locator(`${R} .dnd5e-ref`).first().locator('.ev-inline-name');
		await warrior.hover();
		await o.waitFor(async () => (await o.page.locator('.ev-hover-preview .dnd5e-statblock').count()) === 1, { what: 'hover card' });
		assert.match(await o.page.locator('.ev-hover-preview .dnd5e-name').innerText(), /Goblin Warrior/i);
		await o.page.keyboard.press('Escape');
		// The card's Open (on touch) goes to the monster's page, as Nimble's does: an SRD monster's is its compendium entry.
		await o.eval((app, plugin, note) => { const rt = plugin.runtime('dnd5e'); rt.hover(rt.get('Goblin Warrior', note), note).open(); }, note);
		const CV = '.workspace-leaf-content[data-type="nimble-dnd5e-compendium"]';
		await o.waitFor(async () => /Goblin Warrior/i.test(await o.page.locator(`${CV} .ev-cmpx-row.is-selected .ev-cmpx-row-name`).innerText().catch(() => '')), { what: 'Goblin Warrior shown in the 5e compendium' });
		assert.equal(await o.page.locator('.modal.dnd5e-quick-look').count(), 0, 'no quick look');
		await o.eval((app) => app.workspace.detachLeavesOfType('nimble-dnd5e-compendium'));
		await o.openFile(note, 'preview');
		await warrior.click();
		const look = o.page.locator('.modal.dnd5e-quick-look');
		await look.waitFor({ timeout: 3000 });
		assert.match(await look.locator('.record-sub').innerText(), /CR 1\/4/);
		assert.ok(await look.locator('.dnd5e-statblock.ed-2024').count() === 1);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-quick-look.png') });

		// Copy to vault: a note in the campaign's Monsters folder, and the reference now opens it.
		await look.locator('button', { hasText: 'Copy to vault' }).click();
		const copy = `${C}/Monsters/Goblin Warrior.md`;
		await o.waitFor(async () => o.eval((app, _p, path) => !!app.vault.getAbstractFileByPath(path), copy), { what: 'copied note' });
		const copied = await read(o, copy);
		assert.match(copied, /```5e\nname: Goblin Warrior\nedition: 2024\n[\s\S]*cr: 1\/4[\s\S]*```/);
		await o.page.keyboard.press('Escape');
		await o.openFile(note, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref.ev-inline-found`).count()) === 2, { what: 'refs again' });
		await o.page.locator(`${R} .dnd5e-ref`).first().locator('.ev-inline-name').click();
		await o.waitFor(async () => (await o.page.locator('.modal.dnd5e-quick-look button', { hasText: 'Open note' }).count()) === 1, { what: 'the copy is the one referenced' });
		assert.equal(await o.page.locator('.modal.dnd5e-quick-look button', { hasText: 'Copy to vault' }).count(), 0);
		await o.page.keyboard.press('Escape');

		// Omnisearch in a 5e campaign: 5e monsters with their CR, no Nimble bestiary; Enter is a quick look.
		await o.eval(async (app, plugin, C) => { await plugin.campaigns.setActive(C); app.commands.executeCommandById('nimble-gm:spotlight'); }, C);
		const SP = '.modal-container .prompt.ev-omnisearch';
		await o.page.locator(`${SP} .prompt-input`).waitFor();
		await o.page.locator(`${SP} .prompt-input`).fill('goblin');
		await o.waitFor(async () => (await o.page.locator(`${SP} .suggestion-item .ev-spot-name`).allInnerTexts()).includes('Goblin Warrior'), { what: '5e goblin in Omnisearch' });
		const spotNames = await o.page.locator(`${SP} .suggestion-item .ev-spot-name`).allInnerTexts();
		assert.ok(!spotNames.includes('Goblin Taskmaster'), 'no Nimble monsters in a 5e campaign');
		assert.match(await o.page.locator(`${SP} .suggestion-item`, { hasText: 'Goblin Warrior' }).first().innerText(), /1\/4[\s\S]*Goblin Warrior[\s\S]*CR 1\/4/);
		await o.page.locator(`${SP} .suggestion-item`, { hasText: 'Goblin Warrior' }).first().click();
		await o.page.locator('.modal.dnd5e-quick-look').waitFor({ timeout: 3000 });
		// Escape from the quick look goes back to Omnisearch; a second closes it.
		await o.page.keyboard.press('Escape');
		await o.page.locator(`${SP} .prompt-input`).waitFor({ timeout: 3000 });
		await o.page.keyboard.press('Escape');
		await o.waitFor(async () => (await o.page.locator('.modal-container').count()) === 0, { what: 'Omnisearch closed' });

		// Typing `5e: suggests 5e monsters.
		await o.eval(async (app, plugin, C) => {
			const f = await app.vault.create(`${C}/Scratch.md`, 'Meet the \n');
			await app.workspace.getLeaf(false).openFile(f, { state: { mode: 'source' } });
			const editor = app.workspace.activeEditor.editor;
			editor.setCursor({ line: 0, ch: 9 });
			editor.focus();
		}, C);
		await o.page.keyboard.type('`5e:adult red', { delay: 30 });
		await o.waitFor(() => o.page.evaluate(() => document.querySelector('.suggestion-container .ev-suggestion-name')?.textContent === 'Adult Red Dragon'), { timeout: 5000, what: 'Adult Red Dragon suggested' });
		assert.match(await o.page.locator('.suggestion-container .ev-suggestion-note').first().innerText(), /CR 17/);
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(200);
		assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(0)), 'Meet the `5e:Adult Red Dragon`');

		// A 2014 campaign lays its monsters out the 2014 way.
		await o.eval(async (app, plugin) => {
			await plugin.campaigns.createCampaign({ name: 'Old Rules', level: 1, heroes: 4, starter: false, system: '5e', edition: '2014' });
			await app.vault.create('Campaigns/Old Rules/Notes.md', 'Watch out for `5e:Goblin`.\n');
		});
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.edition('Campaigns/Old Rules/Notes.md'))) === '2014', { what: '2014 campaign' });
		await o.openFile('Campaigns/Old Rules/Notes.md', 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref.ev-inline-found`).count()) === 1, { what: 'goblin ref' });
		await o.page.locator(`${R} .dnd5e-ref .ev-inline-name`).click();
		await o.page.locator('.modal.dnd5e-quick-look .dnd5e-statblock.ed-2014').waitFor({ timeout: 3000 });
		assert.match(await o.page.locator('.modal.dnd5e-quick-look .dnd5e-statblock').innerText(), /Armor Class\s*15 \(leather armor, shield\)[\s\S]*Challenge\s*1\/4 \(50 XP\)/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-2014.png') });
		await o.page.keyboard.press('Escape');

		// Live Preview draws them too.
		await o.openFile('Campaigns/Old Rules/Notes.md', 'source');
		await o.waitFor(async () => (await o.page.locator('.workspace-leaf.mod-active .markdown-source-view .dnd5e-ref.ev-inline-found').count()) === 1, { what: 'live preview ref' });
	} finally {
		await o.eval(async (app, plugin) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of ['Campaigns/Sword Coast', 'Campaigns/Old Rules']) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		});
	}
});

test('5e encounters: a block rated by 2024 XP, Run into the 5e tracker, initiative, turns, HP, conditions, death saves', async (o) => {
	const C = 'Campaigns/Sword Coast';
	const note = `${C}/Ambush.md`;
	const T = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			plugin.settings.party = [];
			await plugin.campaigns.createCampaign({ name: 'Sword Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Ambush.md`, '# Ambush\n\n```nimble-encounter\nname: Road ambush\nparty: true\nmonsters:\n- 4 `5e:Goblin Warrior`\n- Ogre\n```\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, note)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(note, 'preview');
		const block = o.page.locator(`${R} .dnd5e-encounter`);
		await o.waitFor(async () => (await block.count()) === 1, { what: '5e encounter block' });
		// Four level-3 heroes: Low 600, Moderate 900, High 1,600. 4 × 50 + 450 = 650 XP.
		await o.waitFor(async () => /^Moderate$/i.test(await block.locator('.ev-difficulty').innerText().catch(() => '')), { what: 'Moderate: past the Low budget' });
		assert.match((await block.locator('.ev-difficulty').getAttribute('title')) ?? (await block.locator('.ev-difficulty').getAttribute('aria-label')), /650 XP[\s\S]*Low: 600 XP[\s\S]*High: 1,600 XP[\s\S]*2024 rules/);
		assert.deepEqual(await block.locator('.dnd5e-encounter-xp').allInnerTexts(), ['200 XP', '450 XP']);

		// Run: a fresh fight in the 5e tracker, set up row by row.
		await block.locator('button', { hasText: 'Run' }).click();
		await o.page.locator(T).waitFor({ timeout: 5000 });
		const rows = o.page.locator(`${T} .dnd5e-combatant`);
		await o.waitFor(async () => (await rows.count()) === 5, { what: 'five combatants' });
		assert.deepEqual((await o.page.locator(`${T} .dnd5e-combatant-name`).allInnerTexts()).sort(), ['Goblin Warrior', 'Goblin Warrior 2', 'Goblin Warrior 3', 'Goblin Warrior 4', 'Ogre']);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-tracker-setup.png') });

		// Roll all: identical monsters share one roll, so the four goblins become one row.
		await o.page.locator(`${T} button[aria-label="Roll initiative"]`).click();
		await o.waitFor(async () => (await o.page.locator(`${T} .dnd5e-init.is-unset`).count()) === 0, { what: 'initiative rolled' });
		await o.waitFor(async () => (await rows.count()) === 2, { what: 'the goblins on one roll' });
		assert.deepEqual((await o.page.locator(`${T} .dnd5e-combatant-name`).allInnerTexts()).sort(), ['Goblin Warriors ×4', 'Ogre']);
		const inits = await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.combatants.filter(c => c.name === 'Goblin Warrior').map(c => c.init));
		assert.equal(new Set(inits).size, 1, `one roll for the group: ${inits}`);
		// The group's box sets the whole group (12, so the order below doesn't hang on the dice).
		const goblins = o.page.locator(`${T} .dnd5e-combatant`, { has: o.page.locator('.dnd5e-combatant-name', { hasText: /^Goblin Warriors ×4$/ }) });
		await goblins.locator('.dnd5e-init').click();
		await o.page.locator('.dnd5e-init-pop input').fill('12');
		await o.page.keyboard.press('Enter');
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.combatants.filter(c => c.name === 'Goblin Warrior').every(c => c.init === 12))), { what: 'the group set to 12' });
		// The initiative box takes a typed roll: the Ogre goes first.
		const ogre = o.page.locator(`${T} .dnd5e-combatant`, { has: o.page.locator('.dnd5e-combatant-name', { hasText: /^Ogre$/ }) });
		await ogre.locator('.dnd5e-init').click();
		await o.page.locator('.dnd5e-init-pop input').fill('30');
		await o.page.keyboard.press('Enter');
		await o.waitFor(async () => (await o.page.locator(`${T} .dnd5e-combatant-name`).first().innerText()) === 'Ogre', { what: 'Ogre first' });
		assert.equal(await ogre.locator('.dnd5e-init').innerText(), '30');
		await o.page.locator(`${T} button`, { hasText: 'Start combat' }).click();
		await o.waitFor(async () => /Round 1/i.test(await o.page.locator(`${T} .dnd5e-tracker-round`).innerText()), { what: 'round 1' });
		// The card is whoever acts: the Ogre, with its initiative gem, AC shield and HP.
		assert.equal(await o.page.locator(`${T} .dnd5e-combatant.is-turn`).count(), 1);
		const first = await o.page.locator(`${T} .dnd5e-combatant.is-turn .dnd5e-combatant-name`).innerText();
		assert.equal(first, 'Ogre');
		assert.match(await o.page.locator(`${T} .dnd5e-tracker-status`).innerText(), /Ogre's turn/);
		assert.equal(await ogre.locator('.dnd5e-gem').innerText(), '30');
		assert.equal(await ogre.locator('.dnd5e-ac').getAttribute('aria-label'), 'AC 11');
		const hp = async (label) => (await o.eval((app, plugin, l) => plugin.runtime('dnd5e').fights.fight.combatants.find(c => c.label === l)?.hp, label));
		assert.equal(await hp('Ogre'), 68);

		// Damage the Ogre on the HP keypad: 68 HP → 58. Then 6 resisted (halved to 3), previewed before it lands.
		await hpPad5e(o, ogre, '10');
		await o.waitFor(async () => (await hp('Ogre')) === 58, { what: 'ogre damaged' });
		await ogre.locator('.dnd5e-focus-hp-btn').click();
		const pad = o.page.locator('.ev-hp-pad');
		await pad.waitFor();
		await o.page.keyboard.type('6r');
		assert.match(await pad.locator('.hp-pad-preview').innerText(), /→ 55\/68 · takes 3 \(resisted\)/);
		await o.page.keyboard.press('Enter');
		await o.waitFor(async () => (await hp('Ogre')) === 55, { what: 'ogre resisted 6' });
		// Knock it Prone, from the card's condition button.
		await pickCondition5e(o, ogre, 'Prone');
		await o.waitFor(async () => (await ogre.locator('.dnd5e-condition', { hasText: 'Prone' }).count()) === 1, { what: 'Prone chip' });
		// Concentrating, from the card's menu: damage calls for the save.
		await ogre.locator('.dnd5e-combatant-more').click();
		await clickMenu(o, 'Concentrating');
		await o.waitFor(async () => (await ogre.locator('.dnd5e-condition.is-concentration').count()) === 1, { what: 'concentrating' });
		await o.eval(() => document.querySelectorAll('.notice').forEach(n => n.remove()));
		await hpPad5e(o, ogre, '24');
		await o.waitFor(async () => /Constitution save DC 12/.test((await o.page.locator('.notice').allInnerTexts()).join(' ')), { what: 'concentration save called' });

		// Next: the goblins' turn, one member at a time on the card.
		const turnName = () => o.page.locator(`${T} .dnd5e-combatant.is-turn .dnd5e-combatant-name`).innerText();
		const next = o.page.locator(`${T} .dnd5e-next`);
		assert.equal(await next.innerText(), 'Next: Goblin Warriors');
		await next.click();
		await o.waitFor(async () => (await turnName()) === 'Goblin Warrior', { what: 'the goblins up' });
		assert.equal(await o.page.locator(`${T} .dnd5e-members .dnd5e-member`).count(), 4);
		assert.equal(await next.innerText(), 'Next: Goblin Warrior 2');
		await next.click();
		await o.waitFor(async () => (await turnName()) === 'Goblin Warrior 2', { what: 'the second goblin' });
		assert.equal(await o.page.locator(`${T} .is-acted-list .dnd5e-combatant-name`).allInnerTexts().then(n => n.join('|')), 'Ogre');

		// The party joins mid-fight; tapping a row out of order makes them act now, and nobody is reshuffled.
		await o.eval(async (app, plugin) => { plugin.settings.party = [{ id: 'h1', name: 'Ilse', level: 3, maxHp: 24, defense: 16 }]; });
		await o.page.locator(`${T} button[aria-label="Add the party"]`).click();
		const ilse = o.page.locator(`${T} .dnd5e-combatant.side-hero`);
		await o.waitFor(async () => (await ilse.count()) === 1, { what: 'hero added' });
		assert.equal(await ilse.locator('.dnd5e-ac').getAttribute('aria-label'), 'AC 16');
		await ilse.locator('.dnd5e-init').click();
		await o.page.locator('.dnd5e-init-pop input').fill('5');
		await o.page.keyboard.press('Enter');
		await ilse.locator('.dnd5e-combatant-name').click();
		await o.waitFor(async () => (await turnName()) === 'Ilse', { what: 'Ilse acts now' });
		assert.equal(await next.innerText(), 'Next: Goblin Warrior 2', 'whoever was up stays next');
		// A hero at 0 HP makes death saves on the card.
		await hpPad5e(o, ilse, '30');
		await o.waitFor(async () => (await ilse.locator('.dnd5e-death').count()) === 1, { what: 'death saves' });
		await ilse.locator('.dnd5e-death-roll').click();
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.settings.rollLog[0]?.label)) === 'Ilse: death save', { what: 'death save rolled' });
		await o.waitFor(async () => {
			const t = await ilse.innerText();
			return (await ilse.locator('.ev-pip.is-on').count()) >= 1 || /Stable|Dead/i.test(t) || /\b1\s*\/\s*24\b/.test(t);
		}, { what: 'death save recorded' });
		// Back: the goblin is up again, Ilse still to act.
		await o.page.locator(`${T} button[aria-label="Back a turn"]`).click();
		await o.waitFor(async () => (await turnName()) === 'Goblin Warrior 2', { what: 'Back undoes the tap' });

		// Round 2: everyone still to act. Drag Ilse to the top: she takes the goblins' initiative and goes before them.
		await next.click(); await next.click(); await next.click(); await next.click();
		await o.waitFor(async () => /Round 2/.test(await o.page.locator(`${T} .dnd5e-tracker-round`).innerText()), { what: 'round 2' });
		await o.waitFor(async () => (await turnName()) === 'Ogre', { what: 'the Ogre first again' });
		const L = `${T} .dnd5e-tracker-list.is-to-act > .dnd5e-combatant`;
		const names = () => o.page.locator(`${L} .dnd5e-combatant-name`).allInnerTexts();
		assert.deepEqual(await names(), ['Goblin Warriors', 'Ilse']);
		const grab = await o.page.locator(L).last().locator('.dnd5e-combatant-name').boundingBox();
		const top = await o.page.locator(L).first().boundingBox();
		await o.page.mouse.move(grab.x + 8, grab.y + grab.height / 2);
		await o.page.mouse.down();
		await o.page.mouse.move(grab.x + 10, grab.y - 20, { steps: 4 });
		await o.waitFor(async () => (await o.page.locator(`${T} .ev-sort-slot`).count()) === 1, { what: 'drop slot while dragging' });
		await o.page.mouse.move(grab.x + 10, top.y + 2, { steps: 14 });
		await o.page.waitForTimeout(150);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-tracker-drag.png') });
		await o.page.mouse.up();
		await o.waitFor(async () => (await names())[0] === 'Ilse', { what: 'dragged to the top' });
		assert.equal(await turnName(), 'Ogre', 'the turn stayed put');
		assert.equal(await o.page.locator(`${T} .ev-sort-slot, ${T} .ev-sort-lifted`).count(), 0, 'nothing left lifted');
		assert.equal(await next.innerText(), 'Next: Ilse');
		// Move down, from the row menu: back under the goblins.
		await o.page.locator(L).first().locator('.dnd5e-combatant-name').click({ button: 'right' });
		await clickMenu(o, 'Move down');
		await o.waitFor(async () => (await names())[1] === 'Ilse', { what: 'moved down one' });

		// A defeated monster folds away under Defeated, still in the fight: its group's HP asks which one.
		await o.page.locator(L).first().locator('.dnd5e-hp-text').click();
		await o.page.locator('.dnd5e-member-pick', { hasText: 'Goblin Warrior 4' }).click();
		await o.page.locator('.ev-hp-pad').waitFor();
		await o.page.keyboard.type('50');
		await o.page.keyboard.press('Enter');
		await o.waitFor(async () => (await o.page.locator(`${T} .dnd5e-tracker-defeated .dnd5e-combatant`).count()) === 1, { what: 'goblin defeated' });
		assert.match(await o.page.locator(`${T} .dnd5e-tracker-defeated summary`).innerText(), /Defeated\s*1/i);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-tracker-fight.png') });

		// The fight is saved with the plugin's data, and Open encounter tracker shows it in a 5e campaign.
		assert.equal(await o.eval((app, plugin) => plugin.settings.dnd5eFight?.combatants?.length), 6);
		await o.eval(async (app) => { app.workspace.detachLeavesOfType('nimble-dnd5e-tracker'); app.commands.executeCommandById('nimble-gm:open-tracker'); });
		await o.page.locator(T).waitFor({ timeout: 5000 });
		assert.equal(await o.page.locator(`${T} .dnd5e-combatant.is-turn`).count(), 1);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-tracker');
			plugin.settings.party = [];
			plugin.settings.dnd5eFight = null;
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('5e encounter blocks say what they couldn\'t find: Run names it, Add with nothing found adds nothing and says so', async (o) => {
	const C = 'Campaigns/Lost Coast';
	const note = `${C}/Lost.md`;
	const T = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	const block = (name) => o.page.locator(`${R} .dnd5e-encounter`, { has: o.page.locator('.dnd5e-encounter-name', { hasText: exact(name) }) });
	const fight = () => o.eval((app, plugin) => { const f = plugin.runtime('dnd5e').fights.fight; return { name: f.name, labels: f.combatants.map(c => c.label) }; });
	const press = async (name, label) => {
		await o.page.evaluate(() => document.querySelectorAll('.notice').forEach(n => n.remove()));
		await block(name).locator('.dnd5e-encounter-actions button', { hasText: exact(label) }).click();
	};
	const said = async (re, what) => o.waitFor(async () => (await notices(o)).some(t => re.test(t)), { what });
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container, .notice').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			plugin.settings.party = [];
			plugin.runtime('dnd5e').fights.reset('', '2024');
			await plugin.campaigns.createCampaign({ name: 'Lost Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Lost.md`, [
				'```nimble-encounter', 'name: Half known', 'monsters:', '- 2 `5e:Goblin Warrior`', '- Snarglebeast', '```', '',
				'```nimble-encounter', 'name: Nobody known', 'monsters:', '- Snarglebeast', '- 2 Mumblewort', '```', ''].join('\n'));
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, note)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(note, 'preview');
		await o.waitFor(async () => (await block('Nobody known').count()) === 1, { what: 'both blocks' });

		// Run with nothing found loads nothing.
		await press('Nobody known', 'Run');
		await said(/^None of these monsters are in the bestiary or your notes yet\.$/, 'nothing found');
		assert.deepEqual((await fight()).labels, []);

		// Run names what it couldn't find, and loads the rest.
		await press('Half known', 'Run');
		await said(/^Half known is in the tracker\. Not found: Snarglebeast$/, 'Run names the missing monster');
		await o.page.locator(T).waitFor({ timeout: 5000 });
		assert.deepEqual(await fight(), { name: 'Half known', labels: ['Goblin Warrior', 'Goblin Warrior 2'] });

		// Add to fight with none found adds nothing and says so.
		await press('Nobody known', 'Add to fight');
		await said(/^Nothing added\. Not found: Snarglebeast, Mumblewort$/, 'nothing added');
		assert.equal((await fight()).labels.length, 2);

		// Add to fight names what it couldn't find, after how hard the fight is now.
		await press('Half known', 'Add to fight');
		await said(/^Added Half known's monsters to the fight.*\. Not found: Snarglebeast$/, 'Add names the missing monster');
		assert.equal((await fight()).labels.length, 4);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-tracker');
			plugin.runtime('dnd5e').fights.reset('', '2024');
			plugin.settings.dnd5eFight = null;
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('5e encounters: timed conditions run out, damage effects prompt at the start of a turn, your own conditions come back', async (o) => {
	const C = 'Campaigns/Timed Coast';
	const T = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	const row = (name) => o.page.locator(`${T} .dnd5e-combatant`, { has: o.page.locator('.dnd5e-combatant-name', { hasText: new RegExp(`^${name}$`) }) });
	const fight = () => o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.combatants.map(c => ({ label: c.label, hp: c.hp, conditions: c.conditions.map(x => x.name), rounds: Object.fromEntries(c.conditions.map(x => [x.name, x.rounds])) })));
	const of = async (label) => (await fight()).find(c => c.label === label);
	const modal = o.page.locator('.modal.ev-effect-prompt');
	const nextTurn = async () => { await o.page.locator(`${T} .dnd5e-next`).click(); await o.page.waitForTimeout(150); };
	/** The picker for anyone: the card's button, or a row's menu (right-click, long-press). */
	const addFor = async (name) => {
		const r = row(name);
		const btn = r.locator('.ev-card-condition');
		if (await btn.count()) await btn.click();
		else { await r.locator('.dnd5e-combatant-name').click({ button: 'right' }); await o.page.locator('.menu .menu-item', { hasText: exact('Add a condition…') }).click(); }
	};
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			plugin.settings.party = [];
			plugin.settings.customConditions = plugin.settings.customConditions.filter(c => c.name !== 'Seared');
			await plugin.campaigns.createCampaign({ name: 'Timed Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Fight.md`, '```nimble-encounter\nname: Timed fight\nmonsters:\n- 2 `5e:Goblin Warrior`\n- `5e:Ogre`\n```\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, `${C}/Fight.md`)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(`${C}/Fight.md`, 'preview');
		await o.page.locator('.workspace-leaf.mod-active .markdown-reading-view .dnd5e-encounter button', { hasText: 'Run' }).first().click();
		await o.page.locator(T).waitFor({ timeout: 5000 });
		await o.waitFor(async () => (await o.page.locator(`${T} .dnd5e-combatant`).count()) === 3, { what: 'three combatants' });
		await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.change(f => { const inits = { 'Ogre': 20, 'Goblin Warrior': 15, 'Goblin Warrior 2': 10 }; for (const c of f.combatants) c.init = inits[c.label]; }));
		await o.page.locator(`${T} button`, { hasText: 'Start combat' }).click();
		await o.waitFor(async () => /Ogre's turn/.test(await o.page.locator(`${T} .dnd5e-tracker-status`).innerText()), { what: "Ogre's turn" });

		// Frightened for 2 rounds, from the picker (a row's menu): two taps and a duration. The row says so.
		await addFor('Goblin Warrior');
		await o.page.locator('.condition-picker .ev-segmented button', { hasText: exact('2') }).click();
		await o.page.locator('.condition-picker .condition-option[aria-label="Frightened"]').click();
		await o.waitFor(async () => (await of('Goblin Warrior')).rounds.Frightened === 2, { what: 'Frightened, 2 rounds' });
		await o.waitFor(async () => /Frightened · 2 rd/.test(await row('Goblin Warrior').locator('.dnd5e-row-sub').innerText().catch(() => '')), { what: 'the row says so' });

		// Burning (SRD 5.2) comes with its effect: 1d4 Fire at the start of each turn. The Ogre is on the card.
		await addFor('Ogre');
		await o.page.locator('.condition-picker .condition-search').fill('burn');
		await o.page.locator('.condition-picker .condition-option[aria-label="Burning"]').click();
		await o.waitFor(async () => (await row('Ogre').locator('.dnd5e-condition', { hasText: 'Burning' }).locator('.dnd5e-condition-mark.is-damage').count()) === 1, { what: 'Burning chip with its mark' });

		// A condition of your own, made on the spot: 3 Fire damage at the start of its turns, kept for next time.
		await addFor('Goblin Warrior 2');
		await o.page.locator('.condition-picker .condition-search').fill('Seared');
		await o.page.locator('.condition-picker .ev-cond-new').click();
		const ed = o.page.locator('.ev-popover.condition-editor');
		await ed.locator('.ev-cond-add-trigger', { hasText: 'Damage' }).click();
		await ed.locator('.ev-trigger-dice').fill('3');
		await ed.locator('.ev-trigger-type').fill('Fire');
		await ed.locator('.ev-trigger-type').press('Tab');
		assert.equal(await ed.locator('.ev-cond-keep input').isChecked(), true);
		await ed.locator('.ev-cond-apply').click();
		await o.waitFor(async () => (await of('Goblin Warrior 2')).conditions.includes('Seared'), { what: 'Seared applied' });
		const kept = await o.eval((app, plugin) => plugin.settings.customConditions.find(c => c.name === 'Seared'));
		assert.deepEqual(kept.timing, { triggers: [{ kind: 'damage', at: 'start', dice: '3', damageType: 'Fire' }] });

		// Ogre → Goblin → Goblin 2: Frightened counts down at the end of the goblin's turn; Seared asks at the start of Goblin 2's.
		await nextTurn();
		assert.equal(await modal.count(), 0);
		await nextTurn();
		assert.equal((await of('Goblin Warrior')).rounds.Frightened, 1);
		await modal.waitFor({ timeout: 3000 });
		assert.match(await modal.locator('.ev-effect').innerText(), /Goblin Warrior 2 is Seared[\s\S]*3 Fire damage/i);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-effect-prompt.png') });
		await modal.locator('.ev-effect-roll', { hasText: 'Apply 3' }).click();
		assert.equal((await of('Goblin Warrior 2')).hp, 7);
		await modal.locator('.ev-effect-done').click();
		await modal.waitFor({ state: 'detached', timeout: 3000 });

		// Round 2: the Ogre burns at the start of its turn; rolling applies it.
		await nextTurn();
		await modal.waitFor({ timeout: 3000 });
		assert.match(await modal.innerText(), /Ogre is Burning[\s\S]*1d4 Fire damage/i);
		const before = (await of('Ogre')).hp;
		await modal.locator('.ev-effect-roll').click();
		await o.waitFor(async () => /Rolled \d/.test(await modal.locator('.ev-effect-result').innerText().catch(() => '')), { what: 'burn rolled' });
		const lost = before - (await of('Ogre')).hp;
		assert.ok(lost >= 1 && lost <= 4, `burned for ${lost}`);
		assert.equal(await o.eval((app, plugin) => plugin.settings.rollLog[0]?.label), 'Ogre: Burning');
		await modal.locator('.ev-effect-done').click();

		// Goblin → Goblin 2: Frightened runs out at the end of the goblin's second turn. Skip the sear this time.
		await nextTurn();
		await nextTurn();
		assert.deepEqual((await of('Goblin Warrior')).conditions, []);
		await modal.waitFor({ timeout: 3000 });
		await modal.locator('.ev-effect-skip').click();
		await modal.locator('.ev-effect-done').click();
		assert.equal((await of('Goblin Warrior 2')).hp, 7);

		// Back puts Frightened back (1 round left); Next again ends it, and doesn't ask about the sear twice.
		await o.page.locator(`${T} button[aria-label="Back a turn"]`).click();
		await o.waitFor(async () => (await of('Goblin Warrior')).rounds.Frightened === 1, { what: 'Frightened back after Back' });
		await nextTurn();
		assert.deepEqual((await of('Goblin Warrior')).conditions, []);
		assert.equal(await modal.count(), 0);

		// Your own condition is offered next time, with its effect.
		await addFor('Ogre');
		await o.page.locator('.condition-picker .condition-search').fill('sea');
		const offered = o.page.locator('.condition-picker .condition-option[aria-label="Seared"]');
		assert.equal(await offered.count(), 1);
		assert.equal(await offered.locator('.ev-cond-mark').count(), 1);
		await o.page.keyboard.press('Escape');
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-tracker');
			plugin.settings.customConditions = plugin.settings.customConditions.filter(c => c.name !== 'Seared');
			plugin.settings.dnd5eFight = null;
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('encounter settings: the 5e tracker menu opens 5e\'s own settings; heroes left blank for players to fill in', async (o) => {
	const C = 'Campaigns/Settings Coast';
	const T = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Settings Coast', level: 3, heroes: 1, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Fight.md`, '```nimble-encounter\nname: Test fight\nmonsters:\n- `5e:Goblin Warrior`\n```\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, `${C}/Fight.md`)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(`${C}/Fight.md`, 'preview');
		// The campaign is active now, so this is its party.
		await o.eval((app, plugin) => { plugin.settings.party = [{ id: 'h1', name: 'Ilse', level: 3, maxHp: 24, defense: 16 }]; });
		await o.page.locator('.workspace-leaf.mod-active .markdown-reading-view .dnd5e-encounter button', { hasText: 'Run' }).click();
		await o.page.locator(T).waitFor({ timeout: 5000 });
		await o.page.locator(`${T} button[aria-label="Add the party"]`).click();
		await o.waitFor(async () => (await o.page.locator(`${T} .dnd5e-combatant`).count()) === 2, { what: 'two in the fight' });

		await o.eval(() => document.querySelectorAll('.notice').forEach(n => n.remove())); // a notice from earlier can sit over the menu button
		await o.page.locator(`${T} .dnd5e-tracker-more`).click();
		await o.page.locator('.menu-item', { hasText: 'Encounter settings…' }).click();
		const dlg = o.page.locator('.modal.ev-settings-modal');
		await dlg.waitFor();
		assert.match(await dlg.locator('.modal-title').innerText(), /5e encounter settings/);
		const heroes = dlg.locator('.setting-item', { hasText: 'Roll heroes\' initiative when combat starts' });
		await heroes.locator('.checkbox-container').click();
		await o.waitFor(() => o.eval((app, plugin) => plugin.settings.dnd5eRollHeroes === false), { what: 'setting saved' });
		await o.page.keyboard.press('Escape');

		await o.page.locator(`${T} button`, { hasText: 'Start combat' }).click();
		await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.round === 1), { what: 'combat started' });
		const inits = await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.combatants.map(c => [c.side, c.init ?? null]));
		assert.ok(inits.some(([side, init]) => side === 'monster' && init !== null), `monster rolled: ${JSON.stringify(inits)}`);
		assert.ok(inits.some(([side, init]) => side === 'hero' && init === null), `hero left blank: ${JSON.stringify(inits)}`);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			plugin.settings.dnd5eRollMonsters = plugin.settings.dnd5eRollHeroes = true;
			plugin.settings.party = [];
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			if (plugin.settings.activeCampaign) await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('5e tracker: Add the party never adds a renamed hero twice; in a campaign you play in it shows the player\'s note, and comes back', async (o) => {
	const C = 'Campaigns/Party Coast';
	const T = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Party Coast', level: 3, heroes: 2, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Fight.md`, '```nimble-encounter\nname: Dock fight\nmonsters:\n- `5e:Goblin Warrior`\n```\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, `${C}/Fight.md`)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(`${C}/Fight.md`, 'preview');
		await o.eval((app, plugin) => { plugin.settings.party = [{ id: 'h-ilse', name: 'Ilse', level: 3, maxHp: 24, defense: 16 }, { id: 'h-bo', name: 'Bo', level: 3, maxHp: 20, defense: 14 }]; });
		await o.page.locator('.workspace-leaf.mod-active .markdown-reading-view .dnd5e-encounter button', { hasText: 'Run' }).click();
		await o.page.locator(T).waitFor({ timeout: 5000 });
		await o.page.locator(`${T} button[aria-label="Add the party"]`).click();
		await o.waitFor(async () => (await o.page.locator(`${T} .dnd5e-combatant`).count()) === 3, { what: 'the party and a goblin' });
		assert.deepEqual(await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.combatants.filter(c => c.side === 'hero').map(c => c.heroId)), ['h-ilse', 'h-bo']);

		// Ilse renamed in the party: Add the party again adds no one (it used to add her a second time).
		await o.eval((app, plugin) => { plugin.settings.party[0].name = 'Ilse Varn'; });
		await o.page.locator(`${T} button[aria-label="Add the party"]`).click();
		await o.page.waitForTimeout(200);
		assert.equal(await o.page.locator(`${T} .dnd5e-combatant`).count(), 3, 'no second Ilse');
		assert.equal(await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.combatants.length), 3);

		// Playing in the campaign: the tracker says so instead of showing the GM's fight, and Switch to GM view brings it back.
		await o.eval(async (app, plugin) => { await plugin.campaigns.setRole(plugin.campaigns.active, 'player'); });
		const note = o.page.locator(`${T} .tracker-player-note`);
		await o.waitFor(async () => (await note.count()) === 1, { what: 'the player\'s note in the 5e tracker' });
		assert.match(await note.innerText(), /You're playing in Party Coast[\s\S]*campaigns you run/);
		assert.equal(await o.page.locator(`${T} .dnd5e-combatant`).count(), 0, 'no fight shown to a player');
		await note.locator('button', { hasText: 'Switch to GM view' }).click();
		await o.waitFor(async () => (await o.page.locator(`${T} .dnd5e-combatant`).count()) === 3, { what: 'the fight back for the GM' });
		assert.equal(await note.count(), 0);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			plugin.settings.party = [];
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			if (plugin.settings.activeCampaign) await plugin.campaigns.setActive(null);
		}, C);
	}
});
